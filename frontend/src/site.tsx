import { useEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { useReducedMotion } from "motion/react"
import { FlickeringGrid } from "@/components/ui/flickering-grid"
import { Button } from "@/components/ui/button"
import { Casos } from "@/partes/casos"
import { Chat } from "@/partes/chat"
import { Contato } from "@/partes/contato"
import { BotaoDeTema } from "@/partes/tema"
import type { Dados, Projeto } from "@/tipos"
import "./estilo.css"

const MARGEM = "px-5 sm:px-8 lg:px-[clamp(2.5rem,5vw,5.5rem)]"
const TITULO = "text-[clamp(2.2rem,4.6vw,4rem)] leading-none tracking-[-.04em]"
const LINK = "underline decoration-2 underline-offset-[.3em] hover:decoration-4"

function Site({ dados }: { dados: Dados }) {
  const { textos: t, pessoa } = dados
  return (
    <>
      <a href="#conteudo" className="absolute -left-[99rem] z-30 rounded-xl bg-primary px-5 py-3 text-primary-foreground focus:top-4 focus:left-4">
        {t.pular}
      </a>
      <main id="conteudo">
        <Abertura dados={dados} />
        <Experiencia dados={dados} />
        <Projetos dados={dados} />
        <Tecnologias dados={dados} />
        <section id="contato" className={`violeta relative overflow-hidden bg-background py-20 lg:py-28 ${MARGEM}`}>
          <div className="relative grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-20">
            <div>
              <h2 className={TITULO}>{t.contato}</h2>
              <p className="mt-5 max-w-md text-lg">{t.contato_intro}</p>
              <a href={`mailto:${pessoa.email}`} className={`mt-5 inline-block font-semibold wrap-anywhere ${LINK}`}>
                {pessoa.email}
              </a>
            </div>
            <Contato textos={t} />
          </div>
        </section>
      </main>
      <VoltarAoChat texto={t.voltar_chat} />
    </>
  )
}

function Abertura({ dados }: { dados: Dados }) {
  const { textos: t, pessoa, idioma } = dados
  const parado = useReducedMotion()
  const secoes = [
    ["#experiencia", t.experiencia],
    ["#projetos", t.projetos],
    ["#tecnologias", t.habilidades],
    ["#contato", t.contato],
  ]
  return (
    <div className="relative grid lg:min-h-svh lg:grid-cols-2">
      <header className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-5 lg:absolute lg:inset-x-0 lg:top-0 lg:z-10 ${MARGEM}`}>
        <nav aria-label={t.menu} className="-mx-2 flex flex-wrap">
          {secoes.map(([alvo, nome]) => (
            <a key={alvo} href={alvo} className="px-2 py-2.5 text-[.95rem] font-semibold hover:underline hover:underline-offset-4 sm:px-3">
              {nome}
            </a>
          ))}
        </nav>
        <div className="order-first flex w-full items-center justify-between gap-2 sm:order-none sm:w-auto lg:text-white lg:[--acento:#fff] lg:[--border:#9b7cfa]">
          <a href={t.outra_url} lang={idioma === "pt" ? "en" : "pt-BR"} hrefLang={idioma === "pt" ? "en" : "pt-BR"} className="px-3 py-2.5 text-[.95rem] font-semibold hover:underline hover:underline-offset-4 max-sm:px-0">
            {t.outra_lingua}
          </a>
          <BotaoDeTema rotulo={t.tema} />
        </div>
      </header>

      <section className={`flex flex-col justify-center pt-6 pb-14 lg:py-28 ${MARGEM}`}>
        <h1 className="text-[clamp(3.4rem,8.2vw,8.5rem)] leading-[.9] font-extrabold tracking-[-.05em]">
          {pessoa.nome.split(" ").map((parte, n) => (
            <span key={parte} className="preenche block" style={{ animationDelay: `${0.35 + n * 0.28}s` }}>
              {parte}{" "}
            </span>
          ))}
        </h1>
        <p className="mt-8 text-2xl leading-tight font-bold">{pessoa.cargo}</p>
        <p className="mt-4 max-w-xl text-lg text-muted-foreground">{pessoa.resumo}</p>
        <p className="mt-3 max-w-xl text-lg text-muted-foreground">{pessoa.disponibilidade}</p>
        <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 font-semibold">
          {pessoa.cv ? (
            <Button asChild>
              <a href={pessoa.cv} download>{t.baixar_cv}</a>
            </Button>
          ) : null}
          <a href={pessoa.linkedin} className={LINK}>LinkedIn</a>
          <a href={pessoa.github} className={LINK}>GitHub</a>
        </div>
      </section>

      <section id="chat" className={`violeta relative flex flex-col justify-center bg-background py-14 lg:pt-28 lg:pb-16 ${MARGEM}`}>
        <div aria-hidden="true" className="absolute inset-0 overflow-hidden mask-[linear-gradient(to_top,#000,transparent_55%)]">
          <FlickeringGrid color="#c4b5fd" squareSize={18} gridGap={8} maxOpacity={0.22} flickerChance={parado ? 0 : 0.12} />
        </div>
        <div className="relative">
          <h2 className="text-[clamp(1.9rem,3.2vw,2.9rem)] leading-[1.05] tracking-[-.035em]">{t.chat_titulo}</h2>
          <p className="mt-4 mb-7 max-w-xl text-lg">{t.chat_intro}</p>
          <Chat dados={dados} />
        </div>
      </section>
    </div>
  )
}

function Experiencia({ dados }: { dados: Dados }) {
  const { textos: t } = dados
  return (
    <section id="experiencia" className={`grid gap-10 py-20 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16 lg:py-32 ${MARGEM}`}>
      <h2 className={`${TITULO} self-start lg:sticky lg:top-12`}>{t.experiencia}</h2>
      <div>
        <ol className="grid gap-12">
          {dados.experiencias.map((e) => (
            <li key={e.empresa} className="grid gap-x-10 gap-y-2 md:grid-cols-[14rem_minmax(0,1fr)]">
              <p className="font-semibold text-muted-foreground md:pt-1">{e.periodo}</p>
              <div>
                <h3 className="text-2xl leading-tight tracking-tight">{e.empresa}</h3>
                <p className="mt-1 font-semibold">{e.cargo}</p>
                <ul className="mt-3 grid max-w-2xl list-disc gap-1.5 pl-5 text-muted-foreground marker:text-acento">
                  {e.pontos.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
          <li className="grid gap-x-10 gap-y-2 md:grid-cols-[14rem_minmax(0,1fr)]">
            <h3 className="text-base text-muted-foreground md:pt-0.5">{t.formacao}</h3>
            <p className="max-w-2xl font-semibold">{dados.formacao}</p>
          </li>
        </ol>
      </div>
    </section>
  )
}

function Projetos({ dados }: { dados: Dados }) {
  const { textos: t, pessoa } = dados
  return (
    <section id="projetos" className={`py-20 lg:py-28 ${MARGEM}`}>
      <h2 className={TITULO}>{t.projetos}</h2>
      <p className="mt-5 max-w-2xl text-lg text-muted-foreground">{t.projetos_intro}</p>
      <div className="mt-14 grid gap-16 lg:gap-20">
        {dados.projetos.map((p) => (
          <CartaoDoProjeto key={p.repo} projeto={p} textos={t} github={pessoa.github} />
        ))}
      </div>
      <h3 className="mt-24 text-2xl tracking-tight">{t.mais_projetos}</h3>
      <ul className="mt-6 gap-x-16 md:columns-2">
        {dados.outros.map((p) => (
          <li key={p.repo} className="break-inside-avoid pb-5">
            <a href={`${pessoa.github}/${p.repo}`} className={`font-semibold ${LINK}`}>{p.repo}</a>
            <p className="mt-1 text-muted-foreground">{p.texto}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

function CartaoDoProjeto({ projeto: p, textos: t, github }: { projeto: Projeto; textos: Dados["textos"]; github: string }) {
  return (
    <article className="grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
      <div className={p.casos ? "" : "hidden lg:block"}>
        {p.casos ? <Casos {...p.casos} de={t.de} /> : <p className="vazada text-4xl leading-tight font-extrabold tracking-tight">{t.sem_medida}</p>}
      </div>
      <div>
        <h3 className="text-3xl leading-tight tracking-tight">
          <a href={`${github}/${p.repo}`} aria-label={`${t.codigo} ${p.nome}`} className={LINK}>{p.nome}</a>
        </h3>
        <p className="mt-3 max-w-2xl text-lg">{p.texto}</p>
        <dl className="mt-6 grid max-w-3xl gap-6 sm:grid-cols-2">
          <Nota cheia titulo={t.medido} texto={p.medido} />
          <Nota titulo={t.limite} texto={p.limite} />
        </dl>
        <p className="mt-5 text-[.95rem] text-muted-foreground">{p.tecnologias}</p>
      </div>
    </article>
  )
}

function Nota({ titulo, texto, cheia }: { titulo: string; texto: string; cheia?: boolean }) {
  return (
    <div>
      <dt className="flex items-center gap-2.5 font-bold">
        <span aria-hidden="true" className={`size-4 rounded-[.3rem] border-2 ${cheia ? "border-acento bg-acento" : "border-input"}`} />
        {titulo}
      </dt>
      <dd className="mt-1.5 text-muted-foreground">{texto}</dd>
    </div>
  )
}

function Tecnologias({ dados }: { dados: Dados }) {
  const { textos: t } = dados
  return (
    <section id="tecnologias" className={`bg-card py-20 lg:py-28 ${MARGEM}`}>
      <h2 className={TITULO}>{t.habilidades}</h2>
      <p className="mt-5 max-w-2xl text-lg text-muted-foreground">{t.habilidades_intro}</p>
      <dl className="mt-12 grid gap-x-16 gap-y-10 md:grid-cols-2 xl:grid-cols-3">
        {dados.habilidades.map((h) => (
          <div key={h.nome}>
            <dt className="text-xl font-bold tracking-tight">{h.nome}</dt>
            <dd className="mt-2 text-muted-foreground">{h.itens}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** Atalho que só aparece quando o chat saiu da tela. */
function VoltarAoChat({ texto }: { texto: string }) {
  const [visivel, setVisivel] = useState(false)
  const observador = useRef<IntersectionObserver>(null)
  useEffect(() => {
    const chat = document.getElementById("chat")
    if (!chat) return
    observador.current = new IntersectionObserver(([x]) => setVisivel(!x.isIntersecting && x.boundingClientRect.top < 0))
    observador.current.observe(chat)
    return () => observador.current?.disconnect()
  }, [])
  if (!visivel) return null
  return (
    <Button
      onClick={() => {
        document.getElementById("chat")?.scrollIntoView()
        document.getElementById("pergunta")?.focus({ preventScroll: true })
      }}
      className="fixed right-4 bottom-4 z-20 border-2 border-white/70 shadow-lg"
    >
      {texto}
    </Button>
  )
}

const dados = JSON.parse(document.getElementById("dados")!.textContent!) as Dados
createRoot(document.getElementById("raiz")!).render(<Site dados={dados} />)
