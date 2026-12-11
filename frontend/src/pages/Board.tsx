import * as React from "react"
import { Link } from "react-router-dom"
import { motion } from "motion/react"
import { ArrowUpRight, Banknote, CircleCheck, CircleX, FileCheck2, GraduationCap, Hand, HelpCircle, Lock, MapPin, RefreshCw, Siren, ThumbsUp, Users, Vault } from "lucide-react"
import { Badge, Button, Card, Mono, Notice, Skeleton } from "@/components/ui"
import { get, explain, type Board as B, type Item } from "@/lib/api"
import { endorse } from "@/lib/actions"
import { py } from "@/lib/py"
import { useSession } from "@/lib/session"
import { useI18n } from "@/lib/i18n"
import { cn, short } from "@/lib/utils"

export const CAT_ICON: Record<string, any> = { harassment: Hand, ragging: Users, bribe: Banknote, unfair_marks: GraduationCap, safety: Siren, other: HelpCircle }
const FILTERS = ["all", "pending", "actionable", "under_investigation", "closed_upheld", "closed_not_upheld"]

export function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n()
  return <Badge tone={status}>{t(`status.${status}`)}</Badge>
}

export function Progress({ n, k }: { n: number; k: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="sr-only">{n} of {k} endorsements needed</span>
      <div className="flex gap-1" aria-hidden>
        {Array.from({ length: k }).map((_, i) => <span key={i} className={cn("h-2 w-6 rounded-full", i < n ? "bg-st-actionable" : "bg-white/10")} />)}
      </div>
      <span className="tabular text-sm text-muted-foreground" aria-hidden>{n}{n > k ? "" : ` / ${k}`}</span>
    </div>
  )
}

export function ComplaintCard({ it, k, mine, onEndorse, busy, as: H = "h2" }: { it: Item; k: number; mine: boolean; onEndorse?: () => void; busy?: boolean; as?: "h2" | "h3" }) {
  const { t } = useI18n()
  const r = it.record
  const I = CAT_ICON[r.category] ?? HelpCircle
  return (
    <Card className={cn("space-y-4 transition-colors duration-200 hover:border-white/15", mine && "border-accent/40")}>
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/5" aria-hidden><I className="size-5 text-accent-bright" /></span>
        <div className="min-w-0 flex-1">
          <H className="font-sans text-base font-semibold tracking-normal">{t(`cat.${r.category}`)} · <span className="font-mono text-[15px] text-accent-bright">{r.target_id}</span></H>
          <p className="text-sm text-muted-foreground">{t("board.filed", { day: it.filed_day })} · {t(`role.${r.role}`)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mine && <Badge tone="accent">{t("board.yours")}</Badge>}
          <StatusBadge status={it.status} />
        </div>
      </div>
      {r.text ? <p className="whitespace-pre-wrap text-[16px] leading-relaxed">{r.text}</p> : <p className="italic text-muted-foreground">{t("board.no_text")}</p>}
      <div className="flex flex-wrap gap-2 text-sm">
        {r.when && <Badge>{t(`when.${r.when}`) === `when.${r.when}` ? r.when : t(`when.${r.when}`)}</Badge>}
        {r.where && <Badge><MapPin className="size-3" />{t(`place.${r.where}`)}</Badge>}
        {r.witnesses && <Badge>{t("board.witnesses")}: {t(`wit.${r.witnesses}`)}</Badge>}
        {r.committee_only && <Badge tone="escrowed"><Lock className="size-3" />{t("board.has_co")}</Badge>}
        {r.evidence_hash && <Badge tone="ok"><FileCheck2 className="size-3" />{t("board.has_ev")}</Badge>}
        {it.followups > 0 && <Badge tone="accent">{t("board.followups", { n: it.followups })}</Badge>}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Progress n={it.endorsements} k={k} />
        {it.endorsements === 0 && <span className="text-xs text-muted-foreground">{t("board.unendorsed")}</span>}
        <div className="ml-auto flex gap-2">
          {onEndorse && !mine && !it.status.startsWith("closed") &&
            <Button size="sm" variant="outline" onClick={onEndorse} loading={busy}><ThumbsUp className="size-4" /> {t("board.agree")}</Button>}
          <Link to={`/complaint/${it.id}`} className="inline-flex min-h-9 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-muted-foreground hover:bg-white/5 hover:text-foreground">
            {t("board.open")} <ArrowUpRight className="size-4" />
          </Link>
        </div>
      </div>
    </Card>
  )
}

export default function BoardPage({ mine: onlyMine = false }: { mine?: boolean }) {
  const s = useSession()
  const { t } = useI18n()
  const [b, setB] = React.useState<B | null>(null)
  const [filter, setFilter] = React.useState(onlyMine ? "mine" : "all")
  const [mine, setMine] = React.useState<string[]>([])
  const [msg, setMsg] = React.useState<{ tone: "ok" | "danger"; text: string } | null>(null)
  const [busy, setBusy] = React.useState<string | null>(null)
  const k = s.config?.endorsement_k ?? 3

  const load = React.useCallback(async () => {
    const data = await get<B>("/api/board")
    setB(data)
    if (s.publicKey) py<string[]>("findMine", { items: data.items }).then(setMine).catch(() => {})
    else setMine([])
  }, [s.publicKey])
  React.useEffect(() => { load().catch(e => setMsg({ tone: "danger", text: explain(e) })) }, [load])

  async function agree(cid: string) {
    if (!s.publicKey) { setMsg({ tone: "danger", text: t("board.need_key") }); return }
    setBusy(cid); setMsg(null)
    try {
      const r = await endorse(cid, s.addTrace)
      setMsg({ tone: "ok", text: t("board.endorsed", { n: r.endorsements }) })
      await load()
    } catch (e) { setMsg({ tone: "danger", text: explain(e) }) } finally { setBusy(null) }
  }

  const items = (b?.items ?? []).filter(i => filter === "all" ? true : filter === "mine" ? mine.includes(i.id) : i.status === filter)

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent-bright">{t("board.eyebrow")}</p>
          <h1 className="text-3xl font-semibold sm:text-4xl">{t("board.title")}</h1>
          <p className="max-w-2xl text-muted-foreground">{t("board.lead")}</p>
        </div>
        <Button variant="secondary" onClick={() => load()}><RefreshCw className="size-4" /> {t("common.refresh")}</Button>
      </div>

      {b && (
        <div className="grid gap-4 md:grid-cols-3">
          <Card className={cn("space-y-2", !b.chain_ok && "border-red-500/60")}>
            <div className="flex items-center gap-2 font-semibold">
              {b.chain_ok ? <CircleCheck className="size-5 text-emerald-300" /> : <CircleX className="size-5 text-red-400" />}
              {b.chain_ok ? t("board.chain_ok") : t("board.chain_bad", { i: b.chain_bad_index ?? "?" })}
            </div>
            <p className="text-sm text-muted-foreground">{t("board.head", { n: b.chain_length })}</p>
            <Mono value={b.head_hash} label="head hash" />
          </Card>
          <Card className="space-y-2">
            <p className="font-semibold">{t("board.ring", { n: b.ring_sizes.college })}</p>
            <p className="text-sm text-muted-foreground">{t("board.ring_hash")}</p>
            <Mono value={b.ring_hashes.college} label="ring hash" />
          </Card>
          <Card className="space-y-2">
            <p className="flex items-center gap-2 font-semibold"><Vault className="size-5 text-st-escrowed" /> {t("board.sealed", { n: b.sealed })}</p>
            <p className="text-sm text-muted-foreground">{t("board.sealed_d")}</p>
            <p className="text-sm text-muted-foreground">{t("board.today", { d: b.today })}</p>
          </Card>
        </div>
      )}

      <div role="group" aria-label={t("board.filter")} className="flex flex-wrap gap-2">
        {[...FILTERS, ...(s.publicKey ? ["mine"] : [])].map(f => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
            className={cn("min-h-10 rounded-xl border px-3.5 text-sm font-semibold transition-colors",
              filter === f ? "border-accent-bright bg-accent/15 text-accent-bright" : "border-border-strong text-muted-foreground hover:text-foreground")}>
            {f === "all" ? t("board.all") : f === "mine" ? t("board.mine") : t(`status.${f}`)}
            <span className="ml-1.5 font-mono text-xs opacity-80">{(b?.items ?? []).filter(i => f === "all" ? true : f === "mine" ? mine.includes(i.id) : i.status === f).length}</span>
          </button>
        ))}
      </div>

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <p className="sr-only" aria-live="polite">{b ? t("board.showing", { n: items.length }) : ""}</p>

      {!b && <div className="grid gap-4 lg:grid-cols-2" aria-busy="true">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-60" />)}</div>}
      <div className="grid gap-4 lg:grid-cols-2">
        {items.map((it, i) => (
          <motion.div key={it.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }}>
            <ComplaintCard it={it} k={k} mine={mine.includes(it.id)} onEndorse={() => agree(it.id)} busy={busy === it.id} />
          </motion.div>
        ))}
      </div>
      {b && items.length === 0 && <Card className="text-center text-muted-foreground">{t("board.empty")} <Link to="/submit" className="font-semibold text-accent-bright">{t("home.cta_file")}</Link></Card>}
      {b && <p className="text-center font-mono text-xs text-muted-foreground">{t("board.ids_note")} {short(b.head_hash, 6)}</p>}
    </div>
  )
}
