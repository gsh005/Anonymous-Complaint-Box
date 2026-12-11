import * as React from "react"
import { motion } from "motion/react"
import { CircleCheck, CircleX, Play, ShieldQuestion } from "lucide-react"
import { Button, Card, Mono, Notice, SectionTitle } from "@/components/ui"
import { explain, get, type Board } from "@/lib/api"
import { py } from "@/lib/py"
import { useSession } from "@/lib/session"
import { useI18n } from "@/lib/i18n"
import { cn, short } from "@/lib/utils"

type Entry = { seq: number; kind: string; complaint_id: string; payload_hash: string; signature_hash: string; day: string; hash: string }

export default function Verify() {
  const s = useSession()
  const { t } = useI18n()
  const [entries, setEntries] = React.useState<Entry[]>([])
  const [res, setRes] = React.useState<{ ok: boolean; bad_index: number | null; length: number; head: string; published: string; sealed: number } | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState<string | null>(null)

  async function run() {
    setBusy(true); setErr(null); setRes(null)
    try {
      const [chain, board] = await Promise.all([get<Entry[]>("/api/chain"), get<Board>("/api/board")])
      setEntries(chain)
      const records: Record<string, unknown> = {}
      for (const it of board.items) records[it.id] = it.record
      const r = await py("verifyChain", { entries: chain, records })
      const sealed = chain.filter(e => e.kind === "complaint" && !records[e.complaint_id]).length
      setRes({ ...r, published: board.head_hash, sealed })
      s.addTrace("Chain re-checked in this browser", [
        { step: "Download every chain entry and every public record", detail: "From /api/chain and /api/board.", value: `${chain.length} entries` },
        { step: "Recompute each hash", detail: "hash_i = SHA-256(hash_{i-1} ‖ canonical_json(entry_i)), starting from 64 zeros. Same chain.py as the server, running in Pyodide.", value: r.head },
        { step: "Check each complaint's payload hash", detail: "SHA-256(canonical_json(record)) must equal the payload_hash stored in its entry, so editing a record breaks the chain.", value: r.ok ? "all match" : `first bad entry #${r.bad_index}` },
        { step: "Compare with the head hash published on the board", detail: "If someone deleted or reordered entries, the head would differ.", value: board.head_hash },
      ])
    } catch (e) { setErr(explain(e)) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-8">
      <SectionTitle eyebrow={t("verify.eyebrow")} title={t("verify.title")}>{t("verify.lead")}</SectionTitle>
      <Button size="lg" onClick={run} loading={busy}><Play className="size-4" /> {t("verify.run")}</Button>
      {err && <Notice tone="danger">{err}</Notice>}
      {res && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <Notice tone={res.ok && res.head === res.published ? "ok" : "danger"}
            icon={res.ok ? <CircleCheck className="size-6 text-emerald-300" /> : <CircleX className="size-6 text-red-400" />}
            title={res.ok ? (res.head === res.published ? t("verify.ok", { n: res.length }) : t("verify.head_diff")) : t("verify.bad", { i: res.bad_index ?? "?" })}>
            <div className="mt-2 space-y-1 text-sm">
              <p>{t("verify.computed")} <Mono value={res.head} /></p>
              <p>{t("verify.published")} <Mono value={res.published} /></p>
              {res.sealed > 0 && <p className="flex items-center gap-1.5 text-muted-foreground"><ShieldQuestion className="size-4" /> {t("verify.sealed", { n: res.sealed })}</p>}
            </div>
          </Notice>
        </motion.div>
      )}
      {entries.length > 0 && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-border text-muted-foreground">
              <tr>{["#", "kind", "complaint", "day", "payload hash", "entry hash"].map(h => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {entries.map(e => {
                const bad = res && !res.ok && res.bad_index === e.seq
                const after = res && !res.ok && res.bad_index !== null && e.seq > res.bad_index
                return (
                  <tr key={e.seq} className={cn("border-b border-border/60 font-mono", bad && "bg-red-500/15", after && "opacity-50")}>
                    <td className="px-4 py-2.5">{res ? (bad ? <CircleX className="size-4 text-red-400" /> : after ? "·" : <CircleCheck className="size-4 text-emerald-300" />) : e.seq}</td>
                    <td className="px-4 py-2.5">{e.kind}</td>
                    <td className="px-4 py-2.5">{short(e.complaint_id, 6)}</td>
                    <td className="px-4 py-2.5">{e.day}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{short(e.payload_hash, 6)}</td>
                    <td className="px-4 py-2.5 text-accent-bright">{short(e.hash, 8)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
