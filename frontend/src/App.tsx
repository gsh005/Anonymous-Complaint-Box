import * as React from "react"
import { NavLink, Route, Routes, useLocation } from "react-router-dom"
import { AnimatePresence, motion } from "motion/react"
import { Cpu, KeyRound, Lock, Menu, ShieldCheck, X } from "lucide-react"
import { cn, short } from "@/lib/utils"
import { useSession } from "@/lib/session"
import { useI18n, LANGS, type Lang } from "@/lib/i18n"
import { TracePanel } from "@/components/TracePanel"
import { MotionConfig } from "motion/react"
import { Skeleton } from "@/components/ui"
import { warmUp } from "@/lib/py"
import Home from "@/pages/Home"

// Route-level code splitting (performance: bundle-splitting / lazy-loading)
const Register = React.lazy(() => import("@/pages/Register"))
const Unlock = React.lazy(() => import("@/pages/Unlock"))
const Submit = React.lazy(() => import("@/pages/Submit"))
const BoardPage = React.lazy(() => import("@/pages/Board"))
const ComplaintPage = React.lazy(() => import("@/pages/Complaint"))
const Verify = React.lazy(() => import("@/pages/Verify"))
const Help = React.lazy(() => import("@/pages/Help"))
const How = React.lazy(() => import("@/pages/How"))
const Committee = React.lazy(() => import("@/pages/Committee"))
const Logs = React.lazy(() => import("@/pages/Logs"))

const TITLES: Record<string, string> = {
  "/": "Speak up without giving your name", "/register": "Join", "/unlock": "Open your key", "/submit": "File a complaint",
  "/board": "Public board", "/mine": "Filed by me", "/verify": "Verify the log", "/help": "Get help", "/how": "Under the hood", "/committee": "Committee", "/logs": "Server log",
}

function PageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading page">
      <Skeleton className="h-4 w-32" /><Skeleton className="h-10 w-2/3" /><Skeleton className="h-5 w-1/2" />
      <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-44" /><Skeleton className="h-44" /></div>
    </div>
  )
}

export function CryptoStatus({ className }: { className?: string }) {
  const s = useSession()
  const label = { idle: "Crypto engine idle", loading: "Preparing crypto engine…", ready: "Crypto engine ready", error: "Crypto engine failed to load" }[s.pyState]
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs", className)} role="status" title="Python crypto (Pyodide) running in this tab">
      <span aria-hidden className={cn("size-2 rounded-full", s.pyState === "ready" ? "bg-emerald-400" : s.pyState === "error" ? "bg-red-400" : "animate-pulse bg-amber-300")} />
      {label}
    </span>
  )
}

const NAV = [
  { to: "/board", key: "nav.board" },
  { to: "/submit", key: "nav.submit" },
  { to: "/how", key: "nav.how" },
  { to: "/verify", key: "nav.verify" },
  { to: "/logs", key: "nav.logs" },
  { to: "/help", key: "nav.help" },
]

export function LangSwitch({ className }: { className?: string }) {
  const { lang, setLang } = useI18n()
  return (
    <div role="group" aria-label="Language" className={cn("inline-flex rounded-xl border border-border-strong bg-muted p-0.5", className)}>
      {LANGS.map(l => (
        <button key={l.code} type="button" onClick={() => setLang(l.code as Lang)} aria-pressed={lang === l.code}
          className={cn("min-h-9 rounded-lg px-2.5 text-sm font-semibold transition-colors",
            lang === l.code ? "bg-card-2 text-accent-bright" : "text-muted-foreground hover:text-foreground")}>
          {l.label}
        </button>
      ))}
    </div>
  )
}

function KeyPill() {
  const s = useSession()
  const { t } = useI18n()
  if (!s.publicKey)
    return (
      <div className="flex items-center gap-2">
        <NavLink to="/unlock" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-strong px-3 text-sm font-semibold text-muted-foreground transition-colors duration-150 hover:text-foreground">
          <KeyRound className="size-4" aria-hidden /> <span className="hidden whitespace-nowrap sm:inline">{t("nav.open_key")}</span><span className="sm:hidden">{t("nav.key_short")}</span>
        </NavLink>
      </div>
    )
  return (
    <div className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/40 bg-emerald-400/10 pl-3 text-sm">
      <ShieldCheck className="size-4 text-emerald-300" aria-hidden />
      <span className="font-mono text-xs text-emerald-200" title={s.publicKey}>{short(s.publicKey, 5)}</span>
      <button type="button" onClick={() => s.lock()} className="ml-1 inline-flex min-h-10 items-center gap-1 rounded-r-xl px-2.5 font-semibold text-emerald-100 hover:bg-emerald-400/15" aria-label={t("nav.lock")}>
        <Lock className="size-4" /> <span className="hidden sm:inline">{t("nav.lock")}</span>
      </button>
    </div>
  )
}

export default function App() {
  const s = useSession()
  const { t } = useI18n()
  const loc = useLocation()
  const [menu, setMenu] = React.useState(false)
  React.useEffect(() => { setMenu(false); window.scrollTo({ top: 0 }) }, [loc.pathname])
  React.useEffect(() => {
    if (!menu) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false)
    document.addEventListener("keydown", onKey); return () => document.removeEventListener("keydown", onKey)
  }, [menu])
  const committee = loc.pathname.startsWith("/committee")
  const first = React.useRef(true)
  const [announce, setAnnounce] = React.useState("")

  // Warm the Pyodide engine when the browser is idle so signing feels instant later (progressive-loading)
  React.useEffect(() => {
    const start = () => { s.setPyState("loading"); warmUp().then(() => s.setPyState("ready")).catch(() => s.setPyState("error")) }
    const w = window as any
    const id = w.requestIdleCallback ? w.requestIdleCallback(start, { timeout: 4000 }) : setTimeout(start, 1500)
    return () => (w.cancelIdleCallback ? w.cancelIdleCallback(id) : clearTimeout(id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Title + focus on route change (navigation: deep-linking, focus-on-route-change)
  React.useEffect(() => {
    const key = loc.pathname.startsWith("/complaint/") ? "Complaint" : TITLES[loc.pathname] ?? "Campus Complaint Box"
    document.title = `${key} · Campus Complaint Box`
    if (first.current) { first.current = false; return }
    setAnnounce(key)
    requestAnimationFrame(() => document.getElementById("main")?.focus({ preventScroll: true }))
  }, [loc.pathname])

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-dvh">
      <p className="sr-only" aria-live="polite" aria-atomic="true">{announce}</p>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-black">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur-xl">
        <div className={cn("mx-auto flex h-16 items-center gap-4 px-4", committee ? "max-w-[1400px]" : "max-w-6xl")}>
          <NavLink to="/" aria-label="Campus Complaint Box, home" className="flex min-h-11 items-center gap-2.5 font-display text-[17px] font-semibold">
            <span className="grid size-9 place-items-center rounded-xl border border-accent/40 bg-accent/15">
              <img src="/static/favicon.svg" alt="" className="size-6" />
            </span>
            <span className="hidden whitespace-nowrap sm:inline">{t("app.name")}</span>
          </NavLink>
          <nav aria-label="Main" className="ml-2 hidden items-center gap-0.5 xl:flex">
            {NAV.map(n => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => cn("whitespace-nowrap rounded-lg px-3 py-2.5 text-[15px] font-semibold transition-colors duration-150",
                isActive ? "text-accent-bright bg-white/5" : "text-muted-foreground hover:text-foreground")}>{t(n.key)}</NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <LangSwitch className="hidden xl:inline-flex" />
            {!committee && <KeyPill />}
            <button type="button" className="grid size-11 place-items-center rounded-xl border border-border-strong xl:hidden" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-controls="mobile-nav" aria-label={menu ? "Close menu" : "Open menu"}>
              {menu ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
            </button>
          </div>
        </div>
        <AnimatePresence>
          {menu && (
            <motion.nav id="mobile-nav" aria-label="Mobile" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-t border-border xl:hidden">
              <div className="mx-auto flex max-w-6xl flex-col gap-1 p-3">
                {NAV.map(n => <NavLink key={n.to} to={n.to} className="rounded-lg px-3 py-3 font-semibold text-muted-foreground hover:bg-white/5 hover:text-foreground">{t(n.key)}</NavLink>)}
                <NavLink to="/committee" className="rounded-lg px-3 py-3 font-semibold text-muted-foreground hover:bg-white/5">{t("nav.committee")}</NavLink>
                <LangSwitch className="mt-2 self-start" />
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      {s.backend !== "up" && (
        <div role="status" className={cn("border-b px-4 py-2 text-center text-sm", s.backend === "waking" ? "border-amber-400/40 bg-amber-400/10 text-amber-200" : "border-border bg-muted text-muted-foreground")}>
          {s.backend === "waking" ? t("app.waking") : t("app.connecting")}
        </div>
      )}
      <main id="main" tabIndex={-1} className={cn("mx-auto px-4 pb-28 pt-8 outline-none sm:pt-12", committee ? "max-w-[1400px]" : "max-w-6xl")}>
        <React.Suspense fallback={<PageSkeleton />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/register" element={<Register />} />
          <Route path="/unlock" element={<Unlock />} />
          <Route path="/submit" element={<Submit />} />
          <Route path="/board" element={<BoardPage />} />
          <Route path="/mine" element={<BoardPage mine />} />
          <Route path="/complaint/:id" element={<ComplaintPage />} />
          <Route path="/verify" element={<Verify />} />
          <Route path="/help" element={<Help />} />
          <Route path="/how" element={<How />} />
          <Route path="/committee" element={<Committee />} />
          <Route path="/logs" element={<Logs />} />
          <Route path="*" element={<Home />} />
        </Routes>
        </React.Suspense>
      </main>

      <footer className="border-t border-border">
        <div className={cn("mx-auto flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted-foreground", committee ? "max-w-[1400px]" : "max-w-6xl")}>
          <span>{t("footer.privacy")}</span>
          <NavLink to="/committee" className="hover:text-foreground">{t("nav.committee")}</NavLink>
          <NavLink to="/help" className="hover:text-foreground">{t("nav.help")}</NavLink>
          <CryptoStatus />
          {s.config?.demo && <span className="rounded-md border border-amber-400/40 px-2 py-0.5 text-amber-300">DEMO MODE · ring ≥ {s.config.min_ring_size} · day {s.config.today}</span>}
        </div>
      </footer>

      <button type="button" onClick={() => s.setTraceOpen(true)}
        className="fixed bottom-5 right-5 z-30 inline-flex min-h-12 items-center gap-2 rounded-2xl border border-accent/50 bg-surface/95 px-4 font-semibold text-accent-bright shadow-[0_0_30px_-8px_rgb(34_211_238/0.7)] backdrop-blur hover:bg-card">
        <Cpu className="size-5" aria-hidden /> {t("trace.button")}
        {s.traces.length > 0 && <span className="grid min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs text-black tabular" aria-label={`${s.traces.length} steps recorded`}>{s.traces.length}</span>}
      </button>
      <TracePanel />
    </div>
    </MotionConfig>
  )
}
