import * as React from "react"
import { get, type Config, type TraceStep } from "./api"
import { py } from "./py"

export type TraceGroup = { id: number; title: string; at: string; steps: TraceStep[] }

type Session = {
  config: Config | null
  publicKey: string | null
  pending: { token: string; token_sig: string } | null
  setUnlocked: (pk: string | null, pending?: { token: string; token_sig: string } | null) => void
  lock: () => Promise<void>
  traces: TraceGroup[]
  addTrace: (title: string, steps: TraceStep[]) => void
  traceOpen: boolean
  setTraceOpen: (v: boolean) => void
  pyState: "idle" | "loading" | "ready" | "error"
  setPyState: (s: "idle" | "loading" | "ready" | "error") => void
  refreshConfig: () => Promise<void>
  backend: "connecting" | "waking" | "up"
}

const Ctx = React.createContext<Session>(null as unknown as Session)
let traceSeq = 0

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = React.useState<Config | null>(null)
  const [publicKey, setPk] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState<Session["pending"]>(null)
  const [traces, setTraces] = React.useState<TraceGroup[]>([])
  const [traceOpen, setTraceOpen] = React.useState(false)
  const [pyState, setPyState] = React.useState<Session["pyState"]>("idle")

  const [backend, setBackend] = React.useState<Session["backend"]>("connecting")
  const refreshConfig = React.useCallback(async () => { setConfig(await get<Config>("/api/config")); setBackend("up") }, [])
  // Free hosting sleeps when idle: keep retrying and say so instead of failing silently
  React.useEffect(() => {
    let stop = false, tries = 0
    const go = async () => {
      while (!stop) {
        try { await refreshConfig(); return } catch { if (++tries >= 1) setBackend("waking") }
        await new Promise(r => setTimeout(r, 4000))
      }
    }
    go()
    return () => { stop = true }
  }, [refreshConfig])

  const value: Session = {
    config, publicKey, pending, traces, traceOpen, setTraceOpen, pyState, setPyState, refreshConfig, backend,
    setUnlocked: (pk, p = null) => { setPk(pk); setPending(p) },
    lock: async () => { await py("lock"); setPk(null); setPending(null) },
    addTrace: (title, steps) => setTraces(t => [{ id: ++traceSeq, title, at: new Date().toLocaleTimeString(), steps }, ...t].slice(0, 40)),
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useSession = () => React.useContext(Ctx)
