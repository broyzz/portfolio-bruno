"""Testes no navegador, com IA simulada. Instale antes: uv run playwright install chromium"""

import json
import socket
import threading
import time

import pytest
import uvicorn
from playwright.sync_api import expect, sync_playwright

from app import assistente, banco, config, main

SENHA = "senha-de-teste-123"


def ia_simulada(_instrucoes, mensagem, formato):
    if formato is assistente.FORMATO_PARECER:
        return json.dumps({"aprovada": True, "problema": ""})
    fatos, pergunta = mensagem.split("MENSAGEM DO VISITANTE:\n")
    if "kubernetes" in pergunta.lower() and "usou Kubernetes" not in fatos:
        return json.dumps({"situacao": "sem_informacao", "texto": "", "provas": [], "faltou": ["Kubernetes"]})
    if "kubernetes" in pergunta.lower():
        novo = next(f for f in json.loads(fatos.split("\n")[1]) if f["id"].startswith("painel-"))
        prova = {"fato": novo["id"], "trecho": "usou Kubernetes"}
        resposta = {"texto": "Ele usou Kubernetes em estudo.", "provas": [prova]}
    else:
        prova = {"fato": "idiomas", "trecho": "ainda não fala"}
        resposta = {"texto": "Ele lê e escreve em inglês, mas ainda não fala.", "provas": [prova]}
    return json.dumps({"situacao": "respondida", "faltou": []} | resposta)


@pytest.fixture(scope="module")
def endereco(tmp_path_factory):
    """Sobe o site em uma porta livre, com banco temporário e sem e-mail."""
    troca = pytest.MonkeyPatch()
    for nome, valor in {
        "DATABASE_URL": "",
        "GEMINI_API_KEY": "teste",
        "PAINEL_SENHA": SENHA,
        "EMAIL_USUARIO": "",
        "NA_VERCEL": False,
    }.items():
        troca.setattr(config, nome, valor)
    troca.setattr(banco, "ARQUIVO", tmp_path_factory.mktemp("banco") / "tela.db")
    troca.setattr(banco, "_pronto", False)
    troca.setattr(banco, "pendencias_iniciais", list)
    troca.setattr(assistente, "chamar_gemini", ia_simulada)
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        porta = s.getsockname()[1]
    servidor = uvicorn.Server(uvicorn.Config(main.app, port=porta, log_level="error"))
    linha = threading.Thread(target=servidor.run, daemon=True)
    linha.start()
    while not servidor.started:
        time.sleep(0.05)
    yield f"http://127.0.0.1:{porta}"
    servidor.should_exit = True
    linha.join(timeout=5)
    troca.undo()


@pytest.fixture(scope="module")
def navegador():
    with sync_playwright() as p:
        n = p.chromium.launch()
        yield n
        n.close()


@pytest.fixture
def abrir(navegador, endereco):
    """Abre uma página e, no fim, confere se o console ficou sem erros."""
    abertas = []

    def nova(caminho="/", **opcoes):
        g = navegador.new_page(reduced_motion="reduce", **opcoes)
        g.on("pageerror", lambda e: g.erros.append(str(e)))
        g.on("console", lambda m: g.erros.append(m.text) if "Content Security Policy" in m.text else None)
        g.erros = []
        g.goto(endereco + caminho)
        abertas.append(g)
        return g

    yield nova
    erros = [e for g in abertas for e in g.erros]
    for g in abertas:
        g.close()
    assert not erros


def test_responde_mostrando_a_fonte(abrir):
    g = abrir()
    g.get_by_role("button", name="Ele fala inglês?").click()
    expect(g.get_by_role("log")).to_contain_text("ainda não fala")
    expect(g.get_by_role("heading", name="De onde saiu")).to_be_visible()


def test_pede_contato_e_aprende_a_resposta(abrir):
    g = abrir()
    g.get_by_role("button", name="Ele já trabalhou com Kubernetes?").click()
    g.get_by_label("Seu e-mail, telefone ou LinkedIn").fill("me liga")
    g.get_by_role("button", name="Pedir resposta ao Bruno").click()
    expect(g.get_by_role("alert")).to_contain_text("Confira o contato")
    g.get_by_label("Seu e-mail, telefone ou LinkedIn").fill("ana@empresa.com")
    g.get_by_role("button", name="Pedir resposta ao Bruno").click()
    expect(g.get_by_role("log")).to_contain_text("O Bruno recebeu a pergunta")

    p = abrir("/painel")
    p.get_by_label("Senha").fill(SENHA)
    p.get_by_role("button", name="Entrar").click()
    expect(p.get_by_role("link", name="ana@empresa.com")).to_be_visible()
    p.get_by_label("Resposta para: Kubernetes").fill("Bruno usou Kubernetes em estudo.")
    p.get_by_role("button", name="Salvar resposta").click()
    expect(p.get_by_text("Nada pendente.")).to_be_visible()

    g.get_by_role("button", name="Ele já trabalhou com Kubernetes?").click()
    expect(g.get_by_role("log")).to_contain_text("Ele usou Kubernetes em estudo.")


def test_tema_segue_o_sistema_e_guarda_a_escolha(abrir):
    g = abrir(color_scheme="dark")
    html = g.locator("html")
    expect(html).to_have_class("dark")
    g.get_by_role("button", name="Trocar entre claro e escuro").click()
    expect(html).not_to_have_class("dark")
    g.reload()
    expect(html).not_to_have_class("dark")


@pytest.mark.parametrize("caminho", ["/", "/en", "/painel"])
def test_cabe_na_tela_do_celular(abrir, caminho):
    g = abrir(caminho, viewport={"width": 360, "height": 740})
    g.get_by_role("heading").first.wait_for()
    assert g.evaluate("document.documentElement.scrollWidth <= innerWidth")
