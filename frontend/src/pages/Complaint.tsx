import * as React from "react"
import { Link, useParams } from "react-router-dom"
import { ArrowLeft, BadgeCheck, MessageCircleQuestion, Send } from "lucide-react"
import { Button, Card, Input, Mono, Notice, Skeleton, Textarea } from "@/components/ui"
import { Steps } from "@/components/TracePanel"
import { ComplaintCard } from "./Board"
import { download } from "./Register"
import { explain, get, type Item, type TraceStep } from "@/lib/api"
import { answerFollowup, endorse } from "@/lib/actions"
import { py } from "@/lib/py"
import { useSession } from "@/lib/session"
import { useI18n } from "@/lib/i18n"

export default function ComplaintPage() {
  const { id = "" } = useParams()
  const s = useSession()
  const { t } = useI18n()
  const [it, setIt] = React.useState<Item | null>(null)
  const [mine, setMine] = React.useState(false)
  const [err, setErr] = React.useState<string | null>(null)
  const [msg, setMsg] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [answers, setAnswers] = React.useState<Record<string, string>>({})
  const [challenge, setChallenge] = React.useState("")
  const [proof, setProof] = React.useState<any>(null)
  const [proofTrace, setProofTrace] = React.useState<TraceStep[]>([])

  const load = React.useCallback(async () => {
    try {
      const x = await get<Item>(`/api/complaints/${id}`)
      setIt(x)
      if (s.publicKey) setMine((await py<string[]>("findMine", { items: [x] })).includes(x.id))
    } catch (e) { setErr(explain(e)) }
  }, [id, s.publicKey])
  React.useEffect(() => { load() }, [load])

  async function act(fn: () => Promise<void>) {
    setBusy(true); setErr(null); setMsg(null)
    try { await fn() } catch (e) { setErr(explain(e)) } finally { setBusy(false) }
  }

  if (err && !it) return <Notice tone="danger" title={t("common.error")}>{err}</Notice>
  if (!it) return <div className="mx-auto max-w-3xl space-y-4" aria-busy="true"><Skeleton className="h-5 w-24" /><Skeleton className="h-60" /><Skeleton className="h-40" /></div>
  const k = s.config?.endorsement_k ?? 3

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <nav aria-label="Breadcrumb"><Link to="/board" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" aria-hidden /> {t("nav.board")}</Link></nav>
      <h1 className="sr-only">{t("c.page_title")}</h1>
      <ComplaintCard it={it} k={k} mine={mine} busy={busy}
        onEndorse={s.publicKey ? () => act(async () => { const r = await endorse(it.id, s.addTrace); setMsg(t("board.endorsed", { n: r.endorsements })); await load() }) : undefined} />
      {err && <Notice tone="danger">{err}</Notice>}
      {msg && <Notice tone="ok">{msg}</Notice>}
      {mine && <Notice tone="info" title={t("c.mine_t")}>{t("c.mine_b")}</Notice>}

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">{t("c.proof_t")}</h2>
        <dl className="grid gap-3 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted-foreground">{t("form.cid")}</dt><dd><Mono value={it.id} /></dd>
          <dt className="text-muted-foreground">{t("c.chain_entry")}</dt><dd className="font-mono">#{it.chain_seq} · {it.filed_day}</dd>
          <dt className="text-muted-foreground">author key image</dt><dd><Mono value={it.author_image} /></dd>
          <dt className="text-muted-foreground">round</dt><dd className="font-mono">{it.record.round_id}</dd>
          <dt className="text-muted-foreground">nonce</dt><dd><Mono value={it.record.nonce} /></dd>
        </dl>
        <p className="text-sm text-muted-foreground">{t("c.proof_b")} <Link to="/verify" className="font-semibold text-accent-bright">{t("nav.verify")}</Link></p>
      </Card>

      <Card className="space-y-5">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><MessageCircleQuestion className="size-5 text-accent-bright" /> {t("c.followups")}</h2>
        {(it.followup_list ?? []).length === 0 && <p className="text-muted-foreground">{t("c.no_followups")}</p>}
        {(it.followup_list ?? []).map(f => (
          <div key={f.q_id} className="space-y-3 rounded-xl border border-border bg-muted/40 p-4">
            <p><span className="text-sm text-muted-foreground">{t("c.committee_asked", { day: f.day })}</span><br /><span className="font-semibold">{f.question}</span></p>
            {f.answers.map((a, i) => <p key={i} className="border-l-2 border-accent pl-3 text-[15px]">{a.text} <span className="text-xs text-muted-foreground">· {a.day}</span></p>)}
            {mine && (
              <form className="space-y-2" onSubmit={e => { e.preventDefault(); act(async () => { await answerFollowup(it.id, f.q_id, answers[f.q_id] ?? "", s.addTrace); setAnswers({ ...answers, [f.q_id]: "" }); setMsg(t("c.answered")); await load() }) }}>
                <Textarea className="min-h-24" aria-label={t("c.your_answer")} placeholder={t("c.your_answer")} value={answers[f.q_id] ?? ""} onChange={e => setAnswers({ ...answers, [f.q_id]: e.target.value })} required />
                <Button size="sm" type="submit" loading={busy}><Send className="size-4" /> {t("c.send_answer")}</Button>
              </form>
            )}
          </div>
        ))}
      </Card>

      {mine && (
        <Card className="space-y-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><BadgeCheck className="size-5 text-accent-bright" /> {t("c.identify_t")}</h2>
          <p className="text-muted-foreground">{t("c.identify_b")}</p>
          <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); act(async () => {
            const p = await py("signIdentify", { cid: it.id, challenge: challenge.trim() })
            setProofTrace(p.trace); s.addTrace("Authorship proof (your choice)", p.trace)
            const { trace: _t, ...rest } = p; setProof(rest)
          }) }}>
            <Input className="max-w-sm font-mono" placeholder={t("c.challenge")} aria-label={t("c.challenge")} value={challenge} onChange={e => setChallenge(e.target.value)} required pattern="[0-9a-f]{32}" />
            <Button type="submit" variant="secondary" loading={busy}>{t("c.make_proof")}</Button>
          </form>
          {proof && (
            <div className="space-y-3">
              <Steps steps={proofTrace} />
              <Button variant="outline" onClick={() => download(proof, `authorship-proof-${it.id.slice(0, 8)}.json`)}>{t("c.download_proof")}</Button>
            </div>
          )}
        </Card>
      )}
    </div>
  )
}
