"""Base de conhecimento: transforma conteudo.yaml em fatos que a IA pode citar."""

from dataclasses import dataclass
from functools import cache

import yaml

from .config import RAIZ
from .textos import TEXTOS


@dataclass(frozen=True)
class Fato:
    id: str
    titulo: str
    texto: str
    fonte: str
    link: str = ""


@cache
def conteudo() -> dict:
    return yaml.safe_load((RAIZ / "conteudo" / "conteudo.yaml").read_text(encoding="utf-8"))


def dados_da_pagina(idioma: str) -> dict:
    """O que o site mostra, em uma língua só. Os campos "detalhes" ficam de fora: são apenas da IA."""
    c, i = conteudo(), idioma
    pessoa = {k: v[i] if isinstance(v, dict) else v for k, v in c["pessoa"].items()}
    return {
        "idioma": i,
        "textos": TEXTOS[i]
        | {"js": {k: v.replace("{email}", pessoa["email"]) for k, v in TEXTOS[i]["js"].items()}},
        "pessoa": pessoa,
        "experiencias": [
            {
                "empresa": e["empresa"],
                "periodo": e["periodo"][i],
                "cargo": e["cargo"][i],
                "pontos": e["pontos"][i],
            }
            for e in c["experiencias"]
        ],
        "formacao": c["formacao"][i],
        "projetos": [
            {k: p[k][i] for k in ("nome", "texto", "medido", "limite")}
            | {"repo": p["repo"], "tecnologias": p["tecnologias"], "casos": p.get("casos")}
            for p in c["projetos"]
        ],
        "outros": [{"repo": p["repo"], "texto": p[i]} for p in c["outros_projetos"]],
        "habilidades": [{"nome": h["nome"][i], "itens": h["itens"]} for h in c["habilidades"]],
    }


def pendencias_iniciais() -> list[str]:
    """Dúvidas que já nascem no painel. O arquivo é particular, não vai para o Git e pode não existir."""
    arquivo = RAIZ / "conteudo" / "pendencias.yaml"
    if not arquivo.exists():
        return []
    return (yaml.safe_load(arquivo.read_text(encoding="utf-8")) or {}).get("pendencias") or []


@cache
def fatos_do_arquivo() -> tuple[Fato, ...]:
    c = conteudo()
    pessoa, fatos = c["pessoa"], []
    fatos.append(
        Fato(
            "resumo",
            "Resumo",
            f"{pessoa['cargo']['pt']}. {pessoa['resumo']['pt']}",
            "LinkedIn",
            pessoa["linkedin"],
        )
    )
    fatos.append(
        Fato(
            "contato",
            "Contato",
            f"E-mail: {pessoa['email']}. LinkedIn: {pessoa['linkedin']} GitHub: {pessoa['github']}",
            "Este site",
        )
    )
    fatos.append(
        Fato("formacao", "Formação", c["formacao"]["pt"] + ".", "Currículo e LinkedIn", pessoa["linkedin"])
    )
    for e in c["experiencias"]:
        texto = f"{e['cargo']['pt']}, {e['empresa']}, {e['periodo']['pt']}. {' '.join(e['pontos']['pt'])} {e['detalhes']}"
        fatos.append(Fato(e["id"], e["empresa"], texto, "LinkedIn", pessoa["linkedin"]))
    for p in c["projetos"]:
        texto = (
            f"Projeto pessoal {p['nome']['pt']}. {p['texto']['pt']} Medido: {p['medido']['pt']} "
            f"Limite: {p['limite']['pt']} Tecnologias: {p['tecnologias']}. {p['detalhes']}"
        )
        fatos.append(Fato(p["id"], p["nome"]["pt"], texto, "GitHub", f"{pessoa['github']}/{p['repo']}"))
    for p in c["outros_projetos"]:
        texto = f"Projeto pessoal {p['repo']}. {p['pt']}. {p['detalhes']}"
        fatos.append(Fato(f"repo-{p['repo']}", p["repo"], texto, "GitHub", f"{pessoa['github']}/{p['repo']}"))
    for n, h in enumerate(c["habilidades"]):
        texto = (
            f"Tecnologias que Bruno lista em {h['nome']['pt']} (sem informar nível nem tempo): {h['itens']}."
        )
        fatos.append(
            Fato(f"habilidades-{n}", f"Tecnologias: {h['nome']['pt']}", texto, "GitHub", pessoa["github"])
        )
    fatos += [Fato(f["id"], f["titulo"], f["texto"], f["fonte"]) for f in c["fatos"]]
    return tuple(fatos)
