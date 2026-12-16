import { get, post, type Board, type Config, type TraceStep } from "./api"
import { py } from "./py"

async function ringInfo() {
  const [ring, board, cfg] = await Promise.all([
    get<{ members: string[] }>("/api/rings/college"), get<Board>("/api/board"), get<Config>("/api/config")])
  return { members: ring.members, published_hash: board.ring_hashes.college, min_size: cfg.min_ring_size }
}

export async function endorse(cid: string, addTrace: (t: string, s: TraceStep[]) => void) {
  const r = await ringInfo()
  const signed = await py("signEndorse", { cid, ...r })
  try {
    const res = await post(`/api/complaints/${cid}/endorse`, { signature: signed.signature, ring_id: "college" })
    addTrace("Endorsement signed and sent", [...signed.trace, {
      step: "Server checked the endorse key image", detail: "endorse:<id> image must be new. The author attached the same image when filing, so authors cannot endorse themselves.", value: `${res.endorsements} endorsements, status ${res.status}` }])
    return res
  } catch (e) {
    addTrace("Endorsement rejected", signed.trace)
    throw e
  }
}

export async function answerFollowup(cid: string, q_id: string, text: string, addTrace: (t: string, s: TraceStep[]) => void) {
  const r = await ringInfo()
  const signed = await py("signFollowup", { cid, q_id, text, ...r })
  const res = await post(`/api/complaints/${cid}/followups/${q_id}/answer`, { text, signature: signed.signature })
  addTrace("Follow-up answer signed", [...signed.trace, { step: "Server matched author:<id>", detail: "The answer's key image equals the one on the complaint, so it came from the author, still without revealing who that is.", value: "accepted" }])
  return res
}
