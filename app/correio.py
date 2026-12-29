"""Avisos por e-mail para o Bruno, pela conta do Gmail dele. Os contatos só existem aqui: nada é gravado."""

import logging
import re
import smtplib
from dataclasses import dataclass, field
from email.message import EmailMessage
from email.utils import formataddr
from pathlib import Path
from urllib.parse import quote

from jinja2 import Environment, FileSystemLoader

from . import config

log = logging.getLogger("uvicorn.error")
EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
# O texto vem de visitantes: o autoescape impede que ele vire HTML dentro do e-mail.
modelos = Environment(loader=FileSystemLoader(Path(__file__).parent / "templates"), autoescape=True)

SO_AQUI = "Estes dados só existem neste e-mail. O site não guarda contatos."
RASCUNHO = {
    "pt": {
        "assunto": "Resposta à sua pergunta no meu portfólio",
        "ola": "Olá",
        "pergunta": "Aqui é o Bruno Oliveira Marques. Você perguntou no meu portfólio:",
        "mensagem": "Aqui é o Bruno Oliveira Marques. Recebi a mensagem que você enviou pelo meu portfólio:",
    },
    "en": {
        "assunto": "Your question on my portfolio",
        "ola": "Hi",
        "pergunta": "This is Bruno Oliveira Marques. You asked on my portfolio:",
        "mensagem": "This is Bruno Oliveira Marques. I got the message you sent through my portfolio:",
    },
}


@dataclass
class Aviso:
    """O que o e-mail mostra. `tipo` é "pergunta" ou "mensagem"; `contato` pode ficar vazio."""

    assunto: str
    titulo: str
    explicacao: str
    texto: str
    painel: str
    tipo: str = "pergunta"
    faltou: list[str] = field(default_factory=list)
    nome: str = ""
    contato: str = ""
    idioma: str = "pt"


def tipo_de_contato(contato: str) -> str:
    """Reconhece e-mail, LinkedIn ou telefone. Devolve vazio se não for nenhum deles."""
    if EMAIL.fullmatch(contato):
        return "email"
    if re.fullmatch(r"(https?://)?([\w-]+\.)?linkedin\.com/\S+", contato, re.IGNORECASE):
        return "linkedin"
    if re.fullmatch(r"\+?[\d\s().-]+", contato) and 8 <= len(re.sub(r"\D", "", contato)) <= 15:
        return "telefone"
    return ""


def numero_internacional(telefone: str) -> str:
    """Só os dígitos, com o código do país. Sem "+", um número com DDD é tratado como do Brasil.

    Devolve vazio quando falta o DDD, porque o link não funcionaria.
    """
    digitos = re.sub(r"\D", "", telefone)
    if telefone.strip().startswith("+"):
        return digitos
    digitos = digitos.lstrip("0")
    if len(digitos) in (10, 11):
        return f"55{digitos}"
    return digitos if len(digitos) >= 12 else ""


def acoes(a: Aviso) -> list[tuple[str, str]]:
    """Botões para responder à pessoa: texto e link. O primeiro é o principal."""
    r = RASCUNHO[a.idioma]
    trecho = a.texto if len(a.texto) <= 400 else f"{a.texto[:400]}..."
    ola = f"{r['ola']}, {a.nome}!" if a.nome else f"{r['ola']}!"
    corpo = quote(f'{ola}\n\n{r[a.tipo]}\n"{trecho}"\n\n', safe="")
    match tipo_de_contato(a.contato):
        case "email":
            para, assunto = quote(a.contato, safe="@"), quote(r["assunto"], safe="")
            gmail = f"https://mail.google.com/mail/?view=cm&fs=1&to={para}&su={assunto}&body={corpo}"
            return [
                ("Abrir rascunho no Gmail", gmail),
                ("Usar outro app de e-mail", f"mailto:{para}?subject={assunto}&body={corpo}"),
            ]
        case "linkedin":
            endereco = re.sub(r"^https?://", "", a.contato, flags=re.IGNORECASE)
            return [("Abrir perfil no LinkedIn", f"https://{endereco}")]
        case "telefone" if numero := numero_internacional(a.contato):
            return [
                ("Responder no WhatsApp", f"https://wa.me/{numero}?text={corpo}"),
                ("Ligar", f"tel:+{numero}"),
            ]
    return []


def montar(a: Aviso) -> EmailMessage:
    """Monta o e-mail em HTML, com uma versão em texto para quem não abre HTML."""
    m = EmailMessage()
    m["Subject"] = " ".join(a.assunto.split())[:150]
    m["From"] = formataddr(("Portfólio do Bruno", config.EMAIL_USUARIO))
    m["To"] = config.EMAIL_DESTINO or config.EMAIL_USUARIO
    if tipo_de_contato(a.contato) == "email":
        m["Reply-To"] = a.contato  # responder o aviso já responde à pessoa
    botoes = acoes(a)
    rotulo = {"email": "E-mail", "linkedin": "LinkedIn", "telefone": "Telefone"}.get(
        tipo_de_contato(a.contato), ""
    )
    partes = [a.titulo, a.explicacao, f"{a.tipo.capitalize()}:\n{a.texto}"]
    if a.faltou:
        partes.append(f"O que a IA não soube: {'; '.join(a.faltou)}")
    if a.contato:
        partes.append("\n".join(filter(None, [a.nome, f"{rotulo}: {a.contato}"])))
    partes += [f"{texto}:\n{link}" for texto, link in botoes]
    partes.append(f"Painel:\n{a.painel}" if a.tipo == "pergunta" else SO_AQUI)
    if a.contato and a.tipo == "pergunta":
        partes.append(SO_AQUI)
    m.set_content("\n\n".join(partes))
    html = modelos.get_template("aviso.html").render(a=a, botoes=botoes, rotulo=rotulo, so_aqui=SO_AQUI)
    m.add_alternative(html, subtype="html")
    return m


def avisar(a: Aviso) -> bool:
    """Envia o aviso e devolve se deu certo. Tenta duas vezes, porque o contato não fica guardado."""
    if not (config.EMAIL_USUARIO and config.EMAIL_SENHA_APP):
        return False
    for _ in range(2):
        try:
            with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=8) as servidor:
                servidor.login(config.EMAIL_USUARIO, config.EMAIL_SENHA_APP)
                servidor.send_message(montar(a))
            return True
        except (OSError, smtplib.SMTPException, ValueError) as erro:
            # Só o tipo do erro: a mensagem completa poderia levar o contato para os logs.
            log.error("e-mail não enviado: %s", type(erro).__name__)
    return False
