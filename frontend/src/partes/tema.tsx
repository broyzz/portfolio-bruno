import { AnimatedThemeToggler } from "@/components/ui/animated-theme-toggler"

/** Alterna entre claro e escuro. A escolha fica salva e é lida por public/tema.js. */
export function BotaoDeTema({ rotulo }: { rotulo: string }) {
  return (
    <AnimatedThemeToggler
      aria-label={rotulo}
      title={rotulo}
      className="grid size-11 place-items-center rounded-xl border-2 [&_svg]:size-5"
    />
  )
}
