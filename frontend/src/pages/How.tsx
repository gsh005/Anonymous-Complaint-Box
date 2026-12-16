// "Under the hood": how every key is created, where it lives and what crosses the network.
import * as React from "react"
import { Building2, Cpu, Pause, RotateCcw, Database, Eye, FlaskConical, Gavel, KeyRound, Laptop, Link2, Lock, Play, ScrollText, ShieldCheck, Stamp, Users } from "lucide-react"
import { AnimatedBeam } from "@/components/magicui/animated-beam"
import { useReducedMotion } from "motion/react"
import { BorderBeam } from "@/components/magicui/border-beam"
import { Badge, Button, Card, Mono, Notice, SectionTitle } from "@/components/ui"
import { explain, get } from "@/lib/api"
import { py } from "@/lib/py"
import { useSession } from "@/lib/session"
import { useI18n } from "@/lib/i18n"
import { cn, short } from "@/lib/utils"

const Node = React.forwardRef<HTMLDivElement, { icon: any; title: string; sub: string; className?: string; accent?: boolean }>(
  ({ icon: I, title, sub, className, accent }, ref) => (
    <div ref={ref} className={cn("z-10 flex w-36 flex-col items-center gap-1.5 rounded-2xl border bg-surface p-3 text-center shadow-lg sm:w-44",
      accent ? "border-accent-bright/70" : "border-border-strong", className)}>
      <I className={cn("size-6", accent ? "text-accent-bright" : "text-foreground")} />
      <p className="text-sm font-semibold leading-tight">{title}</p>
      <p className="text-[11px] leading-snug text-muted-foreground">{sub}</p>
    </div>
  ))

function FlowDiagram() {
  const box = React.useRef<HTMLDivElement>(null)
  const dev = React.useRef<HTMLDivElement>(null)
  const desk = React.useRef<HTMLDivElement>(null)
  const srv = React.useRef<HTMLDivElement>(null)
  const board = React.useRef<HTMLDivElement>(null)
  const com = React.useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const [run, setRun] = React.useState(0)            // bump to replay
  const [playing, setPlaying] = React.useState(!reduce)
  // Motion conveys direction of data flow, plays twice then stops, and can be paused (auto-rotation-controls, WCAG 2.2.2)
  const beam = { gradientStartColor: playing ? "#22d3ee" : "transparent", gradientStopColor: playing ? "#0891b2" : "transparent", pathColor: "#94a3b8", pathOpacity: 0.3, repeat: 1, repeatDelay: 0.5 }
  return (
    <div className="space-y-2">
    <div className="flex justify-end">
      {playing
        ? <button type="button" onClick={() => setPlaying(false)} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-muted-foreground hover:bg-white/5 hover:text-foreground"><Pause className="size-4" aria-hidden /> Pause animation</button>
        : <button type="button" onClick={() => { setPlaying(true); setRun(r => r + 1) }} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-muted-foreground hover:bg-white/5 hover:text-foreground"><RotateCcw className="size-4" aria-hidden /> Play data flow</button>}
    </div>
    <div ref={box} key={run} role="img" aria-label="Data flow: your browser exchanges a blinded token with the desk, sends public keys and signed complaints to the complaint server, which publishes to the public board and serves the committee. The list below describes each arrow."
      className="relative flex h-[30rem] w-full items-center justify-between overflow-hidden rounded-2xl border border-border bg-muted/40 p-4 sm:p-10">
      <div className="flex h-full flex-col justify-between">
        <Node ref={desk} icon={Stamp} title="Desk server" sub="checks USN once · blind-signs a token" />
        <Node ref={com} icon={Gavel} title="Committee" sub="reads queue · decrypts committee-only" />
      </div>
      <Node ref={dev} icon={Laptop} title="Your browser" sub="Pyodide · keys made & kept here" accent className="w-40 sm:w-52" />
      <div className="flex h-full flex-col justify-between">
        <Node ref={srv} icon={Database} title="Complaint server" sub="no login · no cookies · no IPs" />
        <Node ref={board} icon={Eye} title="Public board" sub="records · ring hash · chain head" />
      </div>
      <AnimatedBeam containerRef={box} fromRef={dev} toRef={desk} curvature={-40} {...beam} duration={4} />
      <AnimatedBeam containerRef={box} fromRef={desk} toRef={dev} curvature={40} reverse {...beam} duration={4} delay={2} />
      <AnimatedBeam containerRef={box} fromRef={dev} toRef={srv} curvature={-40} {...beam} duration={4} delay={1} />
      <AnimatedBeam containerRef={box} fromRef={srv} toRef={board} {...beam} duration={3} delay={1.5} />
      <AnimatedBeam containerRef={box} fromRef={board} toRef={dev} curvature={40} {...beam} duration={4} delay={2.5} reverse />
      <AnimatedBeam containerRef={box} fromRef={srv} toRef={com} curvature={60} {...beam} duration={5} delay={3} />
    </div>
    </div>
  )
}

const FLOWS = [
  ["Browser → Desk", "USN + college password, then one blinded number. The desk learns that you joined, never which key or token is yours."],
  ["Desk → Browser", "The blinded signature. Your browser removes the blinding to get a desk signature on a token the desk never saw."],
  ["Browser → Complaint server", "Public key + token + token signature (join). Later: signed complaints, endorsements and answers. Never x, never your USN."],
  ["Complaint server → Board", "Records, statuses, endorsement counts, the ring hash and the hash-chain head. Escrowed complaints stay sealed."],
  ["Board → Browser", "The ring and its published hash. Your browser refuses to sign if they differ."],
  ["Complaint server → Committee", "Queue sorted by status then ML priority, decrypted committee-only answers. No unmask button exists."],
]

const KEYS = [
  { icon: KeyRound, name: "Your private key x", how: "x = secrets.randbelow(n−1)+1, a random 256-bit number, made by curve.py running in Pyodide inside a Web Worker.", where: "Worker memory while unlocked; on disk only inside your encrypted key file.", who: "Only you." },
  { icon: ShieldCheck, name: "Your public key P = x·G", how: "Scalar multiplication on secp256k1, written from scratch (Jacobian coordinates, 4-bit window).", where: "In the ring on the complaint server, as 33-byte compressed hex.", who: "Everyone, without your name." },
  { icon: Lock, name: "Key-file key", how: "PBKDF2-HMAC-SHA256 of your key-file password, random 16-byte salt, 600,000 iterations → AES-256-GCM key (WebCrypto).", where: "Never stored. Re-derived each time you open the file.", who: "Only you (no recovery)." },
  { icon: Stamp, name: "Desk RSA key (N, e, d)", how: "2048-bit modulus from two primes found with Miller–Rabin using secrets; e = 65537 (blind.py).", where: "d in data/desk_key.json (0600) on the desk server; N, e in data/desk_pub.json, shared with the complaint server.", who: "d: desk only. N, e: public." },
  { icon: FlaskConical, name: "Token t and its signature s", how: "t = 32 random bytes on your device. Blinded as FDH(t)·r^e mod N, signed by the desk, unblinded with r⁻¹.", where: "Used once at /api/register, then stored as 'used' so it cannot join twice.", who: "Complaint server sees t and s, the desk never does." },
  { icon: Users, name: "Ring and ring hash", how: "The list of all registered public keys. ring_hash = SHA-256('CCB-RING' ‖ ring_id ‖ sorted keys).", where: "Published on the board next to the chain head.", who: "Everyone. Your browser checks it before signing." },
  { icon: Link2, name: "Key images I = x·hash_to_point(context)", how: "One per context: round:<month>, target:<person>:<semester>, endorse:<id>, author:<id>. hash_to_point uses try-and-increment so nobody knows its discrete log.", where: "Inside each signature; the server keeps a table of seen images.", who: "Public. Same student + same context ⇒ same image, so duplicates are caught without knowing who." },
  { icon: ScrollText, name: "LSAG ring signature (c0, s₀…sₙ₋₁)", how: "Random α, then go round the ring computing challenges; your slot closes with s_π = α − c_π·x. Every key image is bound into every challenge.", where: "Stored with the complaint; its hash goes into the chain.", who: "Anyone can verify; nobody can tell which member signed." },
  { icon: Building2, name: "Committee key (d, C = d·G)", how: "secp256k1 key made on first start (hybrid_enc.py). Students encrypt committee-only answers with ECDH(e, C) → HKDF-SHA256 → AES-256-GCM.", where: "d in data/committee_key.json on the server (a documented limitation); C published in /api/config.", who: "Committee only can read those answers." },
  { icon: Database, name: "Hash chain", how: "hash_i = SHA-256(hash_{i−1} ‖ canonical_json(entry_i)), from 64 zeros. Entries hold kind, complaint id, payload hash, signature hash and day (never the time).", where: "Complaint server; head hash on the board.", who: "Everyone can re-check it on the Verify page." },
]

export default function How() {
  const s = useSession()
  const reduce = useReducedMotion()
  const { t } = useI18n()
  const [pg, setPg] = React.useState<any>(null)
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState<string | null>(null)
  const [store, setStore] = React.useState<any>(null)
  const [showX, setShowX] = React.useState(false)
  React.useEffect(() => { get("/api/transparency").then(setStore).catch(() => {}) }, [])

  async function play() {
    setBusy(true); setErr(null)
    try { setPg(await py("playground", { ring_size: 5 })) } catch (e) { setErr(explain(e)) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-14">
      <SectionTitle eyebrow={t("how.eyebrow")} title={t("how.title")}>{t("how.lead")}</SectionTitle>

      <section className="space-y-5">
        <FlowDiagram />
        <div className="grid gap-3 md:grid-cols-2">
          {FLOWS.map(([a, b]) => (
            <div key={a} className="rounded-xl border border-border bg-card/60 p-4">
              <p className="font-mono text-sm text-accent-bright">{a}</p>
              <p className="mt-1 text-[15px] text-muted-foreground">{b}</p>
            </div>))}
        </div>
      </section>

      <section className="space-y-5">
        <h2 className="text-2xl font-semibold">{t("how.keys_title")}</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          {KEYS.map(k => (
            <Card key={k.name} className="space-y-3">
              <div className="flex items-center gap-3"><k.icon className="size-5 shrink-0 text-accent-bright" /><h3 className="font-semibold">{k.name}</h3></div>
              <dl className="space-y-2 text-[15px]">
                <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("how.made")}</dt><dd>{k.how}</dd></div>
                <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("how.lives")}</dt><dd>{k.where}</dd></div>
                <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("how.sees")}</dt><dd>{k.who}</dd></div>
              </dl>
            </Card>))}
        </div>
      </section>

      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-semibold">{t("how.play_title")}</h2>
            <p className="max-w-2xl text-muted-foreground">{t("how.play_lead")}</p>
          </div>
          <Button onClick={play} loading={busy}><Play className="size-4" /> {t("how.play_run")}</Button>
        </div>
        {err && <Notice tone="danger">{err}</Notice>}
        {pg && (
          <Card className="relative space-y-5 overflow-hidden">
            {!reduce && <BorderBeam size={140} duration={4} colorFrom="#22d3ee" colorTo="#a78bfa" transition={{ repeat: 0 }} />}
            <div className="grid gap-5 lg:grid-cols-2">
              <div className="space-y-2">
                <p className="font-semibold">{t("how.pg_ring")}</p>
                <ol className="space-y-1.5">
                  {pg.ring.map((p: string, i: number) => (
                    <li key={p} className="flex items-center gap-2 font-mono text-xs">
                      <span className="w-5 text-muted-foreground">{i}</span>
                      <span className={cn("rounded-md px-2 py-1", i === pg.signer ? "bg-accent/20 text-accent-bright" : "bg-black/30")}>{short(p, 12)}</span>
                      {i === pg.signer && <Badge tone="accent">signer (only you know)</Badge>}
                    </li>))}
                </ol>
                <p className="pt-2 text-sm text-muted-foreground">x of member 2 <button className="ml-1 font-semibold text-accent-bright underline" onClick={() => setShowX(!showX)}>{showX ? "hide" : "show"}</button></p>
                {showX && <Mono value={pg.private_key} />}
                <p className="text-sm text-muted-foreground">ring_hash</p><Mono value={pg.ring_hash} />
              </div>
              <div className="space-y-3 text-sm">
                <p className="font-semibold">{t("how.pg_sig")}</p>
                <p className="text-muted-foreground">c0</p><Mono value={pg.signature.c0} />
                <p className="text-muted-foreground">s₀…s₄</p>
                <div className="space-y-1">{pg.signature.s.map((x: string, i: number) => <Mono key={i} value={x} copy={false} className="block" />)}</div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Badge tone={pg.verify ? "ok" : "danger"}>verify: {String(pg.verify)}</Badge>
                  <Badge tone={pg.verify_tampered ? "danger" : "ok"}>c0 + 1 → verify: {String(pg.verify_tampered)}</Badge>
                  <Badge>sign {pg.sign_ms} ms · verify {pg.verify_ms} ms</Badge>
                </div>
              </div>
            </div>
            <div className="space-y-3 border-t border-border pt-5 text-sm">
              <p className="font-semibold">{t("how.pg_images")}</p>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="space-y-1"><p className="text-muted-foreground">member 2, round:DEMO (1st signature)</p><Mono value={pg.signature.key_images["round:DEMO"]} copy={false} /></div>
                <div className="space-y-1"><p className="text-muted-foreground">member 2, round:DEMO (2nd signature)</p><Mono value={pg.same_round_image_again} copy={false} />
                  <Badge tone="danger">{pg.same_round_image_again === pg.signature.key_images["round:DEMO"] ? "identical → duplicate_round" : "different"}</Badge></div>
                <div className="space-y-1"><p className="text-muted-foreground">member 0, round:DEMO</p><Mono value={pg.other_student_round_image} copy={false} />
                  <Badge tone="ok">different student → different image</Badge></div>
              </div>
              <p className="text-muted-foreground">B = hash_to_point("round:DEMO") = <span className="font-mono text-accent-bright">{short(pg.base_point_round, 14)}</span></p>
            </div>
          </Card>
        )}
      </section>

      <section className="space-y-5">
        <h2 className="text-2xl font-semibold">{t("how.store_title")}</h2>
        <p className="max-w-2xl text-muted-foreground">{t("how.store_lead")}</p>
        {store && (
          <div className="space-y-3">
            {([
              ["Registered public keys (ring)", store.ring.map((x: string) => [x])],
              ["Used desk tokens", store.tokens.map((x: string) => [x])],
              ["Seen key images (context, image)", store.key_images.map((x: any) => [x.context, x.image])],
              ["Complaints (id, status)", store.complaints.map((x: any) => [x.id, x.status])],
              ["Hash chain (seq, kind, day, hash)", store.chain.map((e: any) => [e.seq, e.kind, e.day, e.hash])],
            ] as [string, any[][]][]).map(([name, rows]) => (
              <details key={name} className="group rounded-xl border border-border bg-card/60">
                <summary className="flex min-h-12 items-center gap-2 px-4 font-semibold">{name}<Badge className="ml-auto">{rows.length}</Badge></summary>
                <div className="max-h-80 overflow-auto border-t border-border px-4 py-2">
                  <table className="w-full font-mono text-xs"><tbody>
                    {rows.map((r, i) => <tr key={i} className="border-b border-border/50">{r.map((c, j) => <td key={j} className="mono-wrap py-1.5 pr-3 align-top">{String(c)}</td>)}</tr>)}
                    {rows.length === 0 && <tr><td className="py-2 text-muted-foreground">empty</td></tr>}
                  </tbody></table>
                </div>
              </details>))}
            <Notice tone="info">{t("how.store_note")}</Notice>
          </div>
        )}
      </section>

      <section>
        <Card className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <Cpu className="size-8 text-accent-bright" />
          <div className="flex-1"><h2 className="text-lg font-semibold">{t("trace.title")}</h2><p className="text-muted-foreground">{t("how.trace_lead")}</p></div>
          <Button variant="secondary" onClick={() => s.setTraceOpen(true)}>{t("trace.button")}</Button>
        </Card>
      </section>
    </div>
  )
}
