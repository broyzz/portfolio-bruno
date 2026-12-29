"""Site, chat e painel."""

import hashlib
import hmac
import logging
import time
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from urllib.parse import urlparse

from fastapi import BackgroundTasks, Cookie, Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import HTMLResponse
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


def _limite(maximo: int) -> StringConstraints:
    """Texto obrigatório, sem espaços nas pontas e com tamanho máximo."""
    return StringConstraints(strip_whitespace=True, min_length=1, max_length=maximo)


class Fala(BaseModel):
    autor: Literal["visitante", "assistente"]
    texto: Annotated[str, _limite(3000)]


class Pergunta(BaseModel):
    texto: Annotated[str, _limite(3000)]
    idioma: Literal["pt", "en"] = "pt"
    historico: list[Fala] = []


class Mensagem(BaseModel):
    nome: Annotated[str, _limite(100)]
    email: Annotated[
        str, StringConstraints(strip_whitespace=True, max_length=200, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    ]
    texto: Annotated[str, _limite(3000)]
    empresa_site: str = ""  # campo invisível: só robôs preenchem


class Duvida(BaseModel):
    """Pergunta que a IA não soube responder, com o contato de quem perguntou."""

    pergunta: Annotated[str, _limite(3000)]
    faltou: Annotated[list[Annotated[str, _limite(3000)]], Field(max_length=5)] = []
    contato: Annotated[str, _limite(200)]


class NovoFato(BaseModel):
    titulo: Annotated[str, _limite(300)]
    texto: Annotated[str, _limite(2000)]
    lacuna: str | None = None


class Senha(BaseModel):
    senha: str


@app.middleware("http")
async def cabecalhos(request: Request, seguir: Callable[[Request], Awaitable[Response]]) -> Response:
    r = await seguir(request)
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["X-Frame-Options"] = "DENY"
    r.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    r.headers["Content-Security-Policy"] = (
        "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    )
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
    historico = [m.model_dump() for m in p.historico[-6:]]
    try:
        r = assistente.responder(p.texto, historico, fatos, p.idioma, f"{datetime.now(BRASILIA):%d/%m/%Y}")
    except assistente.ModeloIndisponivel as erro:
        log.error("chat: %s", erro)
        banco.registrar_conversa(p.texto, "", "erro", str(erro))
        raise HTTPException(503, "indisponivel") from erro
    for falta in r.faltou:
        banco.registrar_lacuna(falta, p.texto, r.motivo)
    if r.faltou:
        # Sai depois da resposta, para o visitante não esperar o envio.
        pergunta = banco.ocultar_pessoais(p.texto)
        depois.add_task(
            avisar_bruno,
            correio.Aviso(
                assunto=f"Portfólio: pergunta sem resposta - {pergunta}",
                titulo="A IA não soube responder",
                explicacao="Alguém fez uma pergunta no seu portfólio e a IA não tinha a informação. "
                "Se a pessoa deixar um contato, você recebe outro e-mail com ele.",
                texto=pergunta,
                faltou=[banco.ocultar_pessoais(f) for f in r.faltou],
                painel=link_do_painel(request),
            ),
        )
    banco.registrar_conversa(p.texto, r.texto, r.situacao, r.motivo)
    return {"situacao": r.situacao, "texto": r.texto, "provas": r.provas, "faltou": r.faltou}


@app.post("/api/contato", dependencies=[Depends(mesma_origem)])
def contato(m: Mensagem, request: Request) -> dict:
    if m.empresa_site:
        return {"ok": True}
    banco.preparar()
    if banco.passou_do_limite(f"contato:{visitante(request)}", 3, 3600):
        raise HTTPException(429, "devagar")
    banco.salvar_mensagem(m.nome, m.email, m.texto)
    avisar_bruno(
        correio.Aviso(
            assunto=f"Portfólio: mensagem de {m.nome}",
            titulo="Você recebeu uma mensagem",
            explicacao="Alguém escreveu pelo formulário de contato do seu portfólio.",
            texto=m.texto,
            tipo="mensagem",
            nome=m.nome,
            contato=m.email,
            idioma=assistente.idioma_da_pergunta(m.texto, "pt"),
            painel=link_do_painel(request),
        )
    )
    return {"ok": True}


@app.post("/api/duvida", dependencies=[Depends(mesma_origem)])
def duvida(d: Duvida, request: Request) -> dict:
    """Guarda a pergunta com o contato e avisa o Bruno, para ele responder direto à pessoa."""
    if not correio.tipo_de_contato(d.contato):
        raise HTTPException(422, "contato_invalido")
    banco.preparar()
    if banco.passou_do_limite(f"duvida:{visitante(request)}", 6, 3600):
        raise HTTPException(429, "devagar")
    texto = d.pergunta
    if d.faltou and d.faltou != [d.pergunta]:
        texto += f"\n\nO que a IA não soube: {'; '.join(d.faltou)}"
    banco.salvar_mensagem("Pergunta que a IA não soube", d.contato, texto)
    avisar_bruno(
        correio.Aviso(
            assunto=f"Portfólio: pedem sua resposta - {d.pergunta}",
            titulo="Uma pessoa espera sua resposta",
            explicacao="Ela fez uma pergunta no seu portfólio, a IA não soube responder, "
            "e ela deixou um contato para falar com você.",
            texto=d.pergunta,
            faltou=d.faltou,
            contato=d.contato,
            idioma=assistente.idioma_da_pergunta(d.pergunta, "pt"),
            painel=link_do_painel(request),
        )
    )
    return {"ok": True}


def link_do_painel(request: Request) -> str:
    """Na Vercel, usa o endereço oficial do site, e não o que veio no pedido."""
    return f"https://{config.DOMINIO}/painel" if config.DOMINIO else f"{request.base_url}painel"


def avisar_bruno(aviso: correio.Aviso) -> None:
    """Envia o e-mail, com um teto diário para ninguém usar o site para lotar a caixa dele.

    Avisos com contato têm teto próprio, para não ficarem sem vaga por causa dos outros.
    """
    if not banco.passou_do_limite("email:contato" if aviso.contato else "email:lacuna", 50, banco.DIA):
        correio.avisar(aviso)


# Painel


def assinatura(vence: int) -> str:
    return hmac.new(config.PAINEL_SENHA.encode(), f"painel:{vence}".encode(), hashlib.sha256).hexdigest()


def logado(sessao: Annotated[str, Cookie()] = "") -> None:
    vence, _, sinal = sessao.partition(".")
    if len(config.PAINEL_SENHA) < 12 or not vence.isdigit() or int(vence) < time.time():
        raise HTTPException(401, "entre de novo")
    if not hmac.compare_digest(sinal, assinatura(int(vence))):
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
    vence = int(time.time()) + SESSAO
    resposta.set_cookie(
        "sessao",
        f"{vence}.{assinatura(vence)}",
        max_age=SESSAO,
        httponly=True,
        samesite="strict",
        secure=config.NA_VERCEL,
    )
    return {"ok": True}


@app.get("/api/painel", dependencies=PROTEGIDO)
def dados(resposta: Response) -> dict:
    banco.preparar()
    resposta.headers["Cache-Control"] = "no-store"
    return banco.tudo_do_painel()


@app.post("/api/painel/fatos", dependencies=PROTEGIDO)
def criar_fato(f: NovoFato) -> dict:
    banco.salvar_fato(f.titulo, f.texto, f.lacuna)
    return {"ok": True}


@app.delete("/api/painel/fatos/{id_}", dependencies=PROTEGIDO)
def remover_fato(id_: str) -> dict:
    banco.apagar_fato(id_)
    return {"ok": True}


@app.delete("/api/painel/lacunas/{id_}", dependencies=PROTEGIDO)
def remover_lacuna(id_: str) -> dict:
    banco.ignorar_lacuna(id_)
    return {"ok": True}


@app.delete("/api/painel/mensagens/{id_}", dependencies=PROTEGIDO)
def remover_mensagem(id_: str) -> dict:
    banco.apagar_mensagem(id_)
    return {"ok": True}


# No computador, os arquivos de public/ saem por aqui. Na Vercel, quem entrega é a CDN.
if not config.NA_VERCEL:
    app.mount("/", StaticFiles(directory=config.RAIZ / "public", check_dir=False), name="public")
