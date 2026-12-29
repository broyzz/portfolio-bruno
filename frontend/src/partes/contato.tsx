import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { chamar } from "@/lib/api"
import type { Dados } from "@/tipos"

export function Contato({ textos: t }: { textos: Dados["textos"] }) {
  const [aviso, setAviso] = useState("")
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    setEnviando(true)
    setAviso("")
    try {
      await chamar("/api/contato", "POST", Object.fromEntries(new FormData(form)))
      form.reset()
      setAviso(t.js.enviada)
    } catch (erro) {
      const motivo = (erro as Error).message
      setAviso(t.js[motivo] ?? t.js.nao_enviada)
    }
    setEnviando(false)
  }

  return (
    <form onSubmit={(e) => void enviar(e)} className="grid gap-5 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor="nome" className="text-base font-semibold">{t.nome}</Label>
        <Input id="nome" name="nome" autoComplete="name" maxLength={100} required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="email" className="text-base font-semibold">{t.email}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" maxLength={200} required />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="texto" className="text-base font-semibold">{t.mensagem}</Label>
        <Textarea id="texto" name="texto" rows={5} maxLength={3000} required />
      </div>
      {/* Campo que só robôs preenchem. */}
      <div aria-hidden="true" className="absolute -left-[99rem]">
        <label htmlFor="empresa_site">Site</label>
        <input id="empresa_site" name="empresa_site" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={enviando} className="w-full sm:w-auto">{t.enviar}</Button>
        <p role="status" className="mt-3 font-semibold empty:hidden">{aviso}</p>
      </div>
    </form>
  )
}
