export type Idioma = "pt" | "en"

export type Projeto = {
  nome: string
  repo: string
  texto: string
  medido: string
  limite: string
  tecnologias: string
  casos: { certos: number; total: number } | null
}

/** O que o FastAPI escreve na página, já na língua do visitante. */
export type Dados = {
  idioma: Idioma
  textos: Record<string, string> & { sugestoes: string[]; js: Record<string, string> }
  pessoa: Record<"nome" | "email" | "linkedin" | "github" | "cv" | "cargo" | "resumo" | "disponibilidade", string>
  experiencias: { empresa: string; periodo: string; cargo: string; pontos: string[] }[]
  formacao: string
  projetos: Projeto[]
  outros: { repo: string; texto: string }[]
  habilidades: { nome: string; itens: string }[]
}

export type Prova = { titulo: string; fonte: string; link: string; trechos: string[] }
export type Resposta = { situacao: string; texto: string; provas: Prova[]; faltou: string[] }
