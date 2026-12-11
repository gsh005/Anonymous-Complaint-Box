// HTTP API (spec 5.7). The complaint server is same-origin and never sets cookies.
// The desk is a separate server; only it uses a (same-site) login cookie.

export class ApiError extends Error {
  code: string
  constructor(code: string, detail: string) {
    super(detail || code)
    this.code = code
  }
}

async function handle(r: Response) {
  const data = await r.json().catch(() => ({ error: "bad_response", detail: `HTTP ${r.status}` }))
  if (!r.ok || (data && typeof data === "object" && "error" in data && !Array.isArray(data))) throw new ApiError(data.error, data.detail)
  return data
}

export const get = <T = any>(path: string, headers?: HeadersInit): Promise<T> =>
  fetch(path, { headers, credentials: "omit", cache: "no-store" }).then(handle)

export const post = <T = any>(path: string, body: unknown, headers?: HeadersInit): Promise<T> =>
  fetch(path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), credentials: "omit" }).then(handle)

export const desk = {
  post: <T = any>(base: string, path: string, body: unknown): Promise<T> =>
    fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "include" }).then(handle),
  get: <T = any>(base: string, path: string): Promise<T> => fetch(base + path, { credentials: "include" }).then(handle),
}

export type Config = {
  min_ring_size: number; endorsement_k: number; waiting_days: number; escrow_release: number; max_text: number
  demo: boolean; committee_pub: string; desk_url: string; today: string; round_id: string; semester: string
  categories: string[]; roles: string[]; places: string[]; when: string[]; witnesses: string[]; langs: string[]
  speech_models: string[]
}

export type Record_ = {
  version: 1; ring_id: string; round_id: string; semester: string; target_id: string; category: string; role: string
  when: string | null; where: string | null; witnesses: string | null; text: string; lang: string
  committee_only: { eph: string; nonce: string; ct: string } | null; evidence_hash: string | null; escrow: boolean
  timestamp_day: string; nonce: string
}

export type Item = {
  id: string; status: string; endorsements: number; filed_day: string; chain_seq: number; author_image: string
  followups: number; record: Record_
  followup_list?: { q_id: string; question: string; day: string; answers: { text: string; day: string }[] }[]
}

export type Board = {
  items: Item[]; head_hash: string; ring_hashes: Record<string, string>; ring_sizes: Record<string, number>
  chain_ok: boolean; chain_bad_index: number | null; chain_length: number; sealed: number; today: string
}

export type TraceStep = { step: string; detail: string; value: string }

export const errorText: Record<string, string> = {
  bad_login: "Wrong USN or college password. Demo accounts: USN001–USN030, password “demo”.",
  already_issued: "This USN has already received its one token. If you lost your key file, ask the desk to retire the old token.",
  login_required: "Sign in at the desk first.",
  duplicate_round: "You have already filed a complaint this month (one per student per round).",
  duplicate_target: "You have already reported this person this semester.",
  duplicate_endorsement: "You already agreed with this complaint, or it is your own.",
  ring_too_small: "Not enough students have joined yet for a safe crowd to hide in.",
  ring_mismatch: "The ring changed while you were signing. Try again.",
  bad_signature: "The signature did not verify.",
  replay: "This exact complaint was already received.",
  token_used: "This token was already used to join.",
  key_exists: "This key is already in the ring.",
  rate_limited: "Too many requests. Wait a minute and try again.",
  not_author: "Only the author can answer this question.",
  needs_corroboration: "An unendorsed complaint without verified evidence cannot be upheld on its own.",
  committee_auth: "Wrong committee password.",
  stale: "Your device date looks wrong. Check the clock and try again.",
  wrong_round: "The round changed. Reload and try again.",
}

export const explain = (e: unknown) => {
  if (e instanceof ApiError) return errorText[e.code] ?? `${e.message} (${e.code})`
  const m = String((e as Error)?.message ?? e)
  if (m.startsWith("ring_hash_mismatch")) return "Refused to sign: the ring you were sent does not match the published ring hash. Someone may be trying to single you out."
  if (m.startsWith("ring_too_small")) return m.replace("ring_too_small: ", "")
  if (m.startsWith("not_in_ring")) return "Your key is not in the ring yet. Finish joining first."
  if (m.includes("Failed to fetch")) return "Could not reach the server. Is it running?"
  return m
}
