import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { chamar, ErroDaApi } from "@/lib/api"
import { BotaoDeTema } from "@/partes/tema"
import "./estilo.css"

type Lacuna = { id: string; falta: string; pergunta: string; motivo: string; vezes: number; vista: number }
type Fato = { id: string; titulo: string; texto: string }
type Mensagem = { id: string; momento: number; nome: string; email: string; texto: string }
type Conversa = { id: string; momento: number; pergunta: string; resposta: string; situacao: string; motivo: string }
type Tudo = { lacunas: Lacuna[]; fatos: Fato[]; mensagens: Mensagem[]; conversas: Conversa[] }

/** Faz um pedido ao painel e recarrega a tela. Devolve se deu certo. */
type Agir = (caminho: string, metodo: string, corpo?: unknown) => Promise<boolean>

const SITUACAO: Record<string, string> = {
  respondida: "respondida",
  parcial: "respondida em parte",
  sem_informacao: "não soube responder",
  particular: "assunto particular",
  fora_do_tema: "fora do tema",
  erro: "a IA falhou",
}
const data = (s: number) => new Date(s * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })

function mensagemDe(erro: unknown) {
  const texto = (erro as Error).message
  return texto === "falha" ? "Não deu certo. Tente de novo." : texto
}

function Painel() {
  const [tudo, setTudo] = useState<Tudo | null>(null)
  const [fora, setFora] = useState(false)
  const [erro, setErro] = useState("")

  const carregar = useCallback(async () => {
    try {
      setTudo(await chamar<Tudo>("/api/painel"))
      setFora(false)
    } catch (e) {
      if (e instanceof ErroDaApi && e.status === 401) setFora(true)
      else setErro("O painel não abriu. Recarregue a página para tentar de novo.")
    }
  }, [])

  useEffect(() => void carregar(), [carregar])

  const agir: Agir = async (caminho, metodo, corpo) => {
    setErro("")
    try {
      await chamar(`/api/painel${caminho}`, metodo, corpo)
      await carregar()
      return true
    } catch (e) {
      if (e instanceof ErroDaApi && e.status === 401) setFora(true)
      setErro(mensagemDe(e))
      return false
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-12">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-5xl font-extrabold tracking-[-.04em]">Painel</h1>
        <BotaoDeTema rotulo="Trocar entre claro e escuro" />
      </header>
      {erro ? <p role="alert" className="mt-6 rounded-xl bg-falta px-4 py-3 font-semibold">{erro}</p> : null}
      {fora ? <Entrar aoEntrar={carregar} /> : tudo ? <Conteudo tudo={tudo} agir={agir} /> : null}
    </main>
  )
}

function Entrar({ aoEntrar }: { aoEntrar: () => Promise<void> }) {
  const [erro, setErro] = useState("")
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErro("")
    try {
      await chamar("/api/painel/entrar", "POST", { senha: new FormData(e.currentTarget).get("senha") })
      await aoEntrar()
    } catch (x) {
      setErro(mensagemDe(x))
    }
  }
  return (
    <form onSubmit={(e) => void enviar(e)} className="mt-10 grid max-w-md gap-3 rounded-2xl bg-card p-6">
      <Label htmlFor="senha" className="text-base font-semibold">Senha</Label>
      <Input id="senha" name="senha" type="password" autoComplete="current-password" required />
      <Button type="submit">Entrar</Button>
      <p role="alert" className="font-semibold text-destructive empty:hidden">{erro}</p>
    </form>
  )
}

function Conteudo({ tudo, agir }: { tudo: Tudo; agir: Agir }) {
  async function adicionar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    if (await agir("/fatos", "POST", Object.fromEntries(new FormData(form)))) form.reset()
  }
  return (
    <>
      <Secao titulo="O que a IA não soube responder" vazio="Nada pendente." nota="Responda e a IA passa a usar a informação na hora. Escreva só o que é verdade e pode ser público.">
        {tudo.lacunas.map((l) => (
          <Pendencia key={l.id} lacuna={l} agir={agir} />
        ))}
      </Secao>
      <section className="mt-14">
        <h2 className="text-2xl tracking-tight">Adicionar informação</h2>
        <form onSubmit={(e) => void adicionar(e)} className="mt-5 grid gap-3 rounded-2xl bg-card p-6">
          <Label htmlFor="titulo" className="text-base font-semibold">Assunto</Label>
          <Input id="titulo" name="titulo" maxLength={300} required />
          <Label htmlFor="fato" className="mt-2 text-base font-semibold">O que a IA pode dizer</Label>
          <Textarea id="fato" name="texto" rows={3} maxLength={2000} required />
          <Button type="submit" className="justify-self-start">Adicionar</Button>
        </form>
      </section>
      <Secao titulo="Informações que você adicionou" vazio="Você ainda não adicionou nada por aqui.">
        {tudo.fatos.map((f) => (
          <Item key={f.id} titulo={f.titulo} texto={f.texto} apagar={() => agir(`/fatos/${f.id}`, "DELETE")} />
        ))}
      </Secao>
      <Secao titulo="Mensagens recebidas" vazio="Nenhuma mensagem.">
        {tudo.mensagens.map((m) => (
          <Item key={m.id} titulo={m.nome} texto={m.texto} apagar={() => agir(`/mensagens/${m.id}`, "DELETE")}>
            {data(m.momento)}, <Contato contato={m.email} />
          </Item>
        ))}
      </Secao>
      <Secao titulo="Conversas dos últimos 30 dias" vazio="Nenhuma conversa ainda.">
        {tudo.conversas.map((c) => (
          <Item key={c.id} titulo={c.pergunta} texto={c.resposta}>
            {data(c.momento)}, {SITUACAO[c.situacao] ?? c.situacao}
            {c.motivo ? ` (${c.motivo})` : ""}
          </Item>
        ))}
      </Secao>
    </>
  )
}

/** Transforma o contato em link: e-mail, LinkedIn ou telefone. */
function Contato({ contato }: { contato: string }) {
  let href = `tel:${contato.replace(/[^\d+]/g, "")}`
  if (contato.includes("@")) href = `mailto:${contato}`
  else if (/linkedin\.com/i.test(contato)) href = `https://${contato.replace(/^https?:\/\//i, "")}`
  return (
    <a href={href} target="_blank" rel="noopener" className="underline underline-offset-4">
      {contato}
    </a>
  )
}

function Secao({ titulo, nota, vazio, children }: { titulo: string; nota?: string; vazio: string; children: ReactNode[] }) {
  return (
    <section className="mt-14">
      <h2 className="text-2xl tracking-tight">{titulo}</h2>
      {nota ? <p className="mt-2 max-w-2xl text-muted-foreground">{nota}</p> : null}
      {children.length ? <div className="mt-5 grid gap-3">{children}</div> : <p className="mt-3 text-muted-foreground">{vazio}</p>}
    </section>
  )
}

function Item({ titulo, texto, apagar, children }: { titulo: string; texto: string; apagar?: () => Promise<boolean>; children?: ReactNode }) {
  return (
    <article className="rounded-2xl bg-card p-5 wrap-anywhere">
      <h3 className="whitespace-pre-wrap">{titulo}</h3>
      {children ? <p className="text-sm text-muted-foreground">{children}</p> : null}
      <p className="mt-2 whitespace-pre-wrap">{texto}</p>
      {apagar ? <Button variant="link" className="mt-1 h-11 px-0 text-foreground underline" onClick={() => void apagar()}>Apagar</Button> : null}
    </article>
  )
}

function Pendencia({ lacuna: l, agir }: { lacuna: Lacuna; agir: Agir }) {
  const [texto, setTexto] = useState("")
  const nota = l.vezes
    ? `Pedido ${l.vezes} ${l.vezes > 1 ? "vezes" : "vez"}, a última em ${data(l.vista)}. Motivo: ${l.motivo}.`
    : "Dúvida que surgiu ao montar o site."
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void agir("/fatos", "POST", { titulo: l.falta, texto, lacuna: l.id })
      }}
      className="rounded-2xl bg-card p-5 wrap-anywhere"
    >
      <h3>{l.falta}</h3>
      {l.pergunta && l.pergunta !== l.falta ? <p className="text-sm text-muted-foreground">Pergunta: {l.pergunta}</p> : null}
      <p className="text-sm text-muted-foreground">{nota}</p>
      <Textarea
        aria-label={`Resposta para: ${l.falta}`}
        placeholder="Ex.: Bruno usou Kubernetes por 1 ano na empresa X."
        rows={2}
        maxLength={2000}
        required
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        className="mt-3"
      />
      <div className="mt-3 flex flex-wrap items-center gap-5">
        <Button type="submit">Salvar resposta</Button>
        <Button type="button" variant="link" className="px-0 text-foreground underline" onClick={() => void agir(`/lacunas/${l.id}`, "DELETE")}>
          Ignorar
        </Button>
      </div>
    </form>
  )
}

createRoot(document.getElementById("raiz")!).render(<Painel />)
