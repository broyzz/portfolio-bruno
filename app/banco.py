"""Banco: SQLite no computador e PostgreSQL na nuvem, com o mesmo SQL."""

import re
import sqlite3
import time
import unicodedata
import uuid
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any, Literal

from . import config
from .base import Fato, pendencias_iniciais

DIA = 86_400
DIAS_DE_CONVERSA = 30
ARQUIVO = config.RAIZ / "dados.db"

TABELAS = """
CREATE TABLE IF NOT EXISTS lacunas (
  id TEXT PRIMARY KEY, chave TEXT UNIQUE NOT NULL, falta TEXT NOT NULL, pergunta TEXT NOT NULL,
  motivo TEXT NOT NULL, vezes INTEGER NOT NULL, situacao TEXT NOT NULL, criada BIGINT NOT NULL, vista BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS fatos (
  id TEXT PRIMARY KEY, titulo TEXT NOT NULL, texto TEXT NOT NULL, lacuna TEXT, criado BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS conversas (
  id TEXT PRIMARY KEY, momento BIGINT NOT NULL, pergunta TEXT NOT NULL, resposta TEXT NOT NULL,
  situacao TEXT NOT NULL, motivo TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mensagens (
  id TEXT PRIMARY KEY, momento BIGINT NOT NULL, nome TEXT NOT NULL, email TEXT NOT NULL, texto TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessoes (id TEXT PRIMARY KEY, vence BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS limites (chave TEXT PRIMARY KEY, total INTEGER NOT NULL, vence BIGINT NOT NULL)
"""

_pronto = False


@contextmanager
def conectar() -> Iterator[Callable[..., Any]]:
    """Abre uma conexão, confirma no fim e desfaz se algo falhar."""
    if config.DATABASE_URL:
        import psycopg
        from psycopg.rows import dict_row

        # prepare_threshold=None: compatível com os poolers dos provedores de nuvem.
        with psycopg.connect(config.DATABASE_URL, row_factory=dict_row, prepare_threshold=None) as c:
            yield lambda sql, dados=(): c.execute(sql.replace("?", "%s"), dados)
        return
    if config.NA_VERCEL:
        raise RuntimeError("Na Vercel é preciso definir DATABASE_URL: o disco de lá não guarda dados.")
    arquivo = sqlite3.connect(ARQUIVO, timeout=10)
    arquivo.row_factory = sqlite3.Row
    try:
        with arquivo:
            yield arquivo.execute
    finally:
        arquivo.close()


def preparar() -> None:
    global _pronto
    if _pronto:
        return
    with conectar() as sql:
        for comando in TABELAS.split(";"):
            sql(comando)
        agora = int(time.time())
        for texto in pendencias_iniciais():
            sql(
                "INSERT INTO lacunas VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT (chave) DO NOTHING",
                (uuid.uuid4().hex, chave(texto), texto, "", "dúvida inicial", 0, "pendente", agora, agora),
            )
    _pronto = True


def chave(texto: str) -> str:
    """Junta "Experiência com Kubernetes?" e "kubernetes experiencia" na mesma lacuna."""
    plano = unicodedata.normalize("NFKD", texto.lower()).encode("ascii", "ignore").decode()
    comuns = {
        "a",
        "o",
        "as",
        "os",
        "de",
        "do",
        "da",
        "dos",
        "das",
        "com",
        "em",
        "no",
        "na",
        "e",
        "ou",
        "se",
        "que",
        "bruno",
        "ele",
        "tem",
        "sobre",
        "para",
        "por",
        "um",
        "uma",
        "ja",
        "experiencia",
        "conhecimento",
    }
    palavras = {p.strip(".") for p in re.findall(r"[a-z0-9+#.]+", plano)} - comuns - {""}
    return " ".join(sorted(palavras))[:200] or plano[:200]


DATAS = r"(?:\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|(?:19|20)\d\d\s?[/-]\s?(?:19|20)\d\d)(?!\w|[\s().\-/]?\d)"


def ocultar_pessoais(texto: str) -> str:
    """Tira e-mail, LinkedIn e números longos (telefone, CPF, CNPJ) antes de gravar ou enviar à IA.

    Datas e períodos, como 01/02/2020 e 2018-2022, continuam no texto.
    """
    texto = re.sub(r"(?:https?://)?(?:[\w-]+\.)?linkedin\.com/\S+", "[LinkedIn]", texto, flags=re.IGNORECASE)
    texto = re.sub(r"[\w.+-]+@[\w-]+\.[\w.]+", "[e-mail]", texto)
    return re.sub(rf"(?<!\w)(?!{DATAS})\+?\(?\d(?:[\s().\-/]{{0,3}}\d){{7,14}}(?!\w)", "[número]", texto)


def registrar_lacuna(falta: str, pergunta: str, motivo: str) -> None:
    agora = int(time.time())
    falta, pergunta = ocultar_pessoais(falta)[:300], ocultar_pessoais(pergunta)[:1000]
    with conectar() as sql:
        # Uma lacuna já respondida que volta a aparecer reabre: a resposta não bastou.
        sql(
            """INSERT INTO lacunas VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT (chave) DO UPDATE SET
               vezes = lacunas.vezes + 1, vista = excluded.vista, pergunta = excluded.pergunta, motivo = excluded.motivo,
               situacao = CASE WHEN lacunas.situacao = 'ignorada' THEN 'ignorada' ELSE 'pendente' END""",
            (uuid.uuid4().hex, chave(falta), falta, pergunta, motivo, 1, "pendente", agora, agora),
        )


def registrar_conversa(pergunta: str, resposta: str, situacao: str, motivo: str) -> None:
    agora = int(time.time())
    with conectar() as sql:
        sql("DELETE FROM conversas WHERE momento < ?", (agora - DIAS_DE_CONVERSA * DIA,))
        sql(
            "INSERT INTO conversas VALUES (?,?,?,?,?,?)",
            (uuid.uuid4().hex, agora, ocultar_pessoais(pergunta)[:3000], resposta, situacao, motivo),
        )


def fatos_do_painel() -> list[Fato]:
    with conectar() as sql:
        linhas = sql("SELECT * FROM fatos ORDER BY criado").fetchall()
    return [Fato(f"painel-{f['id']}", f["titulo"], f["texto"], "Informado por Bruno") for f in linhas]


def salvar_fato(titulo: str, texto: str, lacuna: str | None) -> None:
    with conectar() as sql:
        if lacuna:
            sql("DELETE FROM fatos WHERE lacuna = ?", (lacuna,))
            # A pergunta original só serve para o Bruno entender o contexto. Depois disso, é descartada.
            sql("UPDATE lacunas SET situacao = 'respondida', pergunta = '' WHERE id = ?", (lacuna,))
        sql(
            "INSERT INTO fatos VALUES (?,?,?,?,?)",
            (uuid.uuid4().hex[:12], titulo, texto, lacuna, int(time.time())),
        )


def restaurar_fatos(copia: list[tuple[str, str]]) -> None:
    """Traz de volta o que falta, em uma transação só: ou entra tudo, ou nada muda."""
    with conectar() as sql:
        atuais = {(f["titulo"], f["texto"]) for f in sql("SELECT titulo, texto FROM fatos").fetchall()}
        for titulo, texto in dict.fromkeys(copia):
            if (titulo, texto) not in atuais:
                sql(
                    "INSERT INTO fatos VALUES (?,?,?,?,?)",
                    (uuid.uuid4().hex[:12], titulo, texto, None, int(time.time())),
                )


def editar_fato(id_: str, titulo: str, texto: str) -> None:
    with conectar() as sql:
        sql("UPDATE fatos SET titulo = ?, texto = ? WHERE id = ?", (titulo, texto, id_))


def apagar_fato(id_: str) -> None:
    with conectar() as sql:
        fato = sql("SELECT lacuna FROM fatos WHERE id = ?", (id_,)).fetchone()
        if fato and fato["lacuna"]:
            sql("UPDATE lacunas SET situacao = 'pendente' WHERE id = ?", (fato["lacuna"],))
        sql("DELETE FROM fatos WHERE id = ?", (id_,))


def ignorar_lacuna(id_: str) -> None:
    with conectar() as sql:
        sql("UPDATE lacunas SET situacao = 'ignorada', pergunta = '' WHERE id = ?", (id_,))


def apagar(tabela: Literal["conversas", "mensagens"], ids: list[str] | None) -> None:
    """Apaga de vez os itens escolhidos, ou todos quando ids é None."""
    with conectar() as sql:
        if ids is None:
            sql(f"DELETE FROM {tabela}")
        elif ids:
            sql(f"DELETE FROM {tabela} WHERE id IN ({','.join('?' * len(ids))})", tuple(ids))


def abrir_sessao(id_: str, vence: int) -> None:
    with conectar() as sql:
        sql("DELETE FROM sessoes WHERE vence < ?", (int(time.time()),))
        sql("INSERT INTO sessoes VALUES (?,?)", (id_, vence))


def sessao_valida(id_: str) -> bool:
    with conectar() as sql:
        return bool(
            sql("SELECT 1 FROM sessoes WHERE id = ? AND vence > ?", (id_, int(time.time()))).fetchone()
        )


def fechar_sessao(id_: str) -> None:
    with conectar() as sql:
        sql("DELETE FROM sessoes WHERE id = ?", (id_,))


def tudo_do_painel() -> dict:
    with conectar() as sql:
        sql("DELETE FROM conversas WHERE momento < ?", (int(time.time()) - DIAS_DE_CONVERSA * DIA,))

        def lista(comando: str) -> list[dict]:
            return [dict(x) for x in sql(comando).fetchall()]

        return {
            "lacunas": lista(
                "SELECT * FROM lacunas WHERE situacao = 'pendente' ORDER BY vezes DESC, vista DESC"
            ),
            "fatos": lista("SELECT * FROM fatos ORDER BY criado DESC"),
            "conversas": lista("SELECT * FROM conversas ORDER BY momento DESC LIMIT 200"),
            # Só as de versões antigas: hoje os contatos vão por e-mail e não são gravados.
            "mensagens": lista("SELECT * FROM mensagens ORDER BY momento DESC LIMIT 200"),
        }


def passou_do_limite(nome: str, maximo: int, segundos: int) -> bool:
    """Conta usos em janelas fixas. Fica no banco porque a nuvem usa vários servidores."""
    agora = int(time.time())
    janela = f"{nome}:{agora // segundos}"
    with conectar() as sql:
        sql("DELETE FROM limites WHERE vence < ?", (agora,))
        total = sql(
            """INSERT INTO limites VALUES (?, 1, ?)
                       ON CONFLICT (chave) DO UPDATE SET total = limites.total + 1 RETURNING total""",
            (janela, agora + segundos),
        ).fetchone()["total"]
    return total > maximo
