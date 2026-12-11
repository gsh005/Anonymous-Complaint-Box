import * as React from "react"
import { NavLink, Route, Routes, useLocation } from "react-router-dom"
import { AnimatePresence, motion } from "motion/react"
import { Cpu, KeyRound, Lock, Menu, ShieldCheck, X } from "lucide-react"
import { cn, short } from "@/lib/utils"
import { useSession } from "@/lib/session"
import { useI18n, LANGS, type Lang } from "@/lib/i18n"
import { TracePanel } from "@/components/TracePanel"
import Home from "@/pages/Home"
import Register from "@/pages/Register"
import Unlock from "@/pages/Unlock"
import Submit from "@/pages/Submit"
import BoardPage from "@/pages/Board"
import ComplaintPage from "@/pages/Complaint"
import Verify from "@/pages/Verify"
import Help from "@/pages/Help"
import How from "@/pages/How"
import Committee from "@/pages/Committee"

const NAV = [
  { to: "/board", key: "nav.board" },
  { to: "/submit", key: "nav.submit" },
  { to: "/how", key: "nav.how" },
  { to: "/verify", key: "nav.verify" },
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
      <NavLink to="/unlock" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border-strong px-3 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <KeyRound className="size-4" /> {t("nav.open_key")}
      </NavLink>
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
  const committee = loc.pathname.startsWith("/committee")

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-black">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
          <NavLink to="/" className="flex items-center gap-2.5 font-display text-[17px] font-semibold">
            <span className="grid size-9 place-items-center rounded-xl border border-accent/40 bg-accent/15">
              <img src="/static/favicon.svg" alt="" className="size-6" />
            </span>
            <span className="hidden sm:inline">{t("app.name")}</span>
          </NavLink>
          <nav aria-label="Main" className="ml-4 hidden items-center gap-1 lg:flex">
            {NAV.map(n => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => cn("rounded-lg px-3 py-2 text-[15px] font-semibold transition-colors",
                isActive ? "text-accent-bright bg-white/5" : "text-muted-foreground hover:text-foreground")}>{t(n.key)}</NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <LangSwitch className="hidden md:inline-flex" />
            {!committee && <KeyPill />}
            <button type="button" className="grid size-10 place-items-center rounded-xl border border-border-strong lg:hidden" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label="Menu">
              {menu ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>
        <AnimatePresence>
          {menu && (
            <motion.nav initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-t border-border lg:hidden">
              <div className="mx-auto flex max-w-6xl flex-col gap-1 p-3">
                {NAV.map(n => <NavLink key={n.to} to={n.to} className="rounded-lg px-3 py-3 font-semibold text-muted-foreground hover:bg-white/5 hover:text-foreground">{t(n.key)}</NavLink>)}
                <NavLink to="/committee" className="rounded-lg px-3 py-3 font-semibold text-muted-foreground hover:bg-white/5">{t("nav.committee")}</NavLink>
                <LangSwitch className="mt-2 self-start md:hidden" />
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      <main id="main" className="mx-auto max-w-6xl px-4 pb-28 pt-8 sm:pt-12">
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
          <Route path="*" element={<Home />} />
        </Routes>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted-foreground">
          <span>{t("footer.privacy")}</span>
          <NavLink to="/committee" className="hover:text-foreground">{t("nav.committee")}</NavLink>
          <NavLink to="/help" className="hover:text-foreground">{t("nav.help")}</NavLink>
          {s.config?.demo && <span className="rounded-md border border-amber-400/40 px-2 py-0.5 text-amber-300">DEMO MODE · ring ≥ {s.config.min_ring_size} · day {s.config.today}</span>}
        </div>
      </footer>

      <button type="button" onClick={() => s.setTraceOpen(true)}
        className="fixed bottom-5 right-5 z-30 inline-flex min-h-12 items-center gap-2 rounded-2xl border border-accent/50 bg-surface/95 px-4 font-semibold text-accent-bright shadow-[0_0_30px_-8px_rgb(34_211_238/0.7)] backdrop-blur hover:bg-card">
        <Cpu className="size-5" /> {t("trace.button")}
        {s.traces.length > 0 && <span className="grid min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs text-black">{s.traces.length}</span>}
      </button>
      <TracePanel />
    </div>
  )
}
