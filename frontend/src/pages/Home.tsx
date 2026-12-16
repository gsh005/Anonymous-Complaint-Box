import * as React from "react"
import { Link } from "react-router-dom"
import { ArrowRight, BadgeCheck, CircleCheck, CircleX, RefreshCw, EyeOff, FileLock2, Fingerprint, Languages, Scale, Users } from "lucide-react"
import { DotPattern } from "@/components/magicui/dot-pattern"
import { BorderBeam } from "@/components/magicui/border-beam"
import { NumberTicker } from "@/components/magicui/number-ticker"
import { BlurFade } from "@/components/magicui/blur-fade"
import { useReducedMotion } from "motion/react"
import { buttonVariants, Card } from "@/components/ui"
import { get, type Board } from "@/lib/api"
import { useI18n } from "@/lib/i18n"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

export default function Home() {
  const { t } = useI18n()
  const s = useSession()
  const [b, setB] = React.useState<Board | null>(null)
  const reduce = useReducedMotion()
  const [at, setAt] = React.useState<Date | null>(null)
  const [now, setNow] = React.useState(Date.now())
  const load = React.useCallback(() => get<Board>("/api/board").then(x => { setB(x); setAt(new Date()) }).catch(() => {}), [])
  React.useEffect(() => { load(); const i = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(i) }, [load])
  const stale = at ? now - at.getTime() > 60000 : false

  const features = [
    { icon: BadgeCheck, title: t("home.f1.t"), body: t("home.f1.b") },
    { icon: EyeOff, title: t("home.f2.t"), body: t("home.f2.b") },
    { icon: Fingerprint, title: t("home.f3.t"), body: t("home.f3.b") },
    { icon: FileLock2, title: t("home.f4.t"), body: t("home.f4.b") },
    { icon: Scale, title: t("home.f5.t"), body: t("home.f5.b") },
    { icon: Languages, title: t("home.f6.t"), body: t("home.f6.b") },
  ]
  const steps = [t("home.s1"), t("home.s2"), t("home.s3"), t("home.s4")]

  return (
    <div className="space-y-20">
      <section className="relative -mx-4 overflow-hidden rounded-3xl px-4 py-14 sm:py-20">
        <DotPattern className="text-white/[0.07] [mask-image:radial-gradient(520px_circle_at_center,white,transparent)]" />
        <div className="relative mx-auto max-w-3xl text-center">
          <BlurFade delay={0.05} inView>
            <p className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 font-mono text-xs uppercase tracking-[0.18em] text-accent-bright">
              <span className="size-1.5 rounded-full bg-accent-bright" aria-hidden /> {t("home.eyebrow")}
            </p>
          </BlurFade>
          <BlurFade delay={0.12} inView>
            <h1 className="text-4xl font-semibold leading-[1.08] sm:text-6xl">{t("home.title")}</h1>
          </BlurFade>
          <BlurFade delay={0.2} inView>
            <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">{t("home.lead")}</p>
          </BlurFade>
          <BlurFade delay={0.28} inView>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              {s.publicKey
                ? <Link to="/submit" className={buttonVariants({ size: "lg" })}>{t("home.cta_file")} <ArrowRight className="size-4" /></Link>
                : <Link to="/register" className={buttonVariants({ size: "lg" })}>{t("home.cta_join")} <ArrowRight className="size-4" /></Link>}
              <Link to={s.publicKey ? "/board" : "/unlock"} className={buttonVariants({ size: "lg", variant: "secondary" })}>{s.publicKey ? t("home.cta_board") : t("home.cta_have_key")}</Link>
            </div>
          </BlurFade>
        </div>

        {b && (
          <BlurFade delay={0.32} inView>
            <div className="mx-auto mt-10 flex max-w-3xl flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl border border-border bg-muted/60 px-4 py-2.5 text-sm" role="status">
              {b.chain_ok
                ? <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300"><CircleCheck className="size-4" aria-hidden />{t("board.chain_ok")}</span>
                : <span className="inline-flex items-center gap-1.5 font-semibold text-red-300"><CircleX className="size-4" aria-hidden />{t("board.chain_bad", { i: b.chain_bad_index ?? "?" })}</span>}
              <span className="text-muted-foreground">{t("home.live_head")} <span className="font-mono text-accent-bright">{b.head_hash.slice(0, 12)}…</span></span>
              <span className={stale ? "text-amber-300" : "text-muted-foreground"}>{at && (stale ? t("home.live_stale", { t: at.toLocaleTimeString() }) : t("home.live_at", { t: at.toLocaleTimeString() }))}</span>
              <button type="button" onClick={load} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 font-semibold text-muted-foreground hover:bg-white/5 hover:text-foreground"><RefreshCw className="size-3.5" aria-hidden />{t("common.refresh")}</button>
            </div>
          </BlurFade>
        )}
        <BlurFade delay={0.36} inView>
          <div className="relative mx-auto mt-6 grid max-w-3xl grid-cols-3 overflow-hidden rounded-2xl border border-border bg-card/70 backdrop-blur">
            {!reduce && <BorderBeam size={120} duration={4} colorFrom="#22d3ee" colorTo="#0891b2" transition={{ repeat: 0 }} />}
            {[
              { n: b?.ring_sizes?.college ?? 0, l: t("home.stat_ring") },
              { n: b?.items.length ?? 0, l: t("home.stat_public") },
              { n: b?.chain_length ?? 0, l: t("home.stat_chain") },
            ].map((x, i) => (
              <div key={i} className={cn("p-5 text-center sm:p-6", i && "border-l border-border")}>
                <p className="tabular font-display text-3xl font-semibold text-foreground sm:text-4xl">
                  {x.n > 0 ? <NumberTicker value={x.n} className="text-foreground" /> : "0"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{x.l}</p>
              </div>
            ))}
          </div>
        </BlurFade>
      </section>

      <section className="space-y-8">
        <div className="max-w-2xl space-y-3">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent-bright">{t("home.why_eyebrow")}</p>
          <h2 className="text-3xl font-semibold">{t("home.why_title")}</h2>
          <p className="text-muted-foreground">{t("home.why_body")}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f, i) => (
            <BlurFade key={i} delay={0.04 * i} inView>
              <Card className="h-full transition-colors duration-200 hover:border-accent/40">
                <f.icon className="mb-4 size-6 text-accent-bright" aria-hidden />
                <h3 className="text-lg font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-[15px] text-muted-foreground">{f.body}</p>
              </Card>
            </BlurFade>
          ))}
        </div>
      </section>

      <section className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-center">
        <div className="space-y-4">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent-bright">{t("home.steps_eyebrow")}</p>
          <h2 className="text-3xl font-semibold">{t("home.steps_title")}</h2>
          <p className="text-muted-foreground">{t("home.steps_body")}</p>
          <Link to="/how" className={buttonVariants({ variant: "outline" })}>{t("home.see_how")} <ArrowRight className="size-4" /></Link>
        </div>
        <ol className="space-y-3">
          {steps.map((x, i) => (
            <li key={i} className="flex gap-4 rounded-2xl border border-border bg-card/60 p-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent/15 font-display font-semibold text-accent-bright">{i + 1}</span>
              <span className="pt-1.5">{x}</span>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <Card className="flex flex-col items-start gap-5 overflow-hidden sm:flex-row sm:items-center">
          <Users className="size-10 shrink-0 text-accent-bright" aria-hidden />
          <div className="flex-1">
            <h2 className="text-xl font-semibold">{t("home.help_title")}</h2>
            <p className="text-muted-foreground">{t("home.help_body")}</p>
          </div>
          <Link to="/help" className={buttonVariants({ variant: "secondary" })}>{t("nav.help")}</Link>
        </Card>
      </section>
    </div>
  )
}
