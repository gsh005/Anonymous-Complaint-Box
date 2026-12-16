// Committee view (spec 7.7). Password-protected with HTTP Basic auth per request: the complaint
// server still sets no cookies. There is no unmask feature: identity is only ever volunteered.
import * as React from "react"
import { CalendarPlus, FileSearch, Fingerprint, Gavel, KeyRound, Lock, LogOut, MessageSquarePlus, RefreshCw, Vault } from "lucide-react"
import { Badge, Button, Card, ConfirmDialog, Field, Input, Label, Mono, Notice, PasswordInput, SectionTitle, Textarea } from "@/components/ui"
import { StatusBadge, Progress } from "./Board"
import { ApiError, explain, type Item } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

type QItem = Item & { priority: number | null; reasons: string[]; model_version: string | null; duplicate: boolean; corroborated: boolean; unendorsed: boolean; committee_only: Record<string, string> | null }
const NEXT: Record<string, string[]> = { pending: ["under_investigation"], actionable: ["under_investigation"], under_investigation: ["closed_upheld", "closed_not_upheld"] }

const ORDER = ["actionable", "pending", "under_investigation", "closed_upheld", "closed_not_upheld"]
const BAR: Record<string, string> = { actionable: "bg-st-actionable", pending: "bg-st-pending", under_investigation: "bg-st-investigation", closed_upheld: "bg-st-upheld", closed_not_upheld: "bg-st-closed" }

// Proportion of the queue by status: one stacked bar + labelled counts that double as filters and
// as the text alternative (charts: chart-type, legend-visible, data-table, color-not-only).
function StatusSummary({ items, sealed, filter, setFilter }: { items: QItem[]; sealed: number; filter: string; setFilter: (f: string) => void }) {
  const { t } = useI18n()
  const counts = ORDER.map(st => ({ st, n: items.filter(i => i.status === st).length }))
  const total = items.length || 1
  return (
    <Card className="space-y-4">
      <div className="flex h-3 overflow-hidden rounded-full bg-white/5" aria-hidden>
        {counts.filter(c => c.n).map(c => <div key={c.st} className={cn(BAR[c.st], "h-full border-r-2 border-surface last:border-0")} style={{ width: `${(c.n / total) * 100}%` }} />)}
      </div>
      <div role="group" aria-label={t("com.filter")} className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}
          className={cn("min-h-10 rounded-xl border px-3 text-sm font-semibold", filter === "all" ? "border-accent-bright bg-accent/15 text-accent-bright" : "border-border-strong text-muted-foreground hover:text-foreground")}>
          {t("board.all")} <span className="tabular ml-1 font-mono text-xs">{items.length}</span></button>
        {counts.map(c => (
          <button key={c.st} type="button" aria-pressed={filter === c.st} onClick={() => setFilter(c.st)} disabled={!c.n}
            className={cn("inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold disabled:opacity-40",
              filter === c.st ? "border-accent-bright bg-accent/15 text-accent-bright" : "border-border-strong text-muted-foreground hover:text-foreground")}>
            <span aria-hidden className={cn("size-2.5 rounded-sm", BAR[c.st])} />{t(`status.${c.st}`)} <span className="tabular font-mono text-xs">{c.n}</span>
          </button>))}
        <span className="inline-flex min-h-10 items-center gap-2 px-2 text-sm text-muted-foreground"><Vault className="size-4" aria-hidden />{t("com.sealed")}: <span className="tabular font-mono">{sealed}</span></span>
      </div>
    </Card>
  )
}

export default function Committee() {
  const s = useSession()
  const { t } = useI18n()
  const [pw, setPw] = React.useState("")
  const [auth, setAuth] = React.useState<string | null>(null)
  const [q, setQ] = React.useState<{ items: QItem[]; sealed: number; today: string; demo: boolean } | null>(null)
  const [err, setErr] = React.useState<string | null>(null)
  const [msg, setMsg] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState<string | null>(null)
  const [questions, setQuestions] = React.useState<Record<string, string>>({})
  const [idCid, setIdCid] = React.useState("")
  const [challenge, setChallenge] = React.useState<string | null>(null)
  const [proofText, setProofText] = React.useState("")
  const [idResult, setIdResult] = React.useState<{ match: boolean; public_key: string } | null>(null)
  const [pendingDecision, setPendingDecision] = React.useState<{ id: string; status: string } | null>(null)
  const [filter, setFilter] = React.useState("all")

  const call = React.useCallback(async (path: string, init: RequestInit = {}, a = auth) => {
    const r = await fetch(path, { ...init, credentials: "omit", headers: { ...(init.headers ?? {}), Authorization: `Basic ${a}` } })
    const d = await r.json()
    if (!r.ok || d.error) throw new ApiError(d.error, d.detail)
    return d
  }, [auth])

  const load = React.useCallback(async (a = auth) => { if (a) setQ(await call("/committee/api/queue", {}, a)) }, [auth, call])

  async function signIn(e: React.FormEvent) {
    e.preventDefault(); setErr(null)
    const a = btoa(`committee:${pw}`)
    try { await load(a); setAuth(a); setPw("") } catch (x) { setErr(explain(x)) }
  }

  async function act(key: string, fn: () => Promise<string | void>) {
    setBusy(key); setErr(null); setMsg(null)
    try { const m = await fn(); if (m) setMsg(m); await load() } catch (x) { setErr(explain(x)) } finally { setBusy(null) }
  }
  const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })

  if (!auth)
    return (
      <div className="mx-auto max-w-md space-y-6">
        <SectionTitle eyebrow={t("com.eyebrow")} title={t("com.title")}>{t("com.lead")}</SectionTitle>
        {err && <Notice tone="danger">{err}</Notice>}
        <Card>
          <form className="space-y-4" onSubmit={signIn}>
            <Field id="cpw" label={t("com.password")} hint={s.config?.demo ? t("com.demo_pw") : undefined}>
              <PasswordInput value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" required /></Field>
            <Button type="submit"><KeyRound className="size-4" /> {t("com.sign_in")}</Button>
          </form>
        </Card>
      </div>
    )

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <SectionTitle eyebrow={t("com.eyebrow")} title={t("com.queue")}>{t("com.queue_lead")}</SectionTitle>
        <div className="flex flex-wrap gap-2">
          {q?.demo && <Button variant="outline" loading={busy === "clock"} onClick={() => act("clock", async () => { const r = await call("/committee/api/demo/advance", json({ days: 1 })); await s.refreshConfig(); return t("com.clock", { d: r.today }) })}><CalendarPlus className="size-4" /> {t("com.advance")}</Button>}
          <Button variant="secondary" onClick={() => load()}><RefreshCw className="size-4" /> {t("common.refresh")}</Button>
          <Button variant="ghost" onClick={() => { setAuth(null); setQ(null) }}><LogOut className="size-4" /> {t("com.sign_out")}</Button>
        </div>
      </div>
      {err && <Notice tone="danger">{err}</Notice>}
      {msg && <Notice tone="ok">{msg}</Notice>}
      {q && <StatusSummary items={q.items} sealed={q.sealed} filter={filter} setFilter={setFilter} />}
      {q && (
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="md:col-span-3 flex flex-wrap items-center gap-x-8 gap-y-2 py-4 text-sm text-muted-foreground">
            <span>{t("com.today")}: <span className="tabular font-mono text-foreground">{q.today}</span></span>
            <span>{t("com.sealed_d")}</span>
            <span>{t("com.advisory")}</span>
          </Card>
        </div>
      )}

      <div className="space-y-4">
        {q?.items.filter(it => filter === "all" || it.status === filter).map(it => (
          <Card key={it.id} className={cn("space-y-4", it.status === "actionable" && "border-st-actionable/40")}>
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="font-sans text-base font-semibold tracking-normal">{t(`cat.${it.record.category}`)} · <span className="font-mono text-accent-bright">{it.record.target_id}</span></h2>
                <p className="font-mono text-xs text-muted-foreground">{it.id} · filed {it.filed_day}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {it.unendorsed && <Badge tone="pending">{t("com.unendorsed")}</Badge>}
                {it.duplicate && <Badge tone="danger">{t("com.dup")}</Badge>}
                {it.corroborated && <Badge tone="ok">{t("com.corroborated")}</Badge>}
                <StatusBadge status={it.status} />
              </div>
            </div>
            <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
              <div className="space-y-3">
                {it.record.text ? <p className="whitespace-pre-wrap">{it.record.text}</p> : <p className="italic text-muted-foreground">{t("board.no_text")}</p>}
                <p className="text-sm text-muted-foreground">when: {it.record.when ?? "—"} · where: {it.record.where ?? "—"} · witnesses: {it.record.witnesses ?? "—"} · role: {it.record.role}</p>
                {it.committee_only && (
                  <div className="rounded-xl border border-violet-400/40 bg-violet-400/10 p-3 text-sm">
                    <p className="mb-1 flex items-center gap-1.5 font-semibold text-violet-200"><Lock className="size-4" /> {t("com.decrypted")}</p>
                    {Object.entries(it.committee_only).map(([k, v]) => <p key={k}><span className="text-muted-foreground">{k}:</span> {v}</p>)}
                  </div>
                )}
                <Progress n={it.endorsements} k={s.config?.endorsement_k ?? 3} />
              </div>
              <div className="space-y-2 rounded-xl border border-border bg-muted/50 p-3">
                <p className="text-sm font-semibold">{t("com.priority")} <span className="tabular font-mono text-accent-bright">{it.priority == null ? "n/a" : it.priority.toFixed(2)}</span></p>
                <div className="h-2 overflow-hidden rounded-full bg-white/10" role="meter" aria-label={t("com.priority")} aria-valuemin={0} aria-valuemax={1} aria-valuenow={it.priority ?? 0}><div className="h-full rounded-full bg-accent-bright" style={{ width: `${(it.priority ?? 0) * 100}%` }} /></div>
                <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">{it.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
                <p className="font-mono text-[11px] text-muted-foreground">{it.model_version} · {t("com.advisory")}</p>
              </div>
            </div>

            {(it.followup_list ?? []).length > 0 && (
              <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
                {it.followup_list!.map(f => <div key={f.q_id}><p className="font-semibold">Q: {f.question}</p>{f.answers.map((a, i) => <p key={i} className="pl-3 text-accent-bright">A: {a.text}</p>)}{f.answers.length === 0 && <p className="pl-3 text-muted-foreground">{t("com.no_answer")}</p>}</div>)}
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              {(NEXT[it.status] ?? []).map(st => (
                <Button key={st} size="sm" variant={st === "closed_upheld" ? "default" : "secondary"} loading={busy === it.id + st}
                  onClick={() => st.startsWith("closed") ? setPendingDecision({ id: it.id, status: st })
                    : act(it.id + st, async () => { await call("/committee/api/status", json({ id: it.id, status: st })); return t("com.moved", { s: t(`status.${st}`) }) })}>
                  <Gavel className="size-4" aria-hidden /> {t(`status.${st}`)}
                </Button>))}
              {it.record.evidence_hash && (
                <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-xl border border-border-strong px-3 text-sm font-semibold hover:border-accent-bright focus-within:ring-2 focus-within:ring-accent-bright">
                  <FileSearch className="size-4" /> {t("com.check_ev")}
                  <input type="file" className="sr-only" aria-label={t("com.check_ev")} onChange={e => { const f = e.target.files?.[0]; if (!f) return
                    act(it.id + "ev", async () => { const fd = new FormData(); fd.append("id", it.id); fd.append("evidence", f)
                      const r = await call("/committee/api/evidence", { method: "POST", body: fd }); return r.match ? t("com.ev_ok") : t("com.ev_bad") }) }} />
                </label>)}
            </div>
            <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); act(it.id + "q", async () => { await call("/committee/api/followup", json({ id: it.id, question: questions[it.id] })); setQuestions({ ...questions, [it.id]: "" }); return t("com.asked") }) }}>
              <Input className="min-w-60 flex-1" placeholder={t("com.ask")} aria-label={t("com.ask")} value={questions[it.id] ?? ""} onChange={e => setQuestions({ ...questions, [it.id]: e.target.value })} required maxLength={1000} />
              <Button size="sm" type="submit" variant="outline" loading={busy === it.id + "q"}><MessageSquarePlus className="size-4" /> {t("com.post_q")}</Button>
            </form>
          </Card>
        ))}
        {q && q.items.length === 0 && <Card className="text-muted-foreground">{t("com.empty")}</Card>}
      </div>

      <ConfirmDialog open={!!pendingDecision} onClose={() => setPendingDecision(null)}
        title={pendingDecision ? t("com.confirm_t", { s: t(`status.${pendingDecision.status}`) }) : ""}
        body={t("com.confirm_b")} confirm={pendingDecision ? t(`status.${pendingDecision.status}`) : ""}
        tone={pendingDecision?.status === "closed_not_upheld" ? "destructive" : "default"}
        onConfirm={() => { const d = pendingDecision!; act(d.id + d.status, async () => { await call("/committee/api/status", json(d)); return t("com.moved", { s: t(`status.${d.status}`) }) }) }} />
      <Card className="space-y-4">
        <h2 className="flex items-center gap-2 text-xl font-semibold"><Fingerprint className="size-5 text-accent-bright" /> {t("com.id_t")}</h2>
        <p className="text-muted-foreground">{t("com.id_b")}</p>
        <div className="flex flex-wrap items-end gap-2">
          <Label htmlFor="idc" className="min-w-64 flex-1"><span className="text-sm font-semibold">{t("form.cid")}</span>
            <Input id="idc" className="font-mono" value={idCid} onChange={e => setIdCid(e.target.value.trim())} /></Label>
          <Button variant="secondary" onClick={() => act("ch", async () => { const r = await call("/committee/api/challenge"); setChallenge(r.challenge); setIdResult(null) })}>{t("com.new_challenge")}</Button>
        </div>
        {challenge && <div className="space-y-1"><p className="text-sm text-muted-foreground">{t("com.give_challenge")}</p><Mono value={challenge} /></div>}
        <Textarea className="min-h-28 font-mono text-xs" placeholder={t("com.paste_proof")} aria-label={t("com.paste_proof")} value={proofText} onChange={e => setProofText(e.target.value)} />
        <Button disabled={!proofText} onClick={() => act("id", async () => { const p = JSON.parse(proofText); const r = await call("/committee/api/identify", json(p)); setIdResult(r) })}>{t("com.check_proof")}</Button>
        {idResult && <Notice tone={idResult.match ? "ok" : "danger"} title={idResult.match ? t("com.id_yes") : t("com.id_no")}><Mono value={idResult.public_key} /></Notice>}
      </Card>
    </div>
  )
}
