"""Configurações lidas do ambiente ou do arquivo .env."""

import os
from pathlib import Path

from dotenv import load_dotenv

RAIZ = Path(__file__).resolve().parent.parent
load_dotenv(RAIZ / ".env")


def _texto(nome: str, padrao: str = "") -> str:
    return os.getenv(nome, "").strip() or padrao


GEMINI_API_KEY = _texto("GEMINI_API_KEY")
GEMINI_MODELO = _texto("GEMINI_MODELO", "gemini-3.5-flash-lite")
PAINEL_SENHA = _texto("PAINEL_SENHA")
DATABASE_URL = _texto("DATABASE_URL")
LIMITE_DIARIO = int(_texto("LIMITE_DIARIO", "300"))
NA_VERCEL = bool(os.getenv("VERCEL"))
