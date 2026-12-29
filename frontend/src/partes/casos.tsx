import { useInView } from "motion/react"
import { useRef } from "react"
import { cn } from "@/lib/utils"

/** Um quadrado por caso testado: cheio se deu certo, vazado se não deu. */
export function Casos({ certos, total, de }: { certos: number; total: number; de: string }) {
  const grade = useRef<HTMLDivElement>(null)
  const visto = useInView(grade, { once: true, amount: 0.4 })
  return (
    <figure>
      <div ref={grade} role="img" aria-label={`${certos} ${de} ${total}`} className="flex max-w-88 flex-wrap gap-1.5">
        {Array.from({ length: total }, (_, n) => (
          <span
            key={n}
            style={{ transitionDelay: `${n * 14}ms` }}
            className={cn(
              "size-7 rounded-md border-2 border-input transition-colors duration-300",
              visto && n < certos && "border-acento bg-acento"
            )}
          />
        ))}
      </div>
      <figcaption aria-hidden="true" className="mt-3 text-4xl font-extrabold tracking-tight tabular-nums">
        {certos} {de} {total}
      </figcaption>
    </figure>
  )
}
