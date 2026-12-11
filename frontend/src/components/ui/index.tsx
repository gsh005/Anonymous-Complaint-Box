// shadcn/ui-style primitives (the base layer 21st.dev components build on), written for this app.
import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Check, Copy, Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-all duration-200 disabled:pointer-events-none disabled:opacity-50 min-h-11 select-none active:scale-[0.98]",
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
        <button type="button" aria-label={`Copy ${label ?? "value"}`} className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
          onClick={() => { navigator.clipboard?.writeText(value); setDone(true); setTimeout(() => setDone(false), 1200) }}>
          {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        </button>
      )}
    </span>
  )
}

export function Notice({ tone = "info", title, children, className, icon }: { tone?: "info" | "warn" | "danger" | "ok"; title?: React.ReactNode; children?: React.ReactNode; className?: string; icon?: React.ReactNode }) {
  const t = {
    info: "border-accent/40 bg-accent/10",
    warn: "border-amber-400/40 bg-amber-400/10",
    danger: "border-red-500/50 bg-red-500/10",
    ok: "border-emerald-400/40 bg-emerald-400/10",
  }[tone]
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("flex gap-3 rounded-xl border p-4 text-[15px]", t, className)}>
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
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
