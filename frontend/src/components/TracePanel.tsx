// "Under the hood" drawer: every cryptographic step this tab performed, with the public values.
import { AnimatePresence, motion } from "motion/react"
import { Cpu, X } from "lucide-react"
import { useSession } from "@/lib/session"
import { useI18n } from "@/lib/i18n"
import { Mono, useDialogFocus } from "@/components/ui"
import type { TraceStep } from "@/lib/api"

export function Steps({ steps, animate = false }: { steps: TraceStep[]; animate?: boolean }) {
  return (
    <ol className="relative space-y-3 border-l border-border-strong pl-5">
      {steps.map((s, i) => (
        <motion.li key={i} initial={animate ? { opacity: 0, x: -8 } : false} animate={{ opacity: 1, x: 0 }} transition={{ delay: animate ? i * 0.06 : 0 }} className="relative">
          <span className="absolute -left-[27px] top-1 grid size-3.5 place-items-center rounded-full border border-accent-bright bg-background" aria-hidden>
            <span className="size-1.5 rounded-full bg-accent-bright" />
          </span>
          <p className="font-semibold leading-snug">{s.step}</p>
          <p className="text-sm text-muted-foreground">{s.detail}</p>
          {s.value && s.value !== "hidden" && <Mono value={s.value} className="mt-1.5" label={s.step} />}
          {s.value === "hidden" && <span className="mt-1.5 inline-block rounded-md bg-black/30 px-2 py-0.5 font-mono text-xs text-muted-foreground">secret · stays on this device</span>}
        </motion.li>
      ))}
    </ol>
  )
}

export function TracePanel() {
  const s = useSession()
  const { t } = useI18n()
  const close = () => s.setTraceOpen(false)
  const ref = useDialogFocus(s.traceOpen, close)
  return (
    <AnimatePresence>
      {s.traceOpen && (
        <>
          <motion.div className="fixed inset-0 z-40 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => s.setTraceOpen(false)} />
          <motion.aside ref={ref} role="dialog" aria-modal="true" aria-labelledby="trace-title"
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col border-l border-border-strong bg-surface"
            initial={{ x: "100%" }} animate={{ x: 0, transition: { type: "spring", damping: 30, stiffness: 300 } }} exit={{ x: "100%", transition: { duration: 0.18, ease: "easeIn" } }}>
            <div className="flex items-center gap-3 border-b border-border p-5">
              <Cpu className="size-5 text-accent-bright" aria-hidden />
              <div>
                <h2 id="trace-title" className="text-lg font-semibold">{t("trace.title")}</h2>
                <p className="text-sm text-muted-foreground">{t("trace.subtitle")}</p>
              </div>
              <button type="button" onClick={() => s.setTraceOpen(false)} className="ml-auto grid size-10 place-items-center rounded-xl hover:bg-white/5" aria-label="Close (Escape)" data-autofocus><X className="size-5" aria-hidden /></button>
            </div>
            <div className="flex-1 space-y-8 overflow-y-auto p-5">
              {s.traces.length === 0 && <p className="text-muted-foreground">{t("trace.empty")}</p>}
              {s.traces.map(g => (
                <section key={g.id} className="space-y-3">
                  <div className="flex items-baseline gap-2">
                    <h3 className="font-semibold text-accent-bright">{g.title}</h3>
                    <span className="font-mono text-xs text-muted-foreground">{g.at}</span>
                  </div>
                  <Steps steps={g.steps} />
                </section>
              ))}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
