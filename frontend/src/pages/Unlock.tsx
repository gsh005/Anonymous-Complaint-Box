import * as React from "react"
import { Link, useNavigate } from "react-router-dom"
import { FileKey2, Users } from "lucide-react"
import { Button, buttonVariants, Card, Field, Notice, PasswordInput, SectionTitle } from "@/components/ui"
import { Steps } from "@/components/TracePanel"
import { explain, get, post, type TraceStep } from "@/lib/api"
import { py } from "@/lib/py"
import { useSession } from "@/lib/session"
import { useI18n } from "@/lib/i18n"

export default function Unlock() {
  const s = useSession()
  const { t } = useI18n()
  const nav = useNavigate()
  const [file, setFile] = React.useState<any>(null)
  const [name, setName] = React.useState("")
  const [pw, setPw] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState<string | null>(null)
  const [trace, setTrace] = React.useState<TraceStep[]>([])
  const [needJoin, setNeedJoin] = React.useState<{ token: string; token_sig: string } | null>(null)

  React.useEffect(() => { py("init").catch(() => {}) }, [])

  async function onFile(f?: File) {
    setErr(null)
    if (!f) return
    try { setFile(JSON.parse(await f.text())); setName(f.name) } catch { setErr(t("unlock.not_key")) }
  }

  async function unlock(e: React.FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true)
    try {
      const r = await py("unlock", { file, password: pw })
      setPw(""); setTrace(r.trace); s.addTrace("Key file unlocked", r.trace)
      if (r.pending_registration) {
        const ring = await get<{ members: string[] }>("/api/rings/college")
        if (ring.members.includes(r.public_key)) await py("clearPending")
        else { setNeedJoin(r.pending_registration); s.setUnlocked(r.public_key, r.pending_registration); return }
      }
      s.setUnlocked(r.public_key, null)
      nav("/board")
    } catch (e) { setErr(explain(e)) } finally { setBusy(false) }
  }

  async function join() {
    if (!needJoin || !s.publicKey) return
    setBusy(true); setErr(null)
    try {
      await post("/api/register", { public_key: s.publicKey, ...needJoin, ring_ids: ["college"] })
      await py("clearPending"); s.setUnlocked(s.publicKey, null); nav("/board")
    } catch (e) { setErr(explain(e)) } finally { setBusy(false) }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <SectionTitle eyebrow={t("unlock.eyebrow")} title={t("unlock.title")}>{t("unlock.lead")}</SectionTitle>
      {err && <Notice tone="danger" title={t("common.error")}>{err}</Notice>}
      {needJoin ? (
        <Card className="space-y-4">
          <Users className="size-8 text-accent-bright" />
          <h2 className="text-xl font-semibold">{t("unlock.pending_t")}</h2>
          <p className="text-muted-foreground">{t("unlock.pending_b")}</p>
          <Button onClick={join} loading={busy}>{t("reg.join")}</Button>
        </Card>
      ) : (
        <Card>
          <form className="space-y-5" onSubmit={unlock}>
            <label htmlFor="kf" className="flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-border-strong bg-muted/50 p-8 text-center transition-colors duration-200 hover:border-accent-bright focus-within:border-accent-bright focus-within:ring-2 focus-within:ring-accent-bright"
              onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); onFile(e.dataTransfer.files?.[0]) }}>
              <FileKey2 className="size-8 text-accent-bright" aria-hidden />
              <span className="font-semibold">{name || t("unlock.choose")}</span>
              <span className="text-sm text-muted-foreground">{t("unlock.choose_hint")}</span>
              <input id="kf" type="file" accept="application/json,.json" className="sr-only" onChange={e => onFile(e.target.files?.[0])} />
            </label>
            <Field id="kpw" label={t("reg.kp")}>
              <PasswordInput value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" required /></Field>
            <Button type="submit" loading={busy} disabled={!file}>{t("unlock.open")}</Button>
            <p className="text-sm text-muted-foreground">{t("unlock.no_key")} <Link to="/register" className="font-semibold text-accent-bright underline-offset-4 hover:underline">{t("home.cta_join")}</Link></p>
          </form>
        </Card>
      )}
      {trace.length > 0 && <Card><Steps steps={trace} animate /></Card>}
      {s.publicKey && !needJoin && <Link to="/board" className={buttonVariants()}>{t("home.cta_board")}</Link>}
    </div>
  )
}
