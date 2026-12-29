# Portfólio do Bruno, com IA que só responde o que consegue provar

[![CI](https://github.com/broyzz/portfolio-bruno/actions/workflows/ci.yml/badge.svg)](https://github.com/broyzz/portfolio-bruno/actions/workflows/ci.yml)
[![Python 3.12+](https://img.shields.io/badge/python-3.12+-blue.svg)](pyproject.toml)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-green.svg)](LICENSE)

**Veja no ar: [portfolio-bruno-sage.vercel.app](https://portfolio-bruno-sage.vercel.app)**

Site em português e inglês, com tema claro e escuro. É o meu portfólio e também um projeto aberto: você pode [usar no seu](#use-no-seu-portfólio), mantendo os créditos.

O recrutador pergunta, a IA responde e mostra a fonte. Quando ela não sabe, avisa o Bruno por e-mail, com o link do painel, e pede um contato, que segue em outro e-mail. Ele responde no painel, e ela passa a usar essa resposta nas próximas perguntas.

Projeto inspirado na ideia do [portfólio do Enrique Ribeiro](https://github.com/enriquessribeiro/portfolio_ultimate). O código e o layout foram feitos do zero.

## Como rodar (PowerShell)

Requisitos: [Git](https://git-scm.com/) e [uv](https://docs.astral.sh/uv/). Sem o Git, baixe pelo botão **Code > Download ZIP**.

```powershell
git clone https://github.com/broyzz/portfolio-bruno.git
cd portfolio-bruno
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
| `EMAIL_USUARIO` | Gmail que envia os avisos | vazio (sem avisos) |
| `EMAIL_SENHA_APP` | [Senha de app](https://myaccount.google.com/apppasswords) desse Gmail. Não é a senha da conta | vazio |
| `EMAIL_DESTINO` | Quem recebe os avisos | o próprio `EMAIL_USUARIO` |

Sem o e-mail configurado, as perguntas sem resposta aparecem só no painel. Mensagens e contatos não são aceitos: a pessoa vê seu e-mail para escrever direto. O aviso traz botões conforme o contato: rascunho no Gmail, perfil no LinkedIn ou conversa no WhatsApp. Telefone sem código do país é tratado como do Brasil. São no máximo 50 avisos por dia de perguntas sem resposta e outros 50 com contato.

Para o painel já nascer com dúvidas a responder, crie `conteudo/pendencias.yaml`. Ele também fica fora do Git:

```yaml
pendencias:
  - "Quantas pessoas Bruno já liderou ao mesmo tempo?"
```

## Use no seu portfólio

1. Faça um fork, ou baixe o projeto, e siga os passos de [Como rodar](#como-rodar-powershell).
2. Troque os dados em `conteudo/conteudo.yaml`: contato, experiências, projetos e o que a IA pode dizer. Ela só responde com o que estiver ali e no painel.
3. Troque o meu nome nos textos. Este comando mostra onde ele aparece:

   ```powershell
   git grep -n "Bruno" -- app conteudo frontend/src
   ```

   Os principais arquivos são `app/textos.py`, `app/assistente.py`, `app/correio.py` e `app/templates/aviso.html`.
4. Se quiser, mude as cores em `frontend/src/estilo.css` e gere a [interface](#interface) de novo.
5. Rode os testes. Alguns conferem os meus dados e precisam ser adaptados aos seus.
6. [Publique na Vercel](#como-publicar-na-vercel) com as suas próprias chaves.

### Créditos

A [licença MIT](LICENSE) permite usar, mudar e publicar, desde que o aviso de copyright e o texto da licença continuem no projeto. Peço também que você deixe o crédito no seu README, como fiz com o Enrique:

```markdown
Baseado no [portfólio com IA do Bruno Oliveira Marques](https://github.com/broyzz/portfolio-bruno).
```

## Interface

Feita em React, TypeScript, Tailwind CSS, shadcn/ui e Magic UI, na pasta `frontend/`. O resultado compilado fica em `public/app` e vai para o Git, por isso só precisa de [Node.js](https://nodejs.org/) quem for mudar o visual:

```powershell
cd frontend
npm install
npm run build
```

As cores ficam em `frontend/src/estilo.css`. Letra e quadrado cheios indicam o que foi conferido; vazados, o que não foi.

## Testes

```powershell
uv run playwright install chromium   # só na primeira vez
uv run pytest
uv run ruff check .
uv run ruff format --check .
uv run mypy
```

Os testes não usam internet nem chave: um modelo falso faz o papel da IA e mente de propósito, para conferir se o código barra. Parte deles abre o site em um navegador. No GitHub Actions, as mesmas verificações rodam a cada push, e os testes do site rodam também em um PostgreSQL. Para fazer isso no computador, defina `TESTE_DATABASE_URL` com um banco só de teste, porque as tabelas dele são apagadas.

Com o Gemini real, houve só um teste manual com cerca de quinze perguntas, sem medição de acerto.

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

1. Em [vercel.com/new](https://vercel.com/new), entre com o GitHub e importe este repositório (ou o seu fork).
2. Antes de publicar, cadastre `GEMINI_API_KEY`, `PAINEL_SENHA` e, se quiser, `LIMITE_DIARIO` e as três variáveis de e-mail. Não cadastre `DATABASE_URL`: se ela já existir, a conexão do banco falha.
3. Publique. Depois, na aba **Storage** do projeto, crie um banco **Neon** e conecte-o ao projeto. Ele preenche `DATABASE_URL`.
4. Em **Deployments**, publique de novo para o site enxergar o banco.

A cada push na `main`, a Vercel atualiza o site.

As respostas dadas no painel do seu computador ficam no `dados.db` e não vão para o banco da nuvem.

## Privacidade

- Contatos e mensagens de visitantes vão só por e-mail. Não são gravados no banco nem aparecem nos logs. Se o envio falhar, a pessoa é avisada na hora.
- Perguntas são apagadas depois de 30 dias, ou antes, pelo painel. E-mails, perfis do LinkedIn e números longos são ocultados antes de gravar e de enviar à IA.
- As perguntas sem resposta ficam até você tratar. Depois disso, o site guarda só o assunto e a sua resposta.
- O IP nunca é gravado, só um resumo que muda todo dia.
- Na camada gratuita do Gemini, o Google pode usar o que for enviado. O site avisa o visitante para não mandar dados pessoais.

## Segurança

- **Painel:** senha de 12 caracteres ou mais, 8 tentativas a cada 15 minutos e sessão de 12 horas. Sair ou trocar a senha cancela a sessão no servidor.
- **Pedidos:** têm limite de tamanho e de uso por visitante. Pedidos de outros sites são recusados.
- **Páginas:** a política de conteúdo (CSP) só permite arquivos do próprio site.
- **E-mails:** o texto do visitante nunca vira HTML.
- **Dependências:** a CI procura falhas conhecidas a cada envio.
- **Cópia das respostas:** no painel, **Respostas > Baixar cópia** salva tudo em um arquivo, e **Restaurar cópia** traz de volta o que faltar.

## Estrutura

| Arquivo | Conteúdo |
|---|---|
| `conteudo/conteudo.yaml` | Textos do site e fatos da IA |
| `conteudo/pendencias.yaml` | Dúvidas iniciais do painel (opcional, fora do Git) |
| `app/config.py` | Leitura do `.env` |
| `app/base.py` | Transforma o conteúdo em fatos que a IA pode citar |
| `app/assistente.py` | Regras da IA e conferência das respostas |
| `app/banco.py` | Pendências, fatos, conversas e limites de uso |
| `app/correio.py` | Avisos por e-mail |
| `app/main.py` | Páginas, chat, contato e painel |
| `app/textos.py` | Textos dos botões e avisos, em português e inglês |
| `app/templates/` | Página que carrega a interface |
| `frontend/` | Código da interface em React |
| `testes/` | Testes automatizados |
| `public/` | Interface compilada, ícone, tema e fonte (Archivo, licença OFL) |

## Licença

Código sob a [licença MIT](LICENSE). A fonte Archivo usa a licença [OFL](public/fontes/OFL.txt).
