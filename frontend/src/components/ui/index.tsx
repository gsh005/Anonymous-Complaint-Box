// shadcn/ui-style primitives (the base layer 21st.dev components build on), written for this app.
import * as React from "react"
import { createPortal } from "react-dom"
import { cva, type VariantProps } from "class-variance-authority"
import { Check, Copy, Eye, EyeOff, Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-50 min-h-11 select-none touch-manipulation enabled:active:scale-[0.98]",
  {
    variants: {
      variant: {
        default: "bg-accent text-on-accent hover:bg-accent-bright shadow-[0_0_24px_-6px_rgb(34_211_238/0.6)]",
        secondary: "bg-card-2 text-foreground border border-border-strong hover:bg-secondary",
        ghost: "text-muted-foreground hover:text-foreground hover:bg-white/5",
        outline: "border border-border-strong text-foreground hover:border-accent-bright hover:text-accent-bright",
        destructive: "bg-destructive text-white hover:bg-red-500",
      },
      size: { default: "px-5 py-2.5 text-[15px]", sm: "px-3 py-1.5 text-sm min-h-9", lg: "px-7 py-3.5 text-base", icon: "size-11" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
)

export function Button({ className, variant, size, loading, children, ...props }:
  React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { loading?: boolean }) {
  return (
    <button className={cn(buttonVariants({ variant, size }), className)} disabled={loading || props.disabled} {...props}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

export function Card({ className, ...p }: React.ComponentProps<"div">) {
  return <div className={cn("relative rounded-2xl border border-border bg-card/80 backdrop-blur-sm p-5 sm:p-6", className)} {...p} />
}

export function Badge({ className, tone = "default", ...p }: React.ComponentProps<"span"> & { tone?: string }) {
  const tones: Record<string, string> = {
    default: "bg-white/5 text-muted-foreground border-border-strong",
    accent: "bg-accent/15 text-accent-bright border-accent/40",
    pending: "bg-st-pending/10 text-st-pending border-st-pending/40",
    actionable: "bg-st-actionable/10 text-st-actionable border-st-actionable/40",
    under_investigation: "bg-st-investigation/10 text-st-investigation border-st-investigation/40",
    closed_upheld: "bg-st-upheld/10 text-st-upheld border-st-upheld/40",
    closed_not_upheld: "bg-st-closed/10 text-st-closed border-st-closed/40",
    escrowed: "bg-st-escrowed/10 text-st-escrowed border-st-escrowed/40",
    danger: "bg-red-500/10 text-red-300 border-red-500/40",
    ok: "bg-st-actionable/10 text-st-actionable border-st-actionable/40",
  }
  return <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold", tones[tone] ?? tones.default, className)} {...p} />
}

const field = "w-full rounded-xl border border-border-strong bg-muted px-4 py-3 text-[16px] text-foreground placeholder:text-muted-foreground/70 transition-colors focus:border-accent-bright focus:outline-none"
export const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(({ className, ...p }, ref) =>
  <input ref={ref} className={cn(field, className)} {...p} />)
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(({ className, ...p }, ref) =>
  <textarea ref={ref} className={cn(field, "min-h-36 resize-y leading-relaxed", className)} {...p} />)
export function Select({ className, ...p }: React.ComponentProps<"select">) {
  return <select className={cn(field, "appearance-none", className)} {...p} />
}

export function Label({ className, hint, children, ...p }: React.ComponentProps<"label"> & { hint?: React.ReactNode }) {
  return (
    <label className={cn("block space-y-1.5", className)} {...p}>
      {children}
      {hint && <span className="block text-sm text-muted-foreground">{hint}</span>}
    </label>
  )
}

export function Switch({ checked, onChange, label, description, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; id: string }) {
  return (
    <div className="flex items-start gap-3">
      <button id={id} type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={cn("relative mt-0.5 h-7 w-12 shrink-0 rounded-full border transition-colors duration-200",
          checked ? "bg-accent border-accent-bright" : "bg-muted border-border-strong")}>
        <span className={cn("absolute top-0.5 left-0.5 size-5.5 rounded-full bg-white shadow transition-transform duration-200", checked && "translate-x-5")} />
        <span className="sr-only">{label}</span>
      </button>
      <label htmlFor={id} className="text-sm leading-snug">
        <span className="font-semibold text-foreground">{label}</span>
        {description && <span className="block text-muted-foreground">{description}</span>}
      </label>
    </div>
  )
}

export function Mono({ value, className, copy = true, label }: { value: string; className?: string; copy?: boolean; label?: string }) {
  const [done, setDone] = React.useState(false)
  return (
    <span className={cn("group inline-flex max-w-full items-start gap-1.5 rounded-lg bg-black/30 px-2 py-1 font-mono text-[12.5px] text-accent-bright", className)}>
      <span className="mono-wrap">{value}</span>
      {copy && (
        <button type="button" aria-label={`Copy ${label ?? "value"}`} className="-my-1 -mr-1.5 grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-white/10 hover:text-foreground"
          onClick={() => { navigator.clipboard?.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500) }}>
          {done ? <Check className="size-3.5 text-emerald-300" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          <span className="sr-only" aria-live="polite">{done ? "Copied" : ""}</span>
        </button>
      )}
    </span>
  )
}

export function Notice({ tone = "info", title, children, className, icon, focus }: { tone?: "info" | "warn" | "danger" | "ok"; title?: React.ReactNode; children?: React.ReactNode; className?: string; icon?: React.ReactNode; focus?: boolean }) {
  const ref = React.useRef<HTMLDivElement>(null)
  const take = focus ?? tone === "danger"
  React.useEffect(() => { if (take) ref.current?.focus({ preventScroll: false }) }, [take, children, title])
  const t = {
    info: "border-accent/40 bg-accent/10",
    warn: "border-amber-400/40 bg-amber-400/10",
    danger: "border-red-500/50 bg-red-500/10",
    ok: "border-emerald-400/40 bg-emerald-400/10",
  }[tone]
  return (
    <div ref={ref} tabIndex={take ? -1 : undefined} role={tone === "danger" ? "alert" : "status"} className={cn("flex gap-3 rounded-xl border p-4 text-[15px] scroll-mt-24", t, className)}>
      {icon && <span className="mt-0.5 shrink-0" aria-hidden>{icon}</span>}
      <div className="space-y-1">{title && <p className="font-semibold">{title}</p>}{children && <div className="text-foreground/85">{children}</div>}</div>
    </div>
  )
}

export function SectionTitle({ eyebrow, title, children }: { eyebrow?: string; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="space-y-2">
      {eyebrow && <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent-bright">{eyebrow}</p>}
      <h1 className="text-3xl font-semibold sm:text-4xl">{title}</h1>
      {children && <p className="max-w-2xl text-muted-foreground">{children}</p>}
    </div>
  )
}

// Labelled input with persistent helper text and an inline error tied by aria-describedby (forms: error-placement).
export function Field({ id, label, hint, error, children }: { id: string; label: React.ReactNode; hint?: React.ReactNode; error?: string | null; children: React.ReactElement<any> }) {
  const desc = [hint ? `${id}-hint` : null, error ? `${id}-err` : null].filter(Boolean).join(" ") || undefined
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block font-semibold">{label}</label>
      {React.cloneElement(children, { id, "aria-describedby": desc, "aria-invalid": error ? true : undefined,
        className: cn(children.props.className, error && "border-red-400 focus:border-red-300") })}
      {hint && <p id={`${id}-hint`} className="text-sm text-muted-foreground">{hint}</p>}
      {error && <p id={`${id}-err`} className="text-sm font-semibold text-red-300" role="alert">{error}</p>}
    </div>
  )
}

// Password input with a show/hide toggle (forms: password-toggle). Paste is never blocked.
export const PasswordInput = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(({ className, ...p }, ref) => {
  const [show, setShow] = React.useState(false)
  return (
    <div className="relative">
      <input ref={ref} type={show ? "text" : "password"} className={cn(field, "pr-14", className)} {...p} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}
        className="absolute inset-y-0 right-1 my-auto grid size-11 place-items-center rounded-lg text-muted-foreground hover:text-foreground">
        {show ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
      </button>
    </div>
  )
})

// Accessible modal (forms: dialog-focus): focus moves in, Tab stays inside, Escape closes, focus returns to the opener.
export function useDialogFocus(open: boolean, onClose: () => void) {
  const ref = React.useRef<HTMLDivElement>(null)
  const closeRef = React.useRef(onClose)
  closeRef.current = onClose
  React.useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    const sel = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    const t = setTimeout(() => (ref.current?.querySelector<HTMLElement>("[data-autofocus]") ?? ref.current?.querySelector<HTMLElement>(sel))?.focus(), 30)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); closeRef.current() }
      if (e.key !== "Tab" || !ref.current) return
      const els = [...ref.current.querySelectorAll<HTMLElement>(sel)].filter(el => !el.hasAttribute("disabled"))
      if (!els.length) return
      const first = els[0], last = els[els.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    return () => { clearTimeout(t); document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; opener?.focus?.() }
  }, [open])
  return ref
}

export function ConfirmDialog({ open, title, body, confirm, tone = "default", onConfirm, onClose }:
  { open: boolean; title: string; body: React.ReactNode; confirm: string; tone?: "default" | "destructive"; onConfirm: () => void; onClose: () => void }) {
  const ref = useDialogFocus(open, onClose)
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div ref={ref} role="alertdialog" aria-modal="true" aria-labelledby="cd-title" aria-describedby="cd-body" onClick={e => e.stopPropagation()}
        className="w-full max-w-md space-y-4 rounded-2xl border border-border-strong bg-surface p-6 shadow-2xl">
        <h2 id="cd-title" className="text-xl font-semibold">{title}</h2>
        <div id="cd-body" className="text-muted-foreground">{body}</div>
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose} data-autofocus>Cancel</Button>
          <Button variant={tone === "destructive" ? "destructive" : "default"} onClick={() => { onConfirm(); onClose() }}>{confirm}</Button>
        </div>
      </div>
    </div>, document.body)
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-xl bg-white/[0.06]", className)} />
}
