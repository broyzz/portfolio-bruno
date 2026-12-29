import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react"
import { BorderBeam } from "@/components/ui/border-beam"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { chamar } from "@/lib/api"
import type { Dados, Resposta } from "@/tipos"

type Troca = { id: number; pergunta: string; resposta?: Resposta; erro?: string }

export function Chat({ dados }: { dados: Dados }) {
  const { textos: t, idioma } = dados
  const [trocas, setTrocas] = useState<Troca[]>([])
  const [texto, setTexto] = useState("")
  const conversa = useRef<HTMLDivElement>(null)
  const pensando = trocas.some((x) => !x.resposta && !x.erro)

  // Mantém a última pergunta à vista. A conversa cresce com a página, sem rolagem própria.
  useEffect(() => {
    const ultima = conversa.current?.lastElementChild
    if (!ultima) return
    const { top, bottom } = ultima.getBoundingClientRect()
    if (top < 0 || bottom > innerHeight) ultima.scrollIntoView({ block: bottom - top > innerHeight ? "start" : "nearest" })
  }, [trocas])

  async function perguntar(pergunta: string) {
    if (!pergunta || pensando) return
    const id = Date.now()
    const historico = trocas
      .flatMap((x) =>
        x.resposta
          ? [
              { autor: "visitante", texto: x.pergunta },
              { autor: "assistente", texto: x.resposta.texto },
            ]
          : []
      )
      .slice(-6)
    setTrocas((antes) => [...antes, { id, pergunta }])
    setTexto("")
    let fim: Partial<Troca>
    try {
      fim = { resposta: await chamar<Resposta>("/api/perguntar", "POST", { texto: pergunta, idioma, historico }) }
    } catch (erro) {
      fim = { erro: t.js[(erro as Error).message] ?? t.js.falha }
      setTexto(pergunta)
    }
    setTrocas((antes) => antes.map((x) => (x.id === id ? { ...x, ...fim } : x)))
  }

  function enviar(e: FormEvent) {
    e.preventDefault()
    void perguntar(texto.trim())
  }

  function teclar(e: KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void perguntar(texto.trim())
    }
  }

  return (
    <div className="papel relative rounded-2xl bg-card wrap-anywhere shadow-[0_24px_60px_-20px_#170a36aa]">
      <div
        ref={conversa}
        role="log"
        aria-live="polite"
        aria-busy={pensando}
        className="empty:hidden"
      >
        {trocas.map((x) => (
          <article key={x.id} className="scroll-my-4 border-b-2 p-5 sm:p-6">
            <p className="max-h-36 overflow-auto font-semibold wrap-anywhere whitespace-pre-wrap text-muted-foreground">
              <span className="sr-only">{t.js.voce}: </span>
              {x.pergunta}
            </p>
            {x.resposta ? <Resultado pergunta={x.pergunta} resposta={x.resposta} textos={t.js} /> : null}
            {x.erro ? <p className="mt-3">{x.erro}</p> : null}
            {!x.resposta && !x.erro ? (
              <p className="mt-3">
                <span className="vazada confere text-4xl font-extrabold tracking-tight [--background:var(--card)]">
                  {t.js.conferindo}
                </span>
                <span className="mt-1 block text-muted-foreground">{t.js.pensando}</span>
              </p>
            ) : null}
          </article>
        ))}
      </div>
      <form onSubmit={enviar} className="p-5 sm:p-6">
        <Label htmlFor="pergunta" className="mb-2 text-base font-semibold">
          {t.chat_campo}
        </Label>
        <Textarea
          id="pergunta"
          rows={2}
          maxLength={3000}
          required
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={teclar}
          className="max-h-60"
        />
        <Button type="submit" disabled={pensando} className="mt-3 w-full sm:w-auto">
          {t.perguntar}
        </Button>
        <ul className="mt-5 flex flex-wrap gap-2">
          {t.sugestoes.map((s) => (
            <li key={s}>
              <button
                type="button"
                disabled={pensando}
                onClick={() => void perguntar(s)}
                className="min-h-11 rounded-full border-2 px-4 py-1.5 text-left text-[.95rem] leading-snug transition-colors hover:border-acento hover:bg-marca disabled:opacity-50"
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-muted-foreground">{t.aviso}</p>
      </form>
      {pensando ? <BorderBeam size={140} duration={3} borderWidth={3} colorFrom="#c4b5fd" colorTo="#8b5cf6" /> : null}
    </div>
  )
}

function Resultado({ pergunta, resposta, textos: t }: { pergunta: string; resposta: Resposta; textos: Record<string, string> }) {
  return (
    <>
      <p className="mt-3 text-lg leading-normal wrap-anywhere whitespace-pre-wrap">{resposta.texto}</p>
      {resposta.provas.length ? (
        <section className="mt-5">
          <h3 className="text-base">{t.fonte}</h3>
          <ul className="mt-2 grid gap-3 text-[.95rem] leading-relaxed">
            {resposta.provas.map((p) => (
              <li key={p.titulo}>
                <strong>{p.titulo}</strong>{" "}
                {p.link.startsWith("https://") ? (
                  <a href={p.link} target="_blank" rel="noopener" aria-label={`${t.abrir}: ${p.titulo}, ${p.fonte}`} className="underline underline-offset-4">
                    {p.fonte}
                  </a>
                ) : (
                  <span className="text-muted-foreground">{p.fonte}</span>
                )}
                <q className="block wrap-anywhere">
                  <span className="marca-texto">{p.trechos.join("” “")}</span>
                </q>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {resposta.faltou.length ? (
        <section className="mt-5 rounded-xl bg-falta px-4 py-3 text-[.95rem]">
          <h3 className="text-base">{t.anotado}</h3>
          <ul className="mt-1 wrap-anywhere">
            {resposta.faltou.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          <PedirContato pergunta={pergunta} faltou={resposta.faltou} textos={t} />
        </section>
      ) : null}
    </>
  )
}

const CAMPOS = [
  { nome: "nome", tipo: "text", completar: "name", maximo: 100 },
  { nome: "email", tipo: "email", completar: "email", maximo: 200 },
  { nome: "telefone", tipo: "tel", completar: "tel", maximo: 40 },
  { nome: "linkedin", tipo: "url", completar: "url", maximo: 200 },
] as const

/** Quando a IA não sabe, a pessoa pode deixar um contato. Nenhum campo é obrigatório. */
function PedirContato({ pergunta, faltou, textos: t }: { pergunta: string; faltou: string[]; textos: Record<string, string> }) {
  const id = useId()
  const [situacao, setSituacao] = useState<"livre" | "enviando" | "sem_contato" | "enviado">("livre")
  const [contatos, setContatos] = useState("")
  const [erro, setErro] = useState("")
  const retorno = useRef<HTMLParagraphElement>(null)

  // O retorno pode nascer abaixo da área visível da conversa.
  useEffect(() => {
    if (erro || situacao === "enviado" || situacao === "sem_contato") retorno.current?.scrollIntoView({ block: "nearest" })
  }, [erro, situacao])

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const dados = Object.fromEntries(CAMPOS.map((c) => [c.nome, String(form.get(c.nome)).trim()]))
    const deixados = [dados.email, dados.telefone, dados.linkedin].filter(Boolean)
    setErro("")
    // A pergunta já foi registrada quando a IA respondeu. Sem contato, não há mais nada a enviar.
    if (!deixados.length) return setSituacao("sem_contato")
    setSituacao("enviando")
    try {
      await chamar("/api/duvida", "POST", { pergunta, faltou, ...dados })
      setContatos(deixados.join(", "))
      setSituacao("enviado")
    } catch (x) {
      const motivo = (x as Error).message
      setErro(motivo in t ? motivo : "nao_enviada")
      setSituacao("livre")
    }
  }

  if (situacao === "enviado")
    return (
      <p ref={retorno} role="status" className="mt-3 scroll-m-10 border-t-2 border-foreground/15 pt-3 font-semibold">
        {t.contato_enviado} {contatos}
      </p>
    )
  return (
    <form noValidate onSubmit={(e) => void enviar(e)} className="mt-3 border-t-2 border-foreground/15 pt-3 pb-1">
      <p className="text-base font-semibold">{t.contato_titulo}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {CAMPOS.map((c) => (
          <div key={c.nome} className="grid min-w-0 gap-1.5">
            <Label htmlFor={`${id}-${c.nome}`} className="text-[.95rem] font-semibold">
              {t[`campo_${c.nome}`]}
            </Label>
            <Input
              id={`${id}-${c.nome}`}
              name={c.nome}
              type={c.tipo}
              autoComplete={c.completar}
              maxLength={c.maximo}
              aria-invalid={erro === `${c.nome}_invalido`}
              aria-describedby={`${id}-nota`}
              className="min-w-0 bg-card"
            />
          </div>
        ))}
      </div>
      {erro || situacao === "sem_contato" ? (
        <p ref={retorno} role={erro ? "alert" : "status"} className="mt-4 scroll-m-10 font-semibold">
          {t[erro || "sem_contato"]}
        </p>
      ) : null}
      <Button type="submit" disabled={situacao === "enviando"} className="mt-4 w-full sm:w-auto">
        {t.contato_enviar}
      </Button>
      <p id={`${id}-nota`} className="mt-3 text-sm">
        {t.contato_nota}
      </p>
    </form>
  )
}
