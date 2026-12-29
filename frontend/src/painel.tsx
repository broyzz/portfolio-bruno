import { BookOpen, ChevronDown, CircleHelp, Download, ExternalLink, LogOut, Mail, MessagesSquare, Pencil, Plus, Search, Upload, type LucideIcon } from "lucide-react"
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { chamar, ErroDaApi } from "@/lib/api"
import { cn } from "@/lib/utils"
import { BotaoDeTema } from "@/partes/tema"
import "./estilo.css"

type Lacuna = { id: string; falta: string; pergunta: string; motivo: string; vezes: number; vista: number }
type Fato = { id: string; titulo: string; texto: string; criado: number }
type Mensagem = { id: string; momento: number; nome: string; email: string; texto: string }
type Conversa = { id: string; momento: number; pergunta: string; resposta: string; situacao: string; motivo: string }
type Tudo = { lacunas: Lacuna[]; fatos: Fato[]; mensagens: Mensagem[]; conversas: Conversa[] }

/** Faz um pedido ao painel e recarrega a tela. Devolve se deu certo. */
type Agir = (caminho: string, metodo: string, corpo?: unknown, aviso?: string) => Promise<boolean>

const AREAS = {
  perguntas: { nome: "Perguntas", titulo: "Perguntas sem resposta", nota: "O que você responder aqui, a IA usa já na próxima pergunta. Escreva só o que pode ser público.", icone: CircleHelp },
  mensagens: { nome: "Antigas", titulo: "Mensagens antigas", nota: "Recebidas antes de o site parar de guardar contatos. Anote o que precisar e apague. As novas vão só para o seu e-mail.", icone: Mail },
  respostas: { nome: "Respostas", titulo: "Respostas que você ensinou", nota: "A IA usa estas informações junto com o seu currículo. Baixe uma cópia de vez em quando, para não depender só do banco.", icone: BookOpen },
  conversas: { nome: "Conversas", titulo: "Conversas", nota: "O que perguntaram nos últimos 30 dias e o que a IA respondeu.", icone: MessagesSquare },
} satisfies Record<string, { nome: string; titulo: string; nota: string; icone: LucideIcon }>
type Area = keyof typeof AREAS

const SITUACAO: Record<string, string> = {
  respondida: "Respondida",
  parcial: "Respondida em parte",
  sem_informacao: "Sem resposta",
  particular: "Assunto particular",
  fora_do_tema: "Fora do tema",
  erro: "A IA falhou",
}
const SEM_RESPOSTA = ["sem_informacao", "parcial", "erro"]

const data = (s: number) => new Date(s * 1000).toLocaleString("pt-BR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
const simples = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
const areaDaUrl = (): Area => (location.hash.slice(1) in AREAS ? (location.hash.slice(1) as Area) : "perguntas")

function mensagemDe(erro: unknown) {
  const texto = (erro as Error).message
  return texto === "falha" ? "Não deu certo. Tente de novo." : texto
}

function Painel() {
  const [tudo, setTudo] = useState<Tudo | null>(null)
  const [fora, setFora] = useState(false)
  const [erro, setErro] = useState("")
  const [aviso, setAviso] = useState("")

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
  useEffect(() => {
    const espera = setTimeout(() => setAviso(""), 5000)
    return () => clearTimeout(espera)
  }, [aviso])

  const agir: Agir = async (caminho, metodo, corpo, feito = "") => {
    setErro("")
    try {
      await chamar(`/api/painel${caminho}`, metodo, corpo)
      await carregar()
      setAviso(feito)
      return true
    } catch (e) {
      if (e instanceof ErroDaApi && e.status === 401) setFora(true)
      setErro(mensagemDe(e))
      return false
    }
  }

  async function sair() {
    await chamar("/api/painel/sair", "POST").catch(() => null)
    setTudo(null)
    setFora(true)
  }

  return (
    <>
      {fora ? <Entrar aoEntrar={carregar} /> : tudo ? <Conteudo tudo={tudo} agir={agir} sair={sair} /> : null}
      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-10 flex justify-center">
        <p role="alert" className="rounded-xl bg-erro px-5 py-3 font-semibold text-background shadow-lg empty:hidden">{erro}</p>
        <p role="status" className="rounded-xl bg-foreground px-5 py-3 font-semibold text-background shadow-lg empty:hidden">{erro ? "" : aviso}</p>
      </div>
    </>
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
    <main className="mx-auto grid min-h-dvh max-w-sm content-center px-5 py-10">
      <h1 className="text-4xl font-extrabold tracking-[-.035em]">Painel do portfólio</h1>
      <form onSubmit={(e) => void enviar(e)} className="mt-8 grid gap-3">
        <Label htmlFor="senha" className="text-base font-semibold">Senha</Label>
        <Input id="senha" name="senha" type="password" autoComplete="current-password" required autoFocus />
        <Button type="submit">Entrar</Button>
        <p role="alert" className="font-semibold text-destructive empty:hidden">{erro}</p>
      </form>
    </main>
  )
}

function Conteudo({ tudo, agir, sair }: { tudo: Tudo; agir: Agir; sair: () => Promise<void> }) {
  const [area, setArea] = useState(areaDaUrl)
  useEffect(() => {
    const trocar = () => {
      setArea(areaDaUrl())
      scrollTo(0, 0)
    }
    addEventListener("hashchange", trocar)
    return () => removeEventListener("hashchange", trocar)
  }, [])

  const total: Record<Area, number> = { perguntas: tudo.lacunas.length, mensagens: tudo.mensagens.length, respostas: tudo.fatos.length, conversas: tudo.conversas.length }
  const areas = (Object.keys(AREAS) as Area[]).filter((a) => a !== "mensagens" || total.mensagens > 0 || area === "mensagens")
  const { titulo, nota } = AREAS[area]
  return (
    <div className="lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="border-b-2 bg-card lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-r-2 lg:border-b-0 lg:px-4 lg:py-6">
        <div className="flex items-center justify-between gap-3 px-5 pt-4 lg:px-3 lg:pt-0">
          <p className="text-xl font-extrabold tracking-[-.02em]">Portfólio</p>
          <div className="flex items-center gap-1 lg:hidden">
            <Atalhos sair={sair} />
          </div>
        </div>
        <nav aria-label="Áreas do painel" className="grid auto-cols-fr grid-flow-col px-1 lg:grid-flow-row pt-2 lg:mt-8 lg:grid-cols-1 lg:gap-1 lg:p-0">
          {areas.map((a) => {
            const Icone = AREAS[a].icone
            const pendente = (a === "perguntas" || a === "mensagens") && total[a] > 0
            return (
              <a
                key={a}
                href={`#${a}`}
                aria-current={a === area ? "page" : undefined}
                className={cn(
                  "relative flex min-h-14 flex-col items-center justify-center gap-0.5 border-b-4 border-transparent text-[.8125rem] font-semibold text-muted-foreground hover:text-foreground lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-xl lg:border-0 lg:px-3 lg:text-base",
                  a === area && "border-acento text-foreground lg:bg-primary lg:text-primary-foreground lg:hover:text-primary-foreground"
                )}
              >
                <Icone aria-hidden className="size-5" />
                {AREAS[a].nome}
                <span
                  className={cn(
                    "tabular-nums max-lg:absolute max-lg:top-1 max-lg:left-1/2 max-lg:ml-2 lg:ml-auto lg:text-sm",
                    pendente ? "min-w-5 rounded-full bg-primary px-1.5 text-center text-xs leading-5 font-bold text-primary-foreground" : "max-lg:hidden",
                    pendente && a === area && "lg:bg-primary-foreground lg:text-primary"
                  )}
                >
                  {total[a]}
                </span>
              </a>
            )
          })}
        </nav>
        <div className="mt-auto hidden items-center gap-1 border-t-2 pt-4 lg:flex">
          <Atalhos sair={sair} />
        </div>
      </aside>
      <main className="mx-auto w-full max-w-4xl px-5 pt-8 pb-24 sm:px-8 lg:px-12 lg:pt-12">
        <h1 className="text-3xl font-extrabold tracking-[-.03em] sm:text-4xl">{titulo}</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">{nota}</p>
        <div key={area} className="mt-8">
          {area === "perguntas" ? <Perguntas lacunas={tudo.lacunas} agir={agir} /> : null}
          {area === "mensagens" ? <Mensagens mensagens={tudo.mensagens} agir={agir} /> : null}
          {area === "respostas" ? <Respostas fatos={tudo.fatos} agir={agir} /> : null}
          {area === "conversas" ? <Conversas conversas={tudo.conversas} agir={agir} /> : null}
        </div>
      </main>
    </div>
  )
}

function Atalhos({ sair }: { sair: () => Promise<void> }) {
  return (
    <>
      <BotaoDeTema rotulo="Trocar entre claro e escuro" />
      <Button asChild variant="ghost" size="icon" className="size-11">
        <a href="/" target="_blank" rel="noopener" aria-label="Ver o site" title="Ver o site"><ExternalLink /></a>
      </Button>
      <Button variant="ghost" size="icon" className="size-11" aria-label="Sair" title="Sair" onClick={() => void sair()}><LogOut /></Button>
    </>
  )
}

function Perguntas({ lacunas, agir }: { lacunas: Lacuna[]; agir: Agir }) {
  const visitantes = lacunas.filter((l) => l.vezes > 0)
  const curriculo = lacunas.filter((l) => l.vezes === 0)
  if (!lacunas.length) return <Vazio>Nada pendente. Quando a IA não souber responder, a pergunta aparece aqui.</Vazio>
  return (
    <div className="grid gap-10">
      {visitantes.length ? (
        <Lista titulo="Feitas por visitantes">{visitantes.map((l) => <Pendencia key={l.id} lacuna={l} agir={agir} />)}</Lista>
      ) : null}
      {curriculo.length ? (
        <Lista titulo="Para completar seu currículo">{curriculo.map((l) => <Pendencia key={l.id} lacuna={l} agir={agir} />)}</Lista>
      ) : null}
    </div>
  )
}

function Pendencia({ lacuna: l, agir }: { lacuna: Lacuna; agir: Agir }) {
  const [texto, setTexto] = useState("")
  const titulo = l.pergunta || l.falta
  return (
    <Linha titulo={titulo} detalhe={l.vezes ? `${data(l.vista)}${l.vezes > 1 ? `, perguntada ${l.vezes} vezes` : ""}` : undefined}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void agir("/fatos", "POST", { titulo: l.falta, texto, lacuna: l.id }, "Resposta salva. A IA já pode usá-la.")
        }}
      >
        {l.falta !== titulo ? <p className="mb-3">O que faltou: <strong>{l.falta}</strong></p> : null}
        <Textarea
          aria-label={`Resposta para: ${l.falta}`}
          placeholder="Ex.: Bruno usou Kubernetes por 1 ano na empresa X."
          rows={3}
          maxLength={2000}
          required
          autoFocus
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button type="submit">Salvar resposta</Button>
          <Confirmar texto="Ignorar" confirma="Ignorar de vez" aoConfirmar={() => agir(`/lacunas/${l.id}`, "DELETE", undefined, "Pergunta ignorada.")} />
        </div>
      </form>
    </Linha>
  )
}

function Mensagens({ mensagens, agir }: { mensagens: Mensagem[]; agir: Agir }) {
  if (!mensagens.length) return <Vazio>Nenhuma. Os contatos novos chegam só por e-mail.</Vazio>
  return (
    <Selecionavel
      itens={mensagens}
      nome={["mensagem", "mensagens"]}
      aoApagar={(ids) => agir("/mensagens/apagar", "POST", { ids }, "Mensagens apagadas.")}
      linha={(m) => (
        <Dobra titulo={m.nome} detalhe={`${data(m.momento)}, ${m.email}`} previa={m.texto}>
          <p className="whitespace-pre-wrap">{m.texto}</p>
          <p className="mt-3 font-semibold">{m.email}</p>
        </Dobra>
      )}
    />
  )
}

function Respostas({ fatos, agir }: { fatos: Fato[]; agir: Agir }) {
  const [nova, setNova] = useState(false)
  const [busca, setBusca] = useState("")
  const arquivo = useRef<HTMLInputElement>(null)
  const achados = fatos.filter((f) => simples(`${f.titulo} ${f.texto}`).includes(simples(busca)))

  function baixar() {
    const copia = JSON.stringify(fatos.map(({ titulo, texto }) => ({ titulo, texto })), null, 2)
    const link = document.createElement("a")
    link.href = URL.createObjectURL(new Blob([copia], { type: "application/json" }))
    link.download = `respostas-do-portfolio-${new Date().toLocaleDateString("sv")}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  async function restaurar(e: ChangeEvent<HTMLInputElement>) {
    const escolhido = e.target.files?.[0]
    if (!escolhido) return
    const corpo: unknown = await escolhido.text().then(JSON.parse).catch(() => null)
    e.target.value = ""
    await agir("/fatos/restaurar", "POST", { fatos: corpo }, "Cópia restaurada. O que já existia foi mantido.")
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Button onClick={() => setNova(true)} disabled={nova}><Plus /> Adicionar</Button>
        {fatos.length ? <Button variant="outline" onClick={baixar}><Download /> Baixar cópia</Button> : null}
        <Button variant="outline" onClick={() => arquivo.current?.click()}><Upload /> Restaurar cópia</Button>
        <input ref={arquivo} type="file" accept="application/json,.json" aria-label="Arquivo da cópia" className="hidden" onChange={(e) => void restaurar(e)} />
      </div>
      {nova ? (
        <div className="mb-6 rounded-2xl border-2 bg-card p-5">
          <FormDeFato
            salvar="Adicionar"
            aoCancelar={() => setNova(false)}
            aoSalvar={async (f) => {
              if (await agir("/fatos", "POST", f, "Informação adicionada. A IA já pode usá-la.")) setNova(false)
            }}
          />
        </div>
      ) : null}
      {fatos.length > 4 ? (
        <div className="relative mb-4">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" aria-label="Buscar nas respostas" placeholder="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-12" />
        </div>
      ) : null}
      {achados.length ? (
        <Lista>{achados.map((f) => <Resposta key={f.id} fato={f} agir={agir} />)}</Lista>
      ) : (
        <Vazio>{fatos.length ? "Nada encontrado com essa busca." : "Você ainda não ensinou nada por aqui."}</Vazio>
      )}
    </>
  )
}

/** Mostra a informação como a IA a conhece. A edição só abre quando pedida. */
function Resposta({ fato: f, agir }: { fato: Fato; agir: Agir }) {
  const [editando, setEditando] = useState(false)
  if (editando)
    return (
      <li className="p-5">
        <FormDeFato
          fato={f}
          salvar="Salvar mudanças"
          aoCancelar={() => setEditando(false)}
          aoSalvar={async (x) => {
            if (await agir(`/fatos/${f.id}`, "PUT", x, "Mudanças salvas.")) setEditando(false)
          }}
        >
          <Confirmar texto="Apagar" confirma="Apagar de vez" aoConfirmar={() => agir(`/fatos/${f.id}`, "DELETE", undefined, "Resposta apagada.")} />
        </FormDeFato>
      </li>
    )
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 py-4 pr-3 pl-5 wrap-anywhere md:grid-cols-[13rem_minmax(0,1fr)_auto] md:gap-x-8">
      <div>
        <h2 className="text-base leading-snug">{f.titulo}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{data(f.criado)}</p>
      </div>
      <p className="whitespace-pre-wrap max-md:order-last max-md:col-span-2 max-md:pr-2">{f.texto}</p>
      <Button variant="ghost" size="icon" className="-mt-2" aria-label={`Editar ${f.titulo}`} title="Editar" onClick={() => setEditando(true)}><Pencil /></Button>
    </li>
  )
}

type FormDeFatoProps = {
  fato?: Fato
  salvar: string
  aoSalvar: (dados: { titulo: string; texto: string }) => Promise<void>
  aoCancelar?: () => void
  children?: ReactNode
}

function FormDeFato({ fato, salvar, aoSalvar, aoCancelar, children }: FormDeFatoProps) {
  const id = fato?.id ?? "novo"
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const d = new FormData(e.currentTarget)
    void aoSalvar({ titulo: String(d.get("titulo")), texto: String(d.get("texto")) })
  }
  return (
    <form onSubmit={enviar} className="grid gap-2">
      <Label htmlFor={`titulo-${id}`} className="text-base font-semibold">Assunto</Label>
      <Input id={`titulo-${id}`} name="titulo" maxLength={300} required defaultValue={fato?.titulo} autoFocus={!fato} />
      <Label htmlFor={`texto-${id}`} className="mt-2 text-base font-semibold">O que a IA pode dizer</Label>
      <Textarea id={`texto-${id}`} name="texto" rows={3} maxLength={2000} required defaultValue={fato?.texto} />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="submit">{salvar}</Button>
        {aoCancelar ? <Button type="button" variant="ghost" onClick={aoCancelar}>Cancelar</Button> : null}
        {children}
      </div>
    </form>
  )
}

function Conversas({ conversas, agir }: { conversas: Conversa[]; agir: Agir }) {
  const [so, setSo] = useState(false)
  const vistas = so ? conversas.filter((c) => SEM_RESPOSTA.includes(c.situacao)) : conversas
  return (
    <>
      <div role="group" aria-label="Filtrar conversas" className="mb-6 flex gap-2">
        <Button className="h-11 px-5" variant={so ? "outline" : "default"} aria-pressed={!so} onClick={() => setSo(false)}>Todas</Button>
        <Button className="h-11 px-5" variant={so ? "default" : "outline"} aria-pressed={so} onClick={() => setSo(true)}>Sem resposta</Button>
      </div>
      {vistas.length ? (
        <Selecionavel
          key={String(so)}
          itens={vistas}
          nome={["conversa", "conversas"]}
          aoApagar={(ids) => agir("/conversas/apagar", "POST", { ids: !so && ids.length === conversas.length ? null : ids }, "Conversas apagadas.")}
          linha={(c) => (
            <Dobra titulo={c.pergunta} detalhe={`${data(c.momento)}, ${(SITUACAO[c.situacao] ?? c.situacao).toLowerCase()}`} falta={SEM_RESPOSTA.includes(c.situacao)}>
              <p className="whitespace-pre-wrap">{c.resposta || "Sem resposta."}</p>
              {c.motivo ? <p className="mt-3 text-sm text-muted-foreground">Motivo: {c.motivo}</p> : null}
            </Dobra>
          )}
        />
      ) : (
        <Vazio>Nenhuma conversa por aqui.</Vazio>
      )}
    </>
  )
}

type SelecionavelProps<T> = {
  itens: T[]
  nome: [um: string, varios: string]
  linha: (item: T) => ReactNode
  aoApagar: (ids: string[]) => Promise<boolean>
}

/** Lista com caixas de seleção, para apagar alguns itens ou todos de uma vez. */
function Selecionavel<T extends { id: string }>({ itens, nome, linha, aoApagar }: SelecionavelProps<T>) {
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set())
  // Um item que saiu da lista não pode continuar contando como marcado.
  const ids = itens.map((x) => x.id).filter((id) => marcados.has(id))
  const todos = ids.length === itens.length

  function alternar(id: string) {
    const novos = new Set(marcados)
    if (!novos.delete(id)) novos.add(id)
    setMarcados(novos)
  }

  return (
    <section className="rounded-2xl border-2 bg-card">
      <div className="sticky top-0 z-1 flex min-h-16 flex-wrap items-center gap-x-4 rounded-t-2xl border-b-2 bg-card py-2 pr-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 pl-5 font-semibold">
          <Caixa marcada={todos} parcial={ids.length > 0 && !todos} aoMudar={() => setMarcados(new Set(todos ? [] : itens.map((x) => x.id)))} />
          Selecionar tudo
        </label>
        {ids.length ? (
          <div className="ml-auto flex flex-wrap items-center max-sm:pl-2">
            <Confirmar
              key={ids.length}
              texto={`Apagar ${ids.length} ${nome[ids.length > 1 ? 1 : 0]}`}
              confirma="Apagar de vez"
              aoConfirmar={() => aoApagar(ids)}
            />
          </div>
        ) : null}
      </div>
      <ul className="divide-y-2">
        {itens.map((x) => (
          <li key={x.id} className={cn("grid grid-cols-[auto_minmax(0,1fr)] wrap-anywhere last:rounded-b-2xl", marcados.has(x.id) && "bg-marca/40")}>
            <label className="flex cursor-pointer items-start py-4 pr-1 pl-5">
              <Caixa rotulo={`Selecionar ${nome[0]}`} marcada={marcados.has(x.id)} aoMudar={() => alternar(x.id)} />
            </label>
            {linha(x)}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Caixa({ marcada, parcial = false, rotulo, aoMudar }: { marcada: boolean; parcial?: boolean; rotulo?: string; aoMudar: () => void }) {
  return (
    <input
      type="checkbox"
      aria-label={rotulo}
      checked={marcada}
      ref={(caixa) => {
        if (caixa) caixa.indeterminate = parcial
      }}
      onChange={aoMudar}
      className="size-6 shrink-0 cursor-pointer accent-acento"
    />
  )
}

function Lista({ titulo, children }: { titulo?: string; children: ReactNode }) {
  return (
    <section>
      {titulo ? <h2 className="mb-3 text-lg">{titulo}</h2> : null}
      <ul className="divide-y-2 overflow-hidden rounded-2xl border-2 bg-card">{children}</ul>
    </section>
  )
}

type LinhaProps = { titulo: string; detalhe?: string; previa?: string; falta?: boolean; children: ReactNode }

function Linha(dados: LinhaProps) {
  return <li className="wrap-anywhere"><Dobra {...dados} /></li>
}

/** Resumo que abre ao clicar e mostra o conteúdo completo. */
function Dobra({ titulo, detalhe, previa, falta, children }: LinhaProps) {
  const [aberta, setAberta] = useState(false)
  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-expanded={aberta}
        onClick={() => setAberta(!aberta)}
        className="flex w-full items-start gap-4 px-5 py-4 text-left -outline-offset-4! hover:text-acento"
      >
        <span className="min-w-0 flex-1">
          <span className={cn("block font-semibold", !aberta && "line-clamp-2")}>{titulo}</span>
          {previa && !aberta ? <span className="mt-0.5 line-clamp-1 text-muted-foreground">{previa}</span> : null}
          {detalhe ? (
            <span className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
              {falta === undefined ? null : <span aria-hidden className={cn("size-2.5 shrink-0 rounded-[3px] border-2 border-acento", !falta && "bg-acento")} />}
              {detalhe}
            </span>
          ) : null}
        </span>
        <ChevronDown aria-hidden className={cn("mt-1 size-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", aberta && "rotate-180")} />
      </button>
      {aberta ? <div className="px-5 pt-3 pb-5">{children}</div> : null}
    </div>
  )
}

/** Pede um segundo clique antes de uma ação que não dá para desfazer. */
function Confirmar({ texto, confirma, aoConfirmar }: { texto: string; confirma: string; aoConfirmar: () => Promise<boolean> }) {
  const [certeza, setCerteza] = useState(false)
  if (!certeza) return <Button type="button" variant="ghost" onClick={() => setCerteza(true)}>{texto}</Button>
  return (
    <>
      <Button type="button" className="bg-erro text-background hover:bg-erro/85" autoFocus onClick={() => void aoConfirmar()}>{confirma}</Button>
      <Button type="button" variant="ghost" onClick={() => setCerteza(false)}>Cancelar</Button>
    </>
  )
}

function Vazio({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border-2 border-dashed px-5 py-10 text-center text-muted-foreground">{children}</p>
}

createRoot(document.getElementById("raiz")!).render(<Painel />)
