# Portfólio do Bruno, com IA que só responde o que consegue provar

[![CI](https://github.com/broyzz/portfolio-bruno/actions/workflows/ci.yml/badge.svg)](https://github.com/broyzz/portfolio-bruno/actions/workflows/ci.yml)
[![Python 3.12+](https://img.shields.io/badge/python-3.12+-blue.svg)](pyproject.toml)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-green.svg)](LICENSE)

Site em português e inglês. O recrutador pergunta, a IA responde e mostra a fonte. O que ela não sabe vai para um painel, onde você responde e ela passa a saber.

Projeto inspirado na ideia do [portfólio do Enrique Ribeiro](https://github.com/enriquessribeiro/portfolio_ultimate). O código e o layout foram feitos do zero.

## Como rodar (PowerShell)

Requisito: [uv](https://docs.astral.sh/uv/).

```powershell
uv sync
Copy-Item .env.example .env
notepad .env        # preencha GEMINI_API_KEY e PAINEL_SENHA (12 caracteres ou mais)
uv run uvicorn app.main:app --reload
```

- Site: http://127.0.0.1:8000
- Painel: http://127.0.0.1:8000/painel

Sem `GEMINI_API_KEY`, o site e o painel abrem, mas o chat avisa que está desligado.

## Configuração

Tudo fica no `.env`, que não vai para o Git.

| Variável | Para que serve | Padrão |
|---|---|---|
| `GEMINI_API_KEY` | Chave do [Google AI Studio](https://aistudio.google.com/apikey). Liga o chat | vazio |
| `GEMINI_MODELO` | Modelo do Gemini | `gemini-3.5-flash-lite` |
| `PAINEL_SENHA` | Senha do painel, com 12 caracteres ou mais | vazio (painel bloqueado) |
| `DATABASE_URL` | PostgreSQL. Vazio usa o SQLite em `dados.db`. Obrigatória na Vercel | vazio |
| `LIMITE_DIARIO` | Máximo de perguntas por dia no site inteiro | `300` |

Para o painel já nascer com dúvidas a responder, crie `conteudo/pendencias.yaml`. Ele também fica fora do Git:

```yaml
pendencias:
  - "Quantas pessoas Bruno já liderou ao mesmo tempo?"
```

## Testes

```powershell
uv run pytest
uv run ruff check .
uv run ruff format --check .
uv run mypy
```

Os testes não usam internet nem chave: um modelo falso faz o papel da IA e mente de propósito, para conferir se o código barra. As respostas com o Gemini real ainda não foram medidas. As mesmas verificações rodam no GitHub Actions a cada push.

## Como a IA é impedida de inventar

1. Ela só recebe os fatos de `conteudo/conteudo.yaml` e os que você salvou no painel.
2. Cada resposta precisa citar um fato e copiar um trecho dele. O código confere o trecho.
3. Todo número precisa estar nos fatos citados.
4. Um nome que não existe na base só pode aparecer como algo que falta.
5. Uma segunda chamada à IA revisa a resposta contra os fatos.
6. Se reprovar, há uma nova tentativa. Se reprovar de novo, o visitante lê "não tenho essa informação" e a pergunta vai para o painel.

Isso reduz muito o risco, mas nenhuma IA é infalível. Leia as conversas no painel de vez em quando, principalmente no começo.

## Como atualizar

| O que mudou | Onde mexer |
|---|---|
| A IA não soube responder | Painel, na lista de pendências. Vale na hora |
| Emprego, projeto ou texto do site | `conteudo/conteudo.yaml` |
| Currículo em PDF | Salve em `public/cv.pdf` e escreva `/cv.pdf` em `pessoa.cv` |

Se uma resposta do painel corrigir algo que aparece no site, como uma data, corrija também o `conteudo.yaml`.

## Como publicar na Vercel

1. Importe o repositório na Vercel.
2. Crie um PostgreSQL (o Neon, por exemplo) e copie o endereço de conexão.
3. Cadastre `GEMINI_API_KEY`, `PAINEL_SENHA`, `DATABASE_URL` e, se quiser, `LIMITE_DIARIO`.

As respostas dadas no painel do seu computador ficam no `dados.db` e não vão para o banco da nuvem.

## Privacidade

- Perguntas são apagadas depois de 30 dias. E-mails e números longos são ocultados antes de gravar.
- As pendências e as mensagens de contato ficam até você tratar.
- O IP nunca é gravado, só um resumo que muda todo dia.
- Na camada gratuita do Gemini, o Google pode usar o que for enviado. O site avisa o visitante para não mandar dados pessoais.

## Estrutura

| Arquivo | Conteúdo |
|---|---|
| `conteudo/conteudo.yaml` | Textos do site e fatos da IA |
| `conteudo/pendencias.yaml` | Dúvidas iniciais do painel (opcional, fora do Git) |
| `app/config.py` | Leitura do `.env` |
| `app/base.py` | Transforma o conteúdo em fatos que a IA pode citar |
| `app/assistente.py` | Regras da IA e conferência das respostas |
| `app/banco.py` | Pendências, fatos, conversas e limites de uso |
| `app/main.py` | Páginas, chat, contato e painel |
| `app/textos.py` | Textos dos botões e avisos, em português e inglês |
| `app/templates/` | HTML do site e do painel |
| `testes/` | Testes automatizados |
| `public/` | Estilo, scripts e fonte (Archivo, licença OFL) |

## Licença

Código sob a [licença MIT](LICENSE). A fonte Archivo usa a licença [OFL](public/fontes/OFL.txt).
