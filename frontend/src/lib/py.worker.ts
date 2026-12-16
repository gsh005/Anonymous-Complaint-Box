/// <reference lib="webworker" />
// Runs Pyodide in a Web Worker. Loads the SAME ccb/crypto/*.py files the server uses
// (fetched from /py/...) and keeps the student's private key `x` inside this worker only.
// Nothing secret is ever posted to a server (spec 8.3).

type Req = { id: number; op: string; args: any }
type Trace = { step: string; detail: string; value: string }[]

const PY_FILES = ["ccb/__init__.py", "ccb/client_core.py", "ccb/crypto/__init__.py", "ccb/crypto/curve.py",
  "ccb/crypto/lsag.py", "ccb/crypto/blind.py", "ccb/crypto/chain.py", "ccb/crypto/encoding.py"]
const ITERATIONS = 600_000
const enc = new TextEncoder()
const dec = new TextDecoder()
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map(x => x.toString(16).padStart(2, "0")).join("")
const unhex = (h: string) => new Uint8Array(h.match(/../g)!.map(x => parseInt(x, 16)))

let py: any = null
let ready: Promise<void> | null = null
let x: string | null = null               // the unlocked private key (hex), memory only
let pendingX: string | null = null        // freshly generated, not yet saved
let blindState: { token: string; r: string } | null = null
let pendingReg: { token: string; token_sig: string } | null = null

async function init() {
  if (ready) return ready
  ready = (async () => {
    const base = (self as any).location.origin
    const { loadPyodide } = await import(/* @vite-ignore */ `${base}/static/pyodide/pyodide.mjs`)
    py = await loadPyodide({ indexURL: `${base}/static/pyodide/` })
    for (const f of PY_FILES) {
      const src = await (await fetch(`/py/${f}`)).text()
      const dir = "/home/pyodide/" + f.split("/").slice(0, -1).join("/")
      py.FS.mkdirTree(dir)
      py.FS.writeFile(`/home/pyodide/${f}`, src)
    }
    py.runPython("import sys, json; sys.path.insert(0, '/home/pyodide'); from ccb import client_core as core; from ccb.crypto import curve, lsag")
  })()
  return ready
}

function call(fn: string, kwargs: Record<string, unknown>) {
  py.globals.set("ARGS", JSON.stringify(kwargs))
  try {
    return JSON.parse(py.runPython(`json.dumps(${fn}(**json.loads(ARGS)))`))
  } catch (e: any) {
    const msg = String(e?.message ?? e)
    const m = msg.match(/ValueError: (.*)/)
    throw new Error(m ? m[1] : msg.split("\n").filter(Boolean).pop())
  }
}

async function pbkdf2(password: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"])
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ITERATIONS }, base,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
}

function need() {
  if (!x) throw new Error("locked: open your key file first")
  return x
}

const ops: Record<string, (a: any) => Promise<any> | any> = {
  async init() { await init(); return { ok: true, version: py.runPython("sys.version.split()[0]") } },

  keygen() {
    const out = call("core.keygen", {})
    pendingX = out.x
    return { public_key: out.public_key, trace: out.trace }
  },

  blind({ desk_pub }: any) {
    const out = call("core.blind_token", { desk_pub })
    blindState = { token: out.token, r: out.r }
    return { blinded_msg: out.blinded_msg, token: out.token, trace: out.trace }
  },

  unblind({ blinded_sig, desk_pub }: any) {
    if (!blindState) throw new Error("no blinding in progress")
    const out = call("core.unblind_token", { token_hex: blindState.token, blinded_sig, r: blindState.r, desk_pub })
    pendingReg = { token: blindState.token, token_sig: out.token_sig }
    blindState = null                                       // r is thrown away
    return { token: pendingReg.token, token_sig: out.token_sig, trace: out.trace }
  },

  async exportKeyFile({ password, keepPending }: { password: string; keepPending: boolean }) {
    const secret = pendingX ?? x
    if (!secret) throw new Error("no key to save")
    const public_key = call("core.public_key_of", { x_hex: secret })
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const nonce = crypto.getRandomValues(new Uint8Array(12))
    const key = await pbkdf2(password, salt)
    const payload = JSON.stringify({ x: secret, pending_registration: keepPending ? pendingReg : null })
    const aad = enc.encode(`ccb-key-v1|${public_key}`)
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: aad }, key, enc.encode(payload))
    const file = {
      format: "ccb-key", version: 1, public_key,
      kdf: { name: "PBKDF2", hash: "SHA-256", iterations: ITERATIONS, salt: hex(salt) },
      cipher: { name: "AES-256-GCM", nonce: hex(nonce), aad: "ccb-key-v1|<public_key>" },
      ciphertext: hex(ct),
      note: "Treat this file like a password. It cannot be recovered. Nobody, including the college, has a copy.",
    }
    x = secret
    pendingX = null
    const trace: Trace = [
      { step: "Stretch your password", detail: `PBKDF2-HMAC-SHA256 with a random 16-byte salt and ${ITERATIONS.toLocaleString()} iterations (WebCrypto). Guessing passwords becomes slow.`, value: hex(salt) },
      { step: "Encrypt the private key", detail: "AES-256-GCM with a random 12-byte nonce; the public key is bound in as associated data so the file cannot be swapped.", value: `${hex(ct).slice(0, 48)}…` },
      { step: "Download the key file", detail: "Only the encrypted key and the public key are in it. It is saved to your device, never uploaded.", value: `${public_key.slice(0, 20)}…` },
    ]
    return { file, trace }
  },

  async unlock({ file, password }: any) {
    if (file?.format !== "ccb-key" || file.version !== 1) throw new Error("This is not a complaint-box key file.")
    const key = await pbkdf2(password, unhex(file.kdf.salt))
    let plain: ArrayBuffer
    try {
      plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unhex(file.cipher.nonce), additionalData: enc.encode(`ccb-key-v1|${file.public_key}`) },
        key, unhex(file.ciphertext))
    } catch { throw new Error("Wrong password, or the key file was changed.") }
    const p = JSON.parse(dec.decode(plain))
    if (call("core.public_key_of", { x_hex: p.x }) !== file.public_key) throw new Error("Key file is damaged.")
    x = p.x
    pendingReg = p.pending_registration ?? null
    return {
      public_key: file.public_key, pending_registration: pendingReg, trace: [
        { step: "Re-derive the key from your password", detail: `PBKDF2-SHA256, ${file.kdf.iterations.toLocaleString()} iterations, salt from the file.`, value: file.kdf.salt },
        { step: "Decrypt and check", detail: "AES-GCM decrypts x and its tag proves the file was not altered; x·G must equal the stored public key.", value: "ok" },
        { step: "Key held in memory only", detail: "x lives inside this browser tab's worker until you lock or close the tab. Nothing is written to storage.", value: "unlocked" },
      ],
    }
  },

  lock() { x = null; pendingX = null; pendingReg = null; blindState = null; return { ok: true } },
  pendingRegistration() { return pendingReg },
  clearPending() { pendingReg = null; return { ok: true } },
  revealSecret() { return { x: need() } },

  signComplaint({ record, members, published_hash, min_size }: any) {
    return call("core.sign_complaint", { record, members, published_hash, min_size, x_hex: need() })
  },
  signEndorse({ cid, members, published_hash, min_size }: any) {
    return call("core.sign_endorse", { cid, members, published_hash, min_size, x_hex: need() })
  },
  signFollowup({ cid, q_id, text, members, published_hash, min_size }: any) {
    return call("core.sign_followup", { cid, q_id, text, members, published_hash, min_size, x_hex: need() })
  },
  signIdentify({ cid, challenge }: any) {
    return call("core.sign_identify", { cid, challenge, x_hex: need() })
  },
  findMine({ items }: any) { return x ? call("core.find_mine", { x_hex: x, items }) : [] },
  checkRing({ members, published_hash, min_size }: any) {
    py.globals.set("ARGS", JSON.stringify({ members, published_hash, min_size }))
    return JSON.parse(py.runPython("a=json.loads(ARGS)\ntry:\n  r=core.check_ring(**a); out={'ok':True,'trace':r['trace']}\nexcept ValueError as e:\n  out={'ok':False,'error':str(e)}\njson.dumps(out)"))
  },
  playground({ ring_size }: any) { return call("core.demo_playground", { ring_size: ring_size ?? 5 }) },
  verifyChain({ entries, records }: any) { return call("core.verify_chain_with_records", { entries, records }) },
  canonicalHash({ entry, prev }: any) {
    py.globals.set("ARGS", JSON.stringify({ entry, prev }))
    return JSON.parse(py.runPython("from ccb.crypto import chain\na=json.loads(ARGS)\njson.dumps(chain.entry_hash(a['prev'], a['entry']))"))
  },

  // "Committee only" fields (spec 5.5): ECDH with our curve.py, then HKDF-SHA256 + AES-256-GCM in WebCrypto.
  async encryptForCommittee({ plaintext, committee_pub }: any) {
    py.globals.set("ARGS", JSON.stringify({ pub: committee_pub }))
    const { eph, shared } = JSON.parse(py.runPython(
      "a=json.loads(ARGS)\nimport secrets\ne=secrets.randbelow(curve.N_ORDER-1)+1\nC=curve.point_from_hex(a['pub'])\nS=curve.scalar_mult(e,C)\njson.dumps({'eph':curve.point_to_hex(curve.scalar_mult(e,curve.G)),'shared':f'{S.x:064x}'})"))
    const ikm = await crypto.subtle.importKey("raw", unhex(shared), "HKDF", false, ["deriveKey"])
    const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: enc.encode("CCB-HYBRID-v1"), info: unhex(eph) },
      ikm, { name: "AES-GCM", length: 256 }, false, ["encrypt"])
    const nonce = crypto.getRandomValues(new Uint8Array(12))
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: enc.encode("CCB-COMMITTEE-ONLY") }, key, enc.encode(plaintext))
    return {
      blob: { eph, nonce: hex(nonce), ct: hex(ct) }, trace: [
        { step: "Ephemeral key e and E = e·G", detail: "A one-time key pair made just for this complaint.", value: eph },
        { step: "Shared secret S = e·C", detail: "ECDH with the committee's public key C. Only the committee's private key can recompute S.", value: "hidden" },
        { step: "HKDF-SHA256 → AES-256-GCM", detail: "The committee-only answers are encrypted before signing, so the signature covers the ciphertext.", value: `${hex(ct).slice(0, 40)}…` },
      ],
    }
  },
}

self.onmessage = async (ev: MessageEvent<Req>) => {
  const { id, op, args } = ev.data
  try {
    if (op !== "init") await init()
    const fn = ops[op]
    if (!fn) throw new Error(`unknown op ${op}`)
    const result = await fn(args ?? {})
    ;(self as any).postMessage({ id, result })
  } catch (e: any) {
    ;(self as any).postMessage({ id, error: String(e?.message ?? e) })
  }
}
