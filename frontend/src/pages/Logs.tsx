// Live server log: what the complaint server checked for every request (ccb/server/events.py).
// Public values only: no IPs, user agents or times. The browser's own steps are in "Under the hood".
import * as React from "react"
import { Activity, CircleCheck, CircleX, Pause, Play, Server } from "lucide-react"
import { Badge, Button, Card, Notice, SectionTitle } from "@/components/ui"
import { get } from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

type Step = { step: string; detail: string; ok: boolean }
type Ev = { seq: number; kind: string; day: string; ref: string | null; result: string; code: string | null; steps: Step[] }

export default function Logs() {
  const s = useSession()
  const [events, setEvents] = React.useState<Ev[]>([])
  const [enabled, setEnabled] = React.useState<boolean | null>(null)
  const [live, setLive] = React.useState(true)
  const [err, setErr] = React.useState<string | null>(null)
  const last = React.useRef(0)

  const poll = React.useCallback(async () => {
    try {
      const r = await get<{ enabled: boolean; events: Ev[] }>(`/api/server-log?after=${last.current}`)
      setEnabled(r.enabled); setErr(null)
      if (r.events.length) {
        last.current = r.events[r.events.length - 1].seq
        setEvents(e => [...r.events.slice().reverse(), ...e].slice(0, 300))
      }
    } catch { setErr("Can't reach the server right now. It may be waking up; retrying.") }
  }, [])

  React.useEffect(() => {
    poll()
    if (!live) return
    const i = setInterval(poll, 2500)
    return () => clearInterval(i)
  }, [poll, live])

  const accepted = events.filter(e => e.result !== "rejected").length
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <SectionTitle eyebrow="Backend" title="Server log">
          Every request the complaint server handled, with each check in its pipeline: schema, ring hash, round, key images, LSAG verification, hash chain.
          Your browser's own steps are under “Under the hood”.
        </SectionTitle>
        <Button variant="secondary" onClick={() => setLive(!live)} aria-pressed={live}>
          {live ? <><Pause className="size-4" aria-hidden /> Pause</> : <><Play className="size-4" aria-hidden /> Resume live</>}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="py-4"><p className="text-sm text-muted-foreground">Events shown</p><p className="tabular font-display text-3xl font-semibold">{events.length}</p></Card>
        <Card className="py-4"><p className="text-sm text-muted-foreground">Accepted</p><p className="tabular font-display text-3xl font-semibold text-emerald-300">{accepted}</p></Card>
        <Card className="py-4"><p className="text-sm text-muted-foreground">Rejected (attacks / duplicates)</p><p className="tabular font-display text-3xl font-semibold text-red-300">{events.length - accepted}</p></Card>
      </div>

      {err && <Notice tone="warn" focus={false}>{err}</Notice>}
      {enabled === false && <Notice tone="info" title="Server log is switched off">It runs in DEMO_MODE, or with SERVER_LOG=1 on the complaint server.</Notice>}
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <span aria-hidden className={cn("size-2 rounded-full", live ? "animate-pulse bg-emerald-400" : "bg-white/30")} />
        {live ? "Live: refreshes every 2.5 s" : "Paused"} · {s.config?.demo ? "demo mode" : "production"} · nothing here identifies a student
      </p>

      {enabled && events.length === 0 && (
        <Card className="flex items-center gap-3 text-muted-foreground"><Activity className="size-5" aria-hidden /> Waiting for requests. Join, file or endorse a complaint in another tab and watch it appear here.</Card>
      )}

      <ol className="space-y-3" aria-label="Server events, newest first">
        {events.map(e => (
          <li key={e.seq}>
            <Card className={cn("space-y-3 py-4", e.result === "rejected" && "border-red-500/40")}>
              <div className="flex flex-wrap items-center gap-2">
                <Server className="size-4 text-accent-bright" aria-hidden />
                <span className="font-mono text-xs text-muted-foreground">#{e.seq}</span>
                <h2 className="font-sans text-base font-semibold tracking-normal">{e.kind}</h2>
                {e.ref && <span className="font-mono text-xs text-accent-bright">{e.ref}</span>}
                <span className="ml-auto flex items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">{e.day}</span>
                  <Badge tone={e.result === "rejected" ? "danger" : "ok"}>{e.result}{e.code ? `: ${e.code}` : ""}</Badge>
                </span>
              </div>
              <ol className="grid gap-1.5 text-sm md:grid-cols-2">
                {e.steps.map((st, i) => (
                  <li key={i} className="flex gap-2">
                    {st.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-300" aria-label="passed" /> : <CircleX className="mt-0.5 size-4 shrink-0 text-red-400" aria-label="failed" />}
                    <span><span className="font-semibold">{st.step}</span>{st.detail && <span className="text-muted-foreground"> · <span className="mono-wrap font-mono text-xs">{st.detail}</span></span>}</span>
                  </li>))}
              </ol>
            </Card>
          </li>))}
      </ol>
    </div>
  )
}
