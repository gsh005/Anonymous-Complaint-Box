// Committee view (spec 7.7). Password-protected with HTTP Basic auth per request: the complaint
// server still sets no cookies. There is no unmask feature: identity is only ever volunteered.
import * as React from "react"
import { CalendarPlus, FileSearch, Fingerprint, Gavel, KeyRound, Lock, LogOut, MessageSquarePlus, RefreshCw, Vault } from "lucide-react"
import { Badge, Button, Card, Input, Label, Mono, Notice, SectionTitle, Textarea } from "@/components/ui"
import { StatusBadge, Progress } from "./Board"
import { ApiError, explain, type Item } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

type QItem = Item & { priority: number | null; reasons: string[]; model_version: string | null; duplicate: boolean; corroborated: boolean; unendorsed: boolean; committee_only: Record<string, string> | null }
const NEXT: Record<string, string[]> = { pending: ["under_investigation"], actionable: ["under_investigation"], under_investigation: ["closed_upheld", "closed_not_upheld"] }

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
            <Label htmlFor="cpw" hint={s.config?.demo ? t("com.demo_pw") : undefined}><span className="font-semibold">{t("com.password")}</span>
              <Input id="cpw" type="password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="off" required /></Label>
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
      {q && (
        <div className="grid gap-4 md:grid-cols-3">
          <Card><p className="text-sm text-muted-foreground">{t("com.in_queue")}</p><p className="font-display text-3xl font-semibold">{q.items.length}</p></Card>
          <Card><p className="flex items-center gap-2 text-sm text-muted-foreground"><Vault className="size-4" />{t("com.sealed")}</p><p className="font-display text-3xl font-semibold">{q.sealed}</p><p className="text-xs text-muted-foreground">{t("com.sealed_d")}</p></Card>
          <Card><p className="text-sm text-muted-foreground">{t("com.today")}</p><p className="font-display text-3xl font-semibold">{q.today}</p></Card>
        </div>
      )}

      <div className="space-y-4">
        {q?.items.map(it => (
          <Card key={it.id} className={cn("space-y-4", it.status === "actionable" && "border-st-actionable/40")}>
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{t(`cat.${it.record.category}`)} · <span className="font-mono text-accent-bright">{it.record.target_id}</span></p>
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
                <p className="text-sm font-semibold">{t("com.priority")} <span className="font-mono text-accent-bright">{it.priority == null ? "n/a" : it.priority.toFixed(2)}</span></p>
                <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-accent-bright" style={{ width: `${(it.priority ?? 0) * 100}%` }} /></div>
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
                  onClick={() => act(it.id + st, async () => { await call("/committee/api/status", json({ id: it.id, status: st })); return t("com.moved", { s: t(`status.${st}`) }) })}>
                  <Gavel className="size-4" /> {t(`status.${st}`)}
                </Button>))}
              {it.record.evidence_hash && (
                <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-xl border border-border-strong px-3 text-sm font-semibold hover:border-accent-bright">
                  <FileSearch className="size-4" /> {t("com.check_ev")}
                  <input type="file" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (!f) return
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
