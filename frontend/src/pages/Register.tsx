import * as React from "react"
import { Link } from "react-router-dom"
import { motion } from "motion/react"
import { CheckCircle2, Download, KeyRound, ShieldAlert, Sparkles, UserCheck, Users } from "lucide-react"
import { Button, buttonVariants, Card, Field, Input, Notice, PasswordInput, SectionTitle, Switch, Mono } from "@/components/ui"
import { Steps } from "@/components/TracePanel"
import { desk, explain, post, type TraceStep } from "@/lib/api"
import { py } from "@/lib/py"
import { useSession } from "@/lib/session"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

export function Stepper({ steps, at }: { steps: string[]; at: number }) {
  return (
    <ol className="flex flex-wrap gap-2" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={i} aria-current={i === at ? "step" : undefined}
          className={cn("flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold",
            i < at ? "border-emerald-400/40 text-emerald-300" : i === at ? "border-accent-bright bg-accent/15 text-accent-bright" : "border-border text-muted-foreground")}>
          {i < at ? <CheckCircle2 className="size-4" aria-label="done:" /> : <span className="font-mono text-xs" aria-hidden>{i + 1}</span>} {s}
        </li>
      ))}
    </ol>
  )
}

export function download(obj: unknown, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }))
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Rough strength meter: length and character variety (shown as text + bar, never colour alone)
function PasswordStrength({ pw }: { pw: string }) {
  const { t } = useI18n()
  const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^\w]/].filter(r => r.test(pw)).length
  const score = Math.min(4, Math.floor(pw.length / 4) + (variety >= 3 ? 1 : 0) - (pw.length < 8 ? 2 : 0))
  const level = score <= 1 ? 0 : score <= 2 ? 1 : 2
  const names = [t("reg.pw_weak"), t("reg.pw_ok"), t("reg.pw_strong")]
  return (
    <div className="flex items-center gap-3" aria-live="polite">
      <div className="flex flex-1 gap-1" aria-hidden>{[0, 1, 2].map(i => <span key={i} className={cn("h-1.5 flex-1 rounded-full", i <= level ? ["bg-red-400", "bg-amber-300", "bg-emerald-400"][level] : "bg-white/10")} />)}</div>
      <span className="text-sm text-muted-foreground">{names[level]}</span>
    </div>
  )
}

export default function Register() {
  const s = useSession()
  const { t } = useI18n()
  const [step, setStep] = React.useState(0)
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState<string | null>(null)
  const [usn, setUsn] = React.useState("")
  const [pw, setPw] = React.useState("")
  const [trace, setTrace] = React.useState<TraceStep[]>([])
  const [pub, setPub] = React.useState<string | null>(null)
  const [reg, setReg] = React.useState<{ token: string; token_sig: string } | null>(null)
  const [kp, setKp] = React.useState("")
  const [kp2, setKp2] = React.useState("")
  const [joinNow, setJoinNow] = React.useState(true)
  const [saved, setSaved] = React.useState(false)
  const [ringSize, setRingSize] = React.useState<number | null>(null)
  const [fieldErr, setFieldErr] = React.useState<{ kp?: string; kp2?: string }>({})
  const deskUrl = s.config?.desk_url ?? "http://127.0.0.1:5001"
  const labels = [t("reg.s0"), t("reg.s1"), t("reg.s2"), t("reg.s3"), t("reg.s4")]

  React.useEffect(() => { py("init").catch(() => {}) }, [])

  async function run(fn: () => Promise<void>) {
    setErr(null); setBusy(true)
    try { await fn() } catch (e) { setErr(explain(e)) } finally { setBusy(false) }
  }

  const signIn = () => run(async () => {
    const r = await desk.post(deskUrl, "/desk/login", { usn, password: pw })
    if (r.already_issued) throw new Error(t("reg.already"))
    setPw("")
    setStep(2)
  })

  const makeKeys = () => run(async () => {
    const all: TraceStep[] = []
    const k = await py("keygen"); all.push(...k.trace); setTrace([...all])
    const deskPub = await desk.get(deskUrl, "/desk/pubkey")
    all.push({ step: "Fetch the desk's public RSA key", detail: "e = 65537 and a 2048-bit modulus N (generated from scratch with Miller–Rabin).", value: `N = ${deskPub.n.slice(0, 24)}…  e = ${deskPub.e}` })
    const b = await py("blind", { desk_pub: deskPub }); all.push(...b.trace); setTrace([...all])
    const issued = await desk.post(deskUrl, "/desk/issue", { blinded_msg: b.blinded_msg })
    const u = await py("unblind", { blinded_sig: issued.blinded_sig, desk_pub: deskPub }); all.push(...u.trace)
    setTrace([...all]); setPub(k.public_key); setReg({ token: u.token, token_sig: u.token_sig })
    s.addTrace("Key generation + blind token", all)
    setStep(3)
  })

  const saveFile = () => run(async () => {
    const fe = { kp: kp.length < 8 ? t("reg.pw_short") : undefined, kp2: kp.length >= 8 && kp !== kp2 ? t("reg.pw_mismatch") : undefined }
    setFieldErr(fe)
    if (fe.kp || fe.kp2) { document.getElementById(fe.kp ? "kp" : "kp2")?.focus(); return }
    const out = await py("exportKeyFile", { password: kp, keepPending: !joinNow })
    download(out.file, `complaint-box-key-${out.file.public_key.slice(2, 10)}.json`)
    s.addTrace("Key file encrypted", out.trace)
    setTrace(out.trace); setSaved(true); setKp(""); setKp2("")
    if (!joinNow) { s.setUnlocked(out.file.public_key, reg); setStep(4); return }
  })

  const join = () => run(async () => {
    if (!reg || !pub) return
    const r = await post("/api/register", { public_key: pub, token: reg.token, token_sig: reg.token_sig, ring_ids: ["college"] })
    s.addTrace("Joined the college ring", [
      { step: "Send public key + token + token signature", detail: "The complaint server checks s^e mod N = FDH(t) with the desk's public key, marks t as used, and adds P to the ring. It never learns your USN: the desk never saw t.", value: pub },
      { step: "New ring hash published", detail: "Everyone can see the ring grow; the ring hash on the board changes.", value: r.ring_hash },
    ])
    await py("clearPending")
    s.setUnlocked(pub, null); setRingSize(r.ring_size); setStep(4)
  })

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <SectionTitle eyebrow={t("reg.eyebrow")} title={t("reg.title")}>{t("reg.lead")}</SectionTitle>
      <Stepper steps={labels} at={step} />
      {err && <Notice tone="danger" title={t("common.error")}>{err}</Notice>}

      <motion.div key={step} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        {step === 0 && (
          <Card className="space-y-5">
            <h2 className="text-xl font-semibold">{t("reg.intro_title")}</h2>
            <ul className="space-y-3 text-[15px]">
              {[t("reg.i1"), t("reg.i2"), t("reg.i3"), t("reg.i4")].map((x, i) => (
                <li key={i} className="flex gap-3"><Sparkles className="mt-0.5 size-4 shrink-0 text-accent-bright" />{x}</li>
              ))}
            </ul>
            <Notice tone="warn" icon={<ShieldAlert className="size-5 text-amber-300" />} title={t("reg.warn_title")}>{t("reg.warn_body")}</Notice>
            <Button onClick={() => setStep(1)}>{t("common.start")}</Button>
          </Card>
        )}

        {step === 1 && (
          <Card>
            <form className="space-y-5" onSubmit={e => { e.preventDefault(); signIn() }}>
              <div className="flex items-center gap-3"><UserCheck className="size-6 text-accent-bright" /><h2 className="text-xl font-semibold">{t("reg.desk_title")}</h2></div>
              <p className="text-muted-foreground">{t("reg.desk_body")}</p>
              <Field id="usn" label={<>USN <span className="text-red-300" aria-hidden>*</span></>} hint={t("reg.usn_hint")}>
                <Input value={usn} onChange={e => setUsn(e.target.value.trim())} placeholder="USN001" autoComplete="username" autoCapitalize="characters" spellCheck={false} required /></Field>
              <Field id="pw" label={<>{t("reg.college_pw")} <span className="text-red-300" aria-hidden>*</span></>}>
                <PasswordInput value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" required /></Field>
              {s.config?.demo && <p className="text-sm text-amber-300">{t("reg.demo_hint")}</p>}
              <Button type="submit" loading={busy}>{t("reg.sign_in")}</Button>
            </form>
          </Card>
        )}

        {step === 2 && (
          <Card className="space-y-5">
            <div className="flex items-center gap-3"><KeyRound className="size-6 text-accent-bright" /><h2 className="text-xl font-semibold">{t("reg.keys_title")}</h2></div>
            <p className="text-muted-foreground">{t("reg.keys_body")}</p>
            {s.pyState !== "ready" && <Notice tone="info" focus={false}><span className="inline-flex items-center gap-2"><span className="size-2 animate-pulse rounded-full bg-amber-300" aria-hidden />{t("common.loading_crypto")}</span></Notice>}
            {trace.length > 0 && <Steps steps={trace} animate />}
            <Button onClick={makeKeys} loading={busy}>{t("reg.make_keys")}</Button>
          </Card>
        )}

        {step === 3 && (
          <Card className="space-y-5">
            <div className="flex items-center gap-3"><Download className="size-6 text-accent-bright" /><h2 className="text-xl font-semibold">{t("reg.file_title")}</h2></div>
            <Steps steps={trace} />
            <div className="rounded-xl border border-border bg-muted/60 p-4">
              <p className="text-sm text-muted-foreground">{t("reg.your_pub")}</p>
              {pub && <Mono value={pub} label="public key" />}
            </div>
            {!saved ? (
              <form className="space-y-4" onSubmit={e => { e.preventDefault(); saveFile() }}>
                <Notice tone="warn" title={t("reg.file_warn_t")}>{t("reg.file_warn_b")}</Notice>
                <Field id="kp" label={t("reg.kp")} hint={t("reg.kp_hint")} error={fieldErr.kp}>
                  <PasswordInput value={kp} onChange={e => { setKp(e.target.value); if (fieldErr.kp && e.target.value.length >= 8) setFieldErr({ ...fieldErr, kp: undefined }) }} autoComplete="new-password" required /></Field>
                <Field id="kp2" label={t("reg.kp2")} error={fieldErr.kp2}>
                  <PasswordInput value={kp2} onChange={e => { setKp2(e.target.value); if (fieldErr.kp2 && e.target.value === kp) setFieldErr({ ...fieldErr, kp2: undefined }) }} autoComplete="new-password" required /></Field>
                {kp && <PasswordStrength pw={kp} />}
                <Switch id="joinnow" checked={joinNow} onChange={setJoinNow} label={t("reg.join_now")} description={t("reg.join_now_d")} />
                <Button type="submit" loading={busy}><Download className="size-4" /> {t("reg.save_file")}</Button>
              </form>
            ) : (
              <div className="space-y-4">
                <Notice tone="ok" title={t("reg.saved")} />
                <Button onClick={join} loading={busy}><Users className="size-4" /> {t("reg.join")}</Button>
              </div>
            )}
          </Card>
        )}

        {step === 4 && (
          <Card className="space-y-5">
            <CheckCircle2 className="size-10 text-emerald-300" />
            <h2 className="text-2xl font-semibold">{ringSize ? t("reg.done_title") : t("reg.later_title")}</h2>
            <p className="text-muted-foreground">{ringSize ? t("reg.done_body", { n: ringSize }) : t("reg.later_body")}</p>
            {ringSize !== null && s.config && ringSize < s.config.min_ring_size &&
              <Notice tone="info">{t("reg.wait_ring", { n: s.config.min_ring_size - ringSize })}</Notice>}
            <div className="flex flex-wrap gap-3">
              <Link to="/submit" className={buttonVariants()}>{t("home.cta_file")}</Link>
              <Link to="/how" className={buttonVariants({ variant: "secondary" })}>{t("home.see_how")}</Link>
            </div>
          </Card>
        )}
      </motion.div>
    </div>
  )
}
