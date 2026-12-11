// Guided complaint form (spec 8.2): one question per screen, every question skippable,
// en/kn/hi, committee-only toggles (encrypted before signing), local evidence hashing,
// escrow option, read-back with an on-device voice, ring check before signing.
import * as React from "react"
import { Link } from "react-router-dom"
import { AnimatePresence, motion } from "motion/react"
import {
  AlertTriangle, ArrowLeft, ArrowRight, Banknote, CheckCircle2, EyeOff, FileCheck2, GraduationCap, Hand, HelpCircle,
  Lock, PenLine, ShieldAlert, Siren, SkipForward, Upload, Users,
} from "lucide-react"
import { Button, buttonVariants, Card, ConfirmDialog, Input, Mono, Notice, Switch, Textarea } from "@/components/ui"
import { Steps } from "@/components/TracePanel"
import { SpeechInput, ReadBack } from "@/components/Speech"
import { LangSwitch } from "@/App"
import { explain, get, post, type Board, type Config, type TraceStep } from "@/lib/api"
import { py } from "@/lib/py"
import { useSession } from "@/lib/session"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

type Draft = {
  category: string | null; role: string | null; target: string | null; customId: string
  when: string | null; where: string | null; witnesses: string | null; text: string
  co: { when: boolean; where: boolean; witnesses: boolean; text: boolean }
  evidenceHash: string | null; evidenceName: string | null; escrow: boolean
}
const empty = (): Draft => ({ category: null, role: null, target: null, customId: "", when: null, where: null, witnesses: null, text: "",
  co: { when: false, where: false, witnesses: false, text: false }, evidenceHash: null, evidenceName: null, escrow: false })
let saved: { d: Draft; step: number } = { d: empty(), step: 0 }      // memory only, survives route changes

const CAT_ICONS: Record<string, any> = { harassment: Hand, ragging: Users, bribe: Banknote, unfair_marks: GraduationCap, safety: Siren, other: HelpCircle }
const today = () => new Date().toISOString().slice(0, 10)

function Group({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <div role="group" aria-label={label} className={className}>{children}</div>
}

function Choice({ selected, onClick, children, className }: { selected: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected}
      className={cn("flex min-h-14 items-center gap-3 rounded-xl border px-4 py-3 text-left font-semibold transition-colors duration-150 active:scale-[0.99]",
        selected ? "border-accent-bright bg-accent/15 text-accent-bright" : "border-border-strong bg-muted/60 hover:border-white/30", className)}>
      {children}
    </button>
  )
}

export default function Submit() {
  const s = useSession()
  const { t, lang } = useI18n()
  const [d, setD] = React.useState<Draft>(saved.d)
  const [step, setStep] = React.useState(saved.step)
  const [targets, setTargets] = React.useState<{ id: string; label: string }[]>([])
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState<string | null>(null)
  const [trace, setTrace] = React.useState<TraceStep[]>([])
  const [phase, setPhase] = React.useState<string | null>(null)
  const [result, setResult] = React.useState<{ complaint_id: string; status: string; chain_seq: number } | null>(null)
  const cfg = s.config

  React.useEffect(() => { saved = { d, step } }, [d, step])
  const dirty = JSON.stringify(d) !== JSON.stringify(empty())
  // Reloading or closing loses the draft (memory only) and locks the key: ask first (unsaved-changes-guard)
  React.useEffect(() => {
    if (!dirty || result) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = "" }
    window.addEventListener("beforeunload", h)
    return () => window.removeEventListener("beforeunload", h)
  }, [dirty, result])
  const [confirmReset, setConfirmReset] = React.useState(false)
  const headingRef = React.useRef<HTMLDivElement>(null)
  // Move focus to the new question so keyboard and screen-reader users land on it (focus-management)
  const firstRender = React.useRef(true)
  React.useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return }
    const t = setTimeout(() => headingRef.current?.querySelector<HTMLElement>("h2")?.focus(), 200)
    return () => clearTimeout(t)
  }, [step])
  React.useEffect(() => { get("/api/targets").then(setTargets).catch(() => {}); py("init").catch(() => {}) }, [])
  const up = (p: Partial<Draft>) => setD(x => ({ ...x, ...p }))
  const SCREENS = 9
  const next = () => setStep(x => Math.min(SCREENS - 1, x + 1))
  const back = () => setStep(x => Math.max(0, x - 1))

  const targetId = d.target ?? (d.customId.trim()
    ? `${d.role ?? "other"}:${d.customId.trim().toUpperCase().replace(/[^A-Z0-9 ._-]/g, "").replace(/^[^A-Z0-9]+/, "").slice(0, 40)}`
    : "other:UNKNOWN")

  async function onEvidence(f?: File) {
    if (!f) return up({ evidenceHash: null, evidenceName: null })
    const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()))].map(b => b.toString(16).padStart(2, "0")).join("")
    up({ evidenceHash: h, evidenceName: f.name })
    s.addTrace("Evidence fingerprint", [{ step: "SHA-256 of the file, computed in this browser", detail: "Only this fingerprint is signed and published. Keep the file: the committee can check it matches later. The file itself is never uploaded.", value: h }])
  }

  async function send() {
    if (!cfg) return
    setErr(null); setBusy(true); setTrace([])
    const all: TraceStep[] = []
    try {
      let committee_only = null
      const secret: Record<string, string> = {}
      for (const k of ["when", "where", "witnesses", "text"] as const) if (d.co[k] && d[k]) secret[k] = d[k] as string
      if (Object.keys(secret).length) {
        setPhase(t("form.ph_encrypt"))
        const e = await py("encryptForCommittee", { plaintext: JSON.stringify(secret), committee_pub: cfg.committee_pub })
        committee_only = e.blob; all.push(...e.trace); setTrace([...all])
      }
      // Round, semester and day come from the server's public clock (only the date, never a time).
      const live = await get<Config>("/api/config")
      const record = {
        version: 1, ring_id: "college", round_id: live.round_id, semester: live.semester, target_id: targetId,
        category: d.category ?? "other", role: d.role ?? "other",
        when: d.co.when ? null : d.when, where: d.co.where ? null : d.where, witnesses: d.co.witnesses ? null : d.witnesses,
        text: d.co.text ? "" : d.text, lang, committee_only, evidence_hash: d.evidenceHash, escrow: d.escrow,
        timestamp_day: live.today,
        nonce: [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, "0")).join(""),
      }
      setPhase(t("form.ph_ring"))
      const [ring, board] = await Promise.all([get<{ members: string[] }>("/api/rings/college"), get<Board>("/api/board")])
      setPhase(t("form.ph_sign", { n: ring.members.length }))
      const signed = await py("signComplaint", { record, members: ring.members, published_hash: board.ring_hashes.college, min_size: cfg.min_ring_size })
      all.push(...signed.trace); setTrace([...all])
      setPhase(t("form.ph_send"))
      const res = await post("/api/complaints", { complaint: signed.complaint, signature: signed.signature })
      all.push({ step: "Server verified and stored it", detail: "Checked size, schema, ring hash, round, key images (round, target) and the ring signature, then appended an entry to the hash chain.", value: `status ${res.status}, chain entry #${res.chain_seq}` })
      setTrace([...all]); s.addTrace("Complaint signed and sent", all)
      setResult(res); saved = { d: empty(), step: 0 }
    } catch (e) {
      setErr(explain(e)); if (all.length) s.addTrace("Complaint NOT sent", all)
    } finally { setBusy(false); setPhase(null) }
  }

  if (result)
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Card className="space-y-4">
          <CheckCircle2 className="size-10 text-emerald-300" />
          <h1 className="text-3xl font-semibold">{t("form.sent_title")}</h1>
          <p className="text-muted-foreground">{result.status === "escrowed" ? t("form.sent_escrow") : t("form.sent_body")}</p>
          <div className="space-y-1"><p className="text-sm text-muted-foreground">{t("form.cid")}</p><Mono value={result.complaint_id} /></div>
          <div className="flex flex-wrap gap-3">
            {result.status !== "escrowed" && <Link className={buttonVariants()} to={`/complaint/${result.complaint_id}`}>{t("form.view")}</Link>}
            <Link className={buttonVariants({ variant: "secondary" })} to="/board">{t("home.cta_board")}</Link>
          </div>
        </Card>
        <Card><h2 className="mb-4 text-lg font-semibold">{t("form.how_signed")}</h2><Steps steps={trace} animate /></Card>
      </div>
    )

  const coToggle = (k: keyof Draft["co"]) => (
    <Switch id={`co-${k}`} checked={d.co[k]} onChange={v => up({ co: { ...d.co, [k]: v } })} label={t("form.co_label")} description={t("form.co_desc")} />
  )

  const screens: React.ReactNode[] = [
    // 0 category
    <div key="c" className="space-y-4">
      <h2 tabIndex={-1} className="text-2xl font-semibold">{t("form.q_cat")}</h2>
      <Group label={t("form.q_cat")} className="grid gap-3 sm:grid-cols-2">
        {(cfg?.categories ?? Object.keys(CAT_ICONS)).map(c => { const I = CAT_ICONS[c] ?? HelpCircle; return (
          <Choice key={c} selected={d.category === c} onClick={() => { up({ category: c }); next() }}><I className="size-5 shrink-0" aria-hidden />{t(`cat.${c}`)}</Choice>) })}
      </Group>
    </div>,
    // 1 who
    <div key="w" className="space-y-5">
      <h2 tabIndex={-1} className="text-2xl font-semibold">{t("form.q_who")}</h2>
      <Group label={t("form.role_group")} className="flex flex-wrap gap-2">
        {(cfg?.roles ?? []).map(r => <Choice key={r} className="min-h-11 py-2" selected={d.role === r} onClick={() => up({ role: r, target: null })}>{t(`role.${r}`)}</Choice>)}
      </Group>
      <div className="space-y-2">
        <p className="font-semibold">{t("form.pick_person")}</p>
        <div className="grid max-h-72 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
          {targets.filter(x => !d.role || x.id.startsWith(d.role + ":")).map(x => (
            <Choice key={x.id} className="min-h-12 py-2 text-[15px]" selected={d.target === x.id} onClick={() => up({ target: x.id, role: x.id.split(":")[0], customId: "" })}>
              <span><span className="block">{x.label}</span><span className="font-mono text-xs text-muted-foreground">{x.id}</span></span>
            </Choice>))}
        </div>
      </div>
      <label className="block space-y-1.5" htmlFor="cid">
        <span className="font-semibold">{t("form.or_type")}</span>
        <Input id="cid" value={d.customId} onChange={e => up({ customId: e.target.value, target: null })} placeholder="CS-042" maxLength={40} />
      </label>
      <p className="text-sm text-muted-foreground">{t("form.target_is")} <span className="font-mono text-accent-bright">{targetId}</span></p>
    </div>,
    // 2 warning
    <div key="warn" className="space-y-4">
      <ShieldAlert className="size-10 text-amber-300" />
      <h2 tabIndex={-1} className="text-2xl font-semibold">{t("form.warn_title")}</h2>
      <p className="text-muted-foreground">{t("form.warn_body")}</p>
      <ul className="list-disc space-y-1 pl-5 text-[15px]">
        <li>{t("form.warn_1")}</li><li>{t("form.warn_2")}</li><li>{t("form.warn_3")}</li>
      </ul>
    </div>,
    // 3 when
    <div key="when" className="space-y-5">
      <h2 tabIndex={-1} className="text-2xl font-semibold">{t("form.q_when")}</h2>
      <Group label={t("form.q_when")} className="grid gap-3 sm:grid-cols-3">
        {(cfg?.when ?? []).map(w => <Choice key={w} selected={d.when === w} onClick={() => up({ when: d.when === w ? null : w })}>{t(`when.${w}`)}</Choice>)}
      </Group>
      <label className="block space-y-1.5" htmlFor="date"><span className="font-semibold">{t("form.exact_date")}</span>
        <Input id="date" type="date" max={today()} value={d.when && /\d{4}-/.test(d.when) ? d.when : ""} onChange={e => up({ when: e.target.value || null })} className="max-w-xs" /></label>
      {coToggle("when")}
    </div>,
    // 4 where
    <div key="where" className="space-y-5">
      <h2 tabIndex={-1} className="text-2xl font-semibold">{t("form.q_where")}</h2>
      <Group label={t("form.q_where")} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {(cfg?.places ?? []).map(p => <Choice key={p} selected={d.where === p} onClick={() => up({ where: d.where === p ? null : p })}>{t(`place.${p}`)}</Choice>)}
      </Group>
      {coToggle("where")}
    </div>,
    // 5 witnesses
    <div key="wit" className="space-y-5">
      <h2 tabIndex={-1} className="text-2xl font-semibold">{t("form.q_wit")}</h2>
      <Group label={t("form.q_wit")} className="grid gap-3 sm:grid-cols-3">
        {(cfg?.witnesses ?? []).map(p => <Choice key={p} selected={d.witnesses === p} onClick={() => up({ witnesses: d.witnesses === p ? null : p })}>{t(`wit.${p}`)}</Choice>)}
      </Group>
      {coToggle("witnesses")}
    </div>,
    // 6 text
    <div key="text" className="space-y-5">
      <h2 tabIndex={-1} className="text-2xl font-semibold">{t("form.q_text")}</h2>
      <p className="text-muted-foreground">{t("form.text_hint")}</p>
      <Textarea aria-label={t("form.q_text")} value={d.text} maxLength={cfg?.max_text ?? 4000} onChange={e => up({ text: e.target.value })} />
      <p className="tabular text-right text-xs text-muted-foreground" aria-live={d.text.length > (cfg?.max_text ?? 4000) - 200 ? "polite" : "off"}>{d.text.length} / {cfg?.max_text ?? 4000}</p>
      <SpeechInput lang={lang} onText={x => up({ text: (saved.d.text ? saved.d.text + " " : "") + x })} />
      {coToggle("text")}
    </div>,
    // 7 evidence + escrow
    <div key="ev" className="space-y-6">
      <h2 tabIndex={-1} className="text-2xl font-semibold">{t("form.q_ev")}</h2>
      <label htmlFor="evf" className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-border-strong bg-muted/50 p-7 text-center transition-colors duration-200 hover:border-accent-bright focus-within:border-accent-bright focus-within:ring-2 focus-within:ring-accent-bright">
        {d.evidenceHash ? <FileCheck2 className="size-8 text-emerald-300" /> : <Upload className="size-8 text-accent-bright" />}
        <span className="font-semibold">{d.evidenceName ?? t("form.ev_choose")}</span>
        <span className="text-sm text-muted-foreground">{t("form.ev_hint")}</span>
        <input id="evf" type="file" className="sr-only" onChange={e => onEvidence(e.target.files?.[0])} />
      </label>
      {d.evidenceHash && <div className="space-y-1"><p className="text-sm text-muted-foreground">{t("form.fingerprint")}</p><Mono value={d.evidenceHash} /></div>}
      <Switch id="escrow" checked={d.escrow} onChange={v => up({ escrow: v })} label={t("form.escrow")} description={t("form.escrow_d", { n: cfg?.escrow_release ?? 2 })} />
    </div>,
    // 8 review
    <div key="rev" className="space-y-5">
      <h2 tabIndex={-1} className="text-2xl font-semibold">{t("form.review")}</h2>
      <dl className="divide-y divide-border overflow-hidden rounded-xl border border-border">
        {([
          ["form.r_cat", d.category ? t(`cat.${d.category}`) : t("form.skipped") + " → " + t("cat.other"), false],
          ["form.r_who", targetId, false],
          ["form.r_when", d.when ? (t(`when.${d.when}`) === `when.${d.when}` ? d.when : t(`when.${d.when}`)) : null, d.co.when],
          ["form.r_where", d.where ? t(`place.${d.where}`) : null, d.co.where],
          ["form.r_wit", d.witnesses ? t(`wit.${d.witnesses}`) : null, d.co.witnesses],
          ["form.r_text", d.text || null, d.co.text],
          ["form.r_ev", d.evidenceHash ? d.evidenceHash.slice(0, 16) + "…" : null, false],
          ["form.r_escrow", d.escrow ? t("common.yes") : t("common.no"), false],
        ] as [string, string | null, boolean][]).map(([k, v, co]) => (
          <div key={k} className="grid gap-1 bg-muted/40 px-4 py-3 sm:grid-cols-[11rem_1fr]">
            <dt className="text-sm text-muted-foreground">{t(k)}</dt>
            <dd className="flex flex-wrap items-start gap-2">
              <span className={cn("whitespace-pre-wrap", !v && "text-muted-foreground")}>{v ?? t("form.skipped")}</span>
              {v && (co ? <span className="inline-flex items-center gap-1 rounded-full bg-violet-400/15 px-2 py-0.5 text-xs font-semibold text-violet-300"><Lock className="size-3" />{t("form.only_committee")}</span>
                : <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5 text-xs text-muted-foreground"><EyeOff className="size-3" />{t("form.public")}</span>)}
            </dd>
          </div>))}
      </dl>
      <ReadBack text={d.text} lang={lang} />
      {!s.publicKey && (
        <Notice tone="warn" title={t("form.need_key")}>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link to="/unlock" className={buttonVariants({ size: "sm" })}>{t("nav.open_key")}</Link>
            <Link to="/register" className={buttonVariants({ size: "sm", variant: "secondary" })}>{t("home.cta_join")}</Link>
          </div>
        </Notice>
      )}
      {err && <Notice tone="danger" icon={<AlertTriangle className="size-5 text-red-300" />} title={t("form.not_sent")}>{err}</Notice>}
      {phase && <p className="font-mono text-sm text-accent-bright" role="status">{phase}</p>}
      {trace.length > 0 && <Steps steps={trace} animate />}
      <Button size="lg" onClick={send} loading={busy} disabled={!s.publicKey}><PenLine className="size-4" /> {t("form.sign_send")}</Button>
    </div>,
  ]

  const skippable = step !== 2 && step !== SCREENS - 1
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent-bright">{t("form.eyebrow")}</p>
          <h1 className="text-3xl font-semibold">{t("nav.submit")}</h1>
        </div>
        <LangSwitch />
      </div>
      <div>
        <div className="mb-2 flex justify-between text-sm text-muted-foreground">
          <span>{t("form.step", { n: step + 1, of: SCREENS })}</span>
          {cfg && <span className="font-mono">{cfg.round_id}</span>}
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={t("form.step", { n: step + 1, of: SCREENS })} aria-valuemin={1} aria-valuemax={SCREENS} aria-valuenow={step + 1}>
          <motion.div className="h-full rounded-full bg-gradient-to-r from-accent to-accent-bright" animate={{ width: `${((step + 1) / SCREENS) * 100}%` }} />
        </div>
      </div>
      <ConfirmDialog open={confirmReset} title={t("form.start_over_t")} body={t("form.start_over_b")} confirm={t("form.start_over")} tone="destructive"
        onClose={() => setConfirmReset(false)} onConfirm={() => { setD(empty()); setStep(0) }} />
      <Card className="min-h-[24rem]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div ref={headingRef} key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0, transition: { duration: 0.2, ease: "easeOut" } }} exit={{ opacity: 0, x: -16, transition: { duration: 0.12, ease: "easeIn" } }}
            className="[&_h2]:outline-none">
            {screens[step]}
          </motion.div>
        </AnimatePresence>
      </Card>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" onClick={back} disabled={step === 0}><ArrowLeft className="size-4" aria-hidden /> {t("common.back")}</Button>
        {dirty && <Button variant="ghost" size="sm" onClick={() => setConfirmReset(true)}>{t("form.start_over")}</Button>}
        <div className="ml-auto flex gap-3">
          {skippable && <Button variant="secondary" onClick={() => {
            const clear: Record<number, Partial<Draft>> = { 0: { category: null }, 1: { role: null, target: null, customId: "" }, 3: { when: null }, 4: { where: null }, 5: { witnesses: null }, 6: { text: "" }, 7: { evidenceHash: null, evidenceName: null, escrow: false } }
            up(clear[step] ?? {}); next()
          }}><SkipForward className="size-4" /> {t("common.skip")}</Button>}
          {step < SCREENS - 1 && <Button onClick={next}>{t("common.next")} <ArrowRight className="size-4" /></Button>}
        </div>
      </div>
    </div>
  )
}
