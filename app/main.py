"""Site, chat e painel."""

import hashlib
import hmac
import logging
import secrets
import time
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from urllib.parse import urlparse

from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, Field, StringConstraints

from . import assistente, banco, config, correio
from .base import dados_da_pagina, fatos_do_arquivo

log = logging.getLogger("uvicorn.error")
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
modelos = Jinja2Templates(directory=config.RAIZ / "app" / "templates")
BRASILIA = timezone(timedelta(hours=-3))
SESSAO = 12 * 3600
TAMANHO_MAXIMO = 1_000_000  # bytes por pedido
# O prefixo __Host- impede que outro endereço troque o cookie. Ele exige HTTPS, que só há na nuvem.
COOKIE = "__Host-sessao" if config.NA_VERCEL else "sessao"


def _limite(maximo: int) -> StringConstraints:
    """Texto obrigatório, sem espaços nas pontas e com tamanho máximo."""
    return StringConstraints(strip_whitespace=True, min_length=1, max_length=maximo)


def _opcional(maximo: int) -> StringConstraints:
    return StringConstraints(strip_whitespace=True, max_length=maximo)


class Fala(BaseModel):
    autor: Literal["visitante", "assistente"]
    texto: Annotated[str, _limite(3000)]


class Pergunta(BaseModel):
    texto: Annotated[str, _limite(3000)]
    idioma: Literal["pt", "en"] = "pt"
    historico: Annotated[list[Fala], Field(max_length=50)] = []


class Mensagem(BaseModel):
    nome: Annotated[str, _limite(100)]
    email: Annotated[
        str, StringConstraints(strip_whitespace=True, max_length=200, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    ]
    texto: Annotated[str, _limite(3000)]
    empresa_site: Annotated[str, StringConstraints(max_length=200)] = (
        ""  # campo invisível: só robôs preenchem
    )


class Duvida(BaseModel):
    """Pergunta que a IA não soube responder, com o contato de quem perguntou."""

    pergunta: Annotated[str, _limite(3000)]
    faltou: Annotated[list[Annotated[str, _limite(3000)]], Field(max_length=5)] = []
    nome: Annotated[str, _opcional(100)] = ""
    email: Annotated[str, _opcional(200)] = ""
    telefone: Annotated[str, _opcional(40)] = ""
    linkedin: Annotated[str, _opcional(200)] = ""


class NovoFato(BaseModel):
    titulo: Annotated[str, _limite(300)]
    texto: Annotated[str, _limite(2000)]
    lacuna: Annotated[str, StringConstraints(max_length=64)] | None = None


class Copia(BaseModel):
    """Cópia das respostas, baixada antes pelo painel."""

    fatos: Annotated[list[NovoFato], Field(max_length=1000)]


class Senha(BaseModel):
    senha: Annotated[str, StringConstraints(max_length=500)]


class Escolha(BaseModel):
    """Itens a apagar. Sem ids, apaga todos."""

    ids: Annotated[list[Annotated[str, StringConstraints(max_length=64)]], Field(max_length=500)] | None = (
        None
    )


@app.middleware("http")
async def cabecalhos(request: Request, seguir: Callable[[Request], Awaitable[Response]]) -> Response:
    if request.method in ("POST", "PUT", "PATCH"):
        tamanho = request.headers.get("content-length", "")
        if not tamanho.isdecimal() or int(tamanho) > TAMANHO_MAXIMO:
            return JSONResponse({"detail": "pedido grande demais"}, 413)
    r = await seguir(request)
    if request.url.path.startswith(("/painel", "/api/")):
        r.headers["Cache-Control"] = "no-store"
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["X-Frame-Options"] = "DENY"
    r.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    r.headers["Content-Security-Policy"] = (
        "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    )
    r.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()"
    r.headers["Cross-Origin-Opener-Policy"] = "same-origin"
    return r


def mesma_origem(request: Request) -> None:
    origem = request.headers.get("origin")
    if origem and urlparse(origem).netloc != request.headers.get("host"):
        raise HTTPException(403, "origem recusada")


def visitante(request: Request) -> str:
    """Resumo do IP que muda todo dia. O IP em si nunca é gravado."""
    ip = request.headers.get("x-real-ip") if config.NA_VERCEL else None
    ip = ip or (request.client.host if request.client else "?")
    segredo = f"{config.PAINEL_SENHA}|{config.GEMINI_API_KEY}|{datetime.now(BRASILIA):%Y-%m-%d}"
    return hmac.new(segredo.encode(), ip.encode(), hashlib.sha256).hexdigest()[:20]


def pagina(request: Request, idioma: str) -> HTMLResponse:
    return modelos.TemplateResponse(request, "site.html", {"d": dados_da_pagina(idioma)})


@app.get("/")
def inicio(request: Request) -> HTMLResponse:
    return pagina(request, "pt")


@app.get("/en")
def ingles(request: Request) -> HTMLResponse:
    return pagina(request, "en")


@app.post("/api/perguntar", dependencies=[Depends(mesma_origem)])
def perguntar(p: Pergunta, request: Request, depois: BackgroundTasks) -> dict:
    if not config.GEMINI_API_KEY:
        raise HTTPException(503, "desligado")
    banco.preparar()
    if banco.passou_do_limite(f"chat:{visitante(request)}", 12, 300):
        raise HTTPException(429, "devagar")
    if banco.passou_do_limite("chat:total", config.LIMITE_DIARIO, banco.DIA):
        raise HTTPException(429, "cota")
    fatos = [*fatos_do_arquivo(), *banco.fatos_do_painel()]
    # A IA não recebe e-mail, telefone nem LinkedIn que a pessoa tenha escrito.
    pergunta = banco.ocultar_pessoais(p.texto)
    historico = [{"autor": m.autor, "texto": banco.ocultar_pessoais(m.texto)} for m in p.historico[-6:]]
    try:
        r = assistente.responder(pergunta, historico, fatos, p.idioma, f"{datetime.now(BRASILIA):%d/%m/%Y}")
    except assistente.ModeloIndisponivel as erro:
        log.error("chat: %s", erro)
        banco.registrar_conversa(pergunta, "", "erro", str(erro))
        raise HTTPException(503, "indisponivel") from erro
    for falta in r.faltou:
        banco.registrar_lacuna(falta, pergunta, r.motivo)
    if r.faltou:
        # Sai depois da resposta, para o visitante não esperar o envio.
        depois.add_task(
            avisar_bruno,
            correio.Aviso(
                assunto=f"Portfólio: pergunta sem resposta - {pergunta}",
                titulo="A IA não soube responder",
                explicacao="Alguém fez uma pergunta no seu portfólio e a IA não tinha a informação. "
                "Se a pessoa deixar um contato, você recebe outro e-mail com ele.",
                texto=pergunta,
                faltou=r.faltou,
                painel=link_do_painel(request),
            ),
        )
    banco.registrar_conversa(pergunta, r.texto, r.situacao, r.motivo)
    return {"situacao": r.situacao, "texto": r.texto, "provas": r.provas, "faltou": r.faltou}


@app.post("/api/contato", dependencies=[Depends(mesma_origem)])
def contato(m: Mensagem, request: Request) -> dict:
    """Manda a mensagem por e-mail. Nada dela é gravado."""
    if m.empresa_site:
        return {"ok": True}
    banco.preparar()
    if banco.passou_do_limite(f"contato:{visitante(request)}", 3, 3600):
        raise HTTPException(429, "devagar")
    enviou = avisar_bruno(
        correio.Aviso(
            assunto=f"Portfólio: mensagem de {m.nome}",
            titulo="Você recebeu uma mensagem",
            explicacao="Alguém escreveu pelo formulário de contato do seu portfólio.",
            texto=m.texto,
            tipo="mensagem",
            nome=m.nome,
            contatos=[m.email],
            idioma=assistente.idioma_da_pergunta(m.texto, "pt"),
            painel=link_do_painel(request),
        )
    )
    if not enviou:
        raise HTTPException(502, "sem_envio")
    return {"ok": True}


@app.post("/api/duvida", dependencies=[Depends(mesma_origem)])
def duvida(d: Duvida, request: Request) -> dict:
    """Manda a pergunta e o contato por e-mail, para o Bruno responder. O contato não é gravado."""
    campos = {"email": d.email, "telefone": d.telefone, "linkedin": d.linkedin}
    contatos = {campo: valor for campo, valor in campos.items() if valor}
    if not contatos:
        raise HTTPException(422, "sem_contato")
    for campo, valor in contatos.items():
        if correio.tipo_de_contato(valor) != campo:
            raise HTTPException(422, f"{campo}_invalido")
    banco.preparar()
    if banco.passou_do_limite(f"duvida:{visitante(request)}", 6, 3600):
        raise HTTPException(429, "devagar")
    enviou = avisar_bruno(
        correio.Aviso(
            assunto=f"Portfólio: pedem sua resposta - {d.pergunta}",
            titulo="Uma pessoa espera sua resposta",
            explicacao="Ela fez uma pergunta no seu portfólio, a IA não soube responder, "
            "e ela deixou um contato para falar com você.",
            texto=d.pergunta,
            faltou=d.faltou,
            nome=d.nome,
            contatos=list(contatos.values()),
            idioma=assistente.idioma_da_pergunta(d.pergunta, "pt"),
            painel=link_do_painel(request),
        )
    )
    if not enviou:
        raise HTTPException(502, "sem_envio")
    return {"ok": True}


def link_do_painel(request: Request) -> str:
    """Na Vercel, usa o endereço oficial do site, e não o que veio no pedido."""
    return f"https://{config.DOMINIO}/painel" if config.DOMINIO else f"{request.base_url}painel"


def avisar_bruno(aviso: correio.Aviso) -> bool:
    """Envia o e-mail, com um teto diário para ninguém usar o site para lotar a caixa dele.

    Avisos com contato têm teto próprio, para não ficarem sem vaga por causa dos outros.
    """
    if banco.passou_do_limite("email:contato" if aviso.contatos else "email:lacuna", 50, banco.DIA):
        return False
    return correio.avisar(aviso)


# Painel


def resumo(sessao: str) -> str:
    """O banco guarda só este resumo. Trocar a senha do painel invalida todas as sessões."""
    return hmac.new(config.PAINEL_SENHA.encode(), sessao.encode(), hashlib.sha256).hexdigest()


def logado(request: Request) -> None:
    sessao = request.cookies.get(COOKIE, "")
    if len(config.PAINEL_SENHA) < 12 or not sessao:
        raise HTTPException(401, "entre de novo")
    banco.preparar()
    if not banco.sessao_valida(resumo(sessao)):
        raise HTTPException(401, "entre de novo")


PROTEGIDO = [Depends(mesma_origem), Depends(logado)]


@app.get("/painel")
def painel(request: Request) -> HTMLResponse:
    return modelos.TemplateResponse(request, "painel.html", {})


@app.post("/api/painel/entrar", dependencies=[Depends(mesma_origem)])
def entrar(s: Senha, request: Request, resposta: Response) -> dict:
    if len(config.PAINEL_SENHA) < 12:
        raise HTTPException(503, "Defina PAINEL_SENHA com 12 caracteres ou mais.")
    banco.preparar()
    if banco.passou_do_limite(f"entrar:{visitante(request)}", 8, 900):
        raise HTTPException(429, "Muitas tentativas. Espere 15 minutos.")
    if not hmac.compare_digest(s.senha.encode(), config.PAINEL_SENHA.encode()):
        raise HTTPException(401, "Senha errada.")
    sessao = secrets.token_urlsafe(32)
    banco.abrir_sessao(resumo(sessao), int(time.time()) + SESSAO)
    resposta.set_cookie(
        COOKIE,
        sessao,
        max_age=SESSAO,
        httponly=True,
        samesite="strict",
        secure=config.NA_VERCEL,
    )
    return {"ok": True}


@app.get("/api/painel", dependencies=PROTEGIDO)
def dados() -> dict:
    return banco.tudo_do_painel()


@app.post("/api/painel/sair", dependencies=[Depends(mesma_origem)])
def sair(request: Request, resposta: Response) -> dict:
    """Cancela a sessão no servidor, para uma cópia do cookie não valer mais."""
    if sessao := request.cookies.get(COOKIE):
        banco.preparar()
        banco.fechar_sessao(resumo(sessao))
    resposta.delete_cookie(COOKIE, httponly=True, samesite="strict", secure=config.NA_VERCEL)
    return {"ok": True}


@app.post("/api/painel/fatos", dependencies=PROTEGIDO)
def criar_fato(f: NovoFato) -> dict:
    banco.salvar_fato(f.titulo, f.texto, f.lacuna)
    return {"ok": True}


@app.post("/api/painel/fatos/restaurar", dependencies=PROTEGIDO)
def restaurar(c: Copia) -> dict:
    banco.restaurar_fatos([(f.titulo, f.texto) for f in c.fatos])
    return {"ok": True}


@app.put("/api/painel/fatos/{id_}", dependencies=PROTEGIDO)
def editar_fato(id_: str, f: NovoFato) -> dict:
    banco.editar_fato(id_, f.titulo, f.texto)
    return {"ok": True}


@app.delete("/api/painel/fatos/{id_}", dependencies=PROTEGIDO)
def remover_fato(id_: str) -> dict:
    banco.apagar_fato(id_)
    return {"ok": True}


@app.delete("/api/painel/lacunas/{id_}", dependencies=PROTEGIDO)
def remover_lacuna(id_: str) -> dict:
    banco.ignorar_lacuna(id_)
    return {"ok": True}


@app.post("/api/painel/{tabela}/apagar", dependencies=PROTEGIDO)
def apagar(tabela: Literal["conversas", "mensagens"], e: Escolha) -> dict:
    banco.apagar(tabela, e.ids)
    return {"ok": True}


# No computador, os arquivos de public/ saem por aqui. Na Vercel, quem entrega é a CDN.
if not config.NA_VERCEL:
    app.mount("/", StaticFiles(directory=config.RAIZ / "public", check_dir=False), name="public")
