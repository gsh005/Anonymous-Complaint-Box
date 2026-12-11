# Anonymous Campus Complaint Box: Shared Build Spec

This file is the single source of truth for everyone building this project, human or AI agent.
Put it in the repo root (you can also copy it as `AGENTS.md` or `CLAUDE.md` so coding agents load it automatically).

**Agents: read the whole file before writing code.** Build only the modules your owner is responsible for (section 3).
Do not change anything in section 5 (Interfaces) or section 6 (Data formats) without the team agreeing and this file being updated first: other people's code depends on them.

---

## 1. What we are building

A web application in which:

- only registered students can submit complaints (authenticity),
- nobody, including the administrator and the builders, can tell which student wrote a complaint (anonymity),
- one student cannot flood the box or file twice against the same person in a semester,
- a complaint cannot be edited or silently deleted (hash-chained log),
- false complaints are not acted on automatically (endorsement threshold, committee review),
- a genuine lone complaint is never discarded (evidence route, matching escrow, anonymous follow-up),
- students who cannot write English can still file (guided multilingual form, on-device speech-to-text).

The core cryptography is a **linkable ring signature (LSAG) over secp256k1, written from scratch**.
Full background is in the project report (sections 6–10, Appendices A and B). This file is the implementation contract.

## 2. Non-negotiable rules

These apply to every module. A pull request that breaks one is rejected.

1. **No crypto libraries for the core.** `crypto/` may use only `hashlib` (SHA-256), `hmac`, `secrets`, and plain Python integers. No `ecdsa`, `coincurve`, `cryptography`, `pycryptodome` in `curve.py`, `lsag.py`, `blind.py` or `chain.py`.
   Exception: AES-GCM for "committee only" text may use the `cryptography` package (`crypto/hybrid_enc.py` only).
2. **Randomness only from `secrets`.** Never `random`. Never reuse `alpha` or any nonce.
3. **The private key never leaves the student's device.** The server never receives, stores or logs `x`.
4. **The server never stores identity next to complaint data.** No names, USN, email, phone, IP addresses, user agents, cookies or exact request times in the complaint server or its database.
5. **No request logging of IPs.** Disable Werkzeug/Flask access logs on the complaint server. Do not add analytics, fonts, CDNs or any third-party script to any page; self-host everything.
6. **The complaint server has no login and sets no cookies.** Login exists only on the desk (registration) server.
7. **No feature may reveal the author.** No camera, no voice upload, no screen monitoring, no committee "unmask" feature. Only the student can choose to identify themselves (section 7.6).
8. **Validate before computing.** Reject oversized or malformed requests before any curve arithmetic. Check every received point is on the curve and not the point at infinity.
9. **ML is advisory.** The ML score only orders the committee queue. It never rejects, hides or deletes a complaint.
10. **Every module has tests.** `pytest` must pass before merge.

## 3. Team and ownership

| Owner | Area | Owns these paths |
|---|---|---|
| **Nikil** | Backend: crypto core | `ccb/crypto/`, `tests/crypto/`, `bench/` |
| **Geeth** | Backend: servers, storage, policy, attacks | `ccb/server/`, `tests/server/`, `attacks/` |
| **Hitesh** | Frontend | `ccb/web/`, `tests/web/` |
| **Nithya** | ML | `ccb/ml/`, `tests/ml/` |

Shared: `PROJECT_SPEC.md`, `requirements.txt`, `README.md`, `ccb/config.py` (changes need a note in the team chat).

Agents: if your task needs a change in a path you do not own, stop and write the request in `docs/requests.md` instead of editing it.

## 4. Stack and repo layout

- Python 3.11+, Flask, SQLite (`sqlite3` from the standard library), pytest.
- Frontend: Flask templates (Jinja2) + vanilla JavaScript + CSS. No frontend frameworks loaded from CDNs.
- Client-side signing: **Pyodide, self-hosted**, running the same `ccb/crypto/*.py` files in the browser (section 8.3).
- ML: scikit-learn, numpy (in `ccb/ml/` only).

```
ccb/
  config.py              # shared constants (section 6.7)
  crypto/
    curve.py             # Nikil
    lsag.py              # Nikil
    blind.py             # Nikil
    chain.py             # Nikil
    encoding.py          # Nikil: canonical JSON, hex encoding of points/scalars
    hybrid_enc.py        # Nikil: ECIES-style encryption for "committee only" fields
  server/
    desk_app.py          # Geeth: registration/verification desk (port 5001)
    complaint_app.py     # Geeth: complaint server (port 5000)
    db.py                # Geeth: SQLite schema and queries
    verifier.py          # Geeth: request validation pipeline
    policy.py            # Geeth: thresholds, waiting period, escrow, status transitions
  ml/
    features.py          # Nithya
    model.py             # Nithya: score()
    duplicate.py         # Nithya: near-duplicate check
    train.py             # Nithya
    data/                # Nithya: labelled dataset (synthetic, no real complaints)
  web/
    templates/           # Hitesh
    static/js/           # Hitesh
    static/i18n/         # Hitesh: en.json, kn.json, hi.json
    static/pyodide/      # Hitesh: self-hosted Pyodide build
tests/  crypto/ server/ web/ ml/
attacks/                 # Geeth
bench/                   # Nikil: performance scripts and graph
docs/                    # requests.md, decisions.md
```

## 5. Interfaces (frozen contract)

All points are passed around as `Point` objects inside Python and as compressed hex strings on the wire (section 6.1).

### 5.1 `ccb/crypto/curve.py` (Nikil)

```python
P_FIELD: int   # secp256k1 field prime
N_ORDER: int   # group order n
G: Point       # base point

class Point:   # affine; Point.INFINITY for the identity
    x: int | None
    y: int | None

def is_on_curve(Q: Point) -> bool
def point_add(A: Point, B: Point) -> Point
def point_double(A: Point) -> Point
def scalar_mult(k: int, Q: Point) -> Point          # Jacobian + windowed internally
def point_to_hex(Q: Point) -> str                   # 33-byte compressed, lowercase hex
def point_from_hex(s: str) -> Point                 # raises ValueError if invalid / not on curve / infinity
def hash_to_point(context: str) -> Point            # try-and-increment, section 6.4
def hash_to_scalar(*parts: bytes) -> int            # SHA-256 with domain tag, mod n, section 6.4
```

### 5.2 `ccb/crypto/lsag.py` (Nikil)

LSAG with **multiple key images** under one signature: one secret `x`, several context base points `B_j = hash_to_point(ctx_j)`, key images `I_j = x * B_j`. Every key image is bound into every challenge.

```python
def keygen() -> tuple[int, Point]                                   # (x, P = x*G)
def key_image(x: int, context: str) -> Point
def sign(message: bytes, ring: list[Point], signer_index: int, x: int,
         contexts: list[str]) -> dict                               # returns Signature (section 6.3)
def verify(message: bytes, ring: list[Point], signature: dict,
           contexts: list[str]) -> bool                             # pure maths only, no DB checks
def ring_hash(ring: list[Point]) -> str                             # section 6.5
```

Signing (ring size n, signer at index π, contexts j = 1..m):

1. `alpha = secrets.randbelow(n-1) + 1`
2. `L = alpha*G`, `R_j = alpha*B_j` for each j
3. `c[π+1] = H(ring_hash, I_1..I_m, message, L, R_1..R_m)`
4. For each other i: random `s_i`; `L_i = s_i*G + c_i*P_i`; `R_ij = s_i*B_j + c_i*I_j`; `c[i+1] = H(ring_hash, I_1..I_m, message, L_i, R_i1..R_im)`
5. `s_π = (alpha - c_π * x) mod n`
6. Output `c0`, `s[0..n-1]`, key images.

`verify` recomputes the loop and accepts only if it closes at `c0`. Duplicate key-image checks are **not** done here; they belong to `server/verifier.py`.

### 5.3 `ccb/crypto/blind.py` (Nikil)

**Blind RSA with full-domain hash**, 2048-bit modulus, written from scratch (Miller–Rabin prime generation with `secrets`). Do not use blind Schnorr (vulnerable to the ROS attack under concurrent sessions).

```python
def desk_keygen(bits: int = 2048) -> tuple[dict, dict]          # (public {n, e}, private {n, d})
def blind(token: bytes, desk_pub: dict) -> tuple[int, int]      # (blinded_msg, r)   student side
def sign_blinded(blinded_msg: int, desk_priv: dict) -> int      # desk side
def unblind(blinded_sig: int, r: int, desk_pub: dict) -> int    # student side
def verify_token(token: bytes, sig: int, desk_pub: dict) -> bool
```

`token` is 32 random bytes generated on the student's device.

### 5.4 `ccb/crypto/chain.py` (Nikil)

```python
GENESIS = "00" * 32
def entry_hash(prev_hash: str, entry: dict) -> str     # SHA-256(prev || canonical_json(entry)), hex
def verify_chain(entries: list[dict]) -> tuple[bool, int | None]   # (ok, index of first bad entry)
```

Each stored `entry` includes `{"seq", "kind", "complaint_id", "payload_hash", "signature_hash", "day"}`. `kind` ∈ `complaint | endorsement | followup | status`.

### 5.5 `ccb/crypto/hybrid_enc.py` (Nikil)

For fields the student marks "committee only". ECDH on secp256k1 (our `curve.py`) with an ephemeral key → HKDF-SHA256 → AES-256-GCM (`cryptography` package allowed here only).

```python
def encrypt_for_committee(plaintext: bytes, committee_pub: Point) -> dict   # {"eph", "nonce", "ct"} hex
def decrypt_as_committee(blob: dict, committee_priv: int) -> bytes
```

### 5.6 `ccb/ml/model.py` and `duplicate.py` (Nithya)

```python
def score(complaint: dict) -> dict
# returns {"priority": float in [0,1], "reasons": list[str], "model_version": str}

def is_near_duplicate(complaint: dict, recent_same_ring_round: list[dict]) -> bool
```

`complaint` is the stored complaint record (section 6.2) with plaintext fields only. Encrypted "committee only" fields are never passed to the model. Geeth calls these; if they raise, the server must still accept the complaint with `priority = null`.

### 5.7 HTTP API (Geeth implements, Hitesh consumes)

All bodies are JSON. All errors return `{"error": "<code>", "detail": "<text>"}` with HTTP 4xx.

**Desk server (port 5001), with login:**

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/desk/login` | `{usn, password}` (mock users) | session cookie (desk only) |
| GET | `/desk/pubkey` | | `{n, e}` |
| POST | `/desk/issue` | `{blinded_msg}` | `{blinded_sig}`. One per USN, ever (until the desk retires it) |

**Complaint server (port 5000), no login, no cookies:**

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/api/rings` | | `[{ring_id, scope, size, ring_hash}]` |
| GET | `/api/rings/<ring_id>` | | `{ring_id, members: [hex], ring_hash}` |
| POST | `/api/register` | `{public_key, token, token_sig, ring_ids}` | `{ok: true}` |
| GET | `/api/round` | | `{round_id, semester}` |
| POST | `/api/complaints` | `{complaint, signature}` (section 6.2, 6.3) | `{complaint_id, status, chain_seq}` |
| POST | `/api/complaints/<id>/endorse` | `{signature, ring_id}` | `{endorsements, status}` |
| GET | `/api/board` | `?status=` | `{head_hash, ring_hashes, items: [...]}` |
| GET | `/api/complaints/<id>/followups` | | `[{q_id, question, answers: [...]}]` |
| POST | `/api/complaints/<id>/followups/<q_id>/answer` | `{text, signature}` | `{ok: true}` |
| GET | `/api/chain` | | full chain entries (for public verification) |
| GET/POST | `/committee/...` | committee pages, protected by a separate committee password | HTML |

## 6. Data formats

### 6.1 Encoding

- Points: 33-byte compressed SEC1, lowercase hex (`02`/`03` prefix).
- Scalars: 32-byte big-endian, lowercase hex.
- Canonical JSON (`encoding.canonical_json`): UTF-8, keys sorted, no whitespace (`separators=(",", ":")`), no floats.
- Hashes: SHA-256, lowercase hex.

### 6.2 Complaint record (what the student signs)

```json
{
  "version": 1,
  "ring_id": "college",
  "round_id": "2026-S1-R03",
  "semester": "2026-S1",
  "target_id": "staff:CS-042",
  "category": "harassment | ragging | bribe | unfair_marks | safety | other",
  "role": "teacher | staff | senior | organizer | other",
  "when": "today | this_week | this_month | 2026-11-20 | null",
  "where": "string from place list | null",
  "witnesses": "yes | no | unknown | null",
  "text": "free text (may be transcribed speech)",
  "lang": "en | kn | hi",
  "committee_only": { "eph": "...", "nonce": "...", "ct": "..." },
  "evidence_hash": "sha256 hex | null",
  "escrow": false,
  "timestamp_day": "2026-11-30",
  "nonce": "32 random bytes, hex"
}
```

- `message = SHA-256(canonical_json(record))` (raw 32 bytes passed to `lsag.sign`).
- `complaint_id = hex(message)[:32]`.
- `timestamp_day` is the date only, never the time.
- `committee_only` may be `null`.

### 6.3 Signature object

```json
{
  "ring_id": "college",
  "ring_hash": "hex",
  "c0": "scalar hex",
  "s": ["scalar hex", "..."],
  "key_images": { "<context string>": "point hex" }
}
```

### 6.4 Hashing details

- `hash_to_scalar(*parts)`: `int(SHA-256(b"CCB-H2S" || len-prefixed parts)) mod n`; retry with a counter if the result is 0.
- `hash_to_point(context)`: try-and-increment. For `ctr = 0, 1, 2, ...`: `x = int(SHA-256(b"CCB-H2P" || ctr(4 bytes) || context)) mod p`; if `x^3 + 7` is a quadratic residue, `y = (x^3+7)^((p+1)/4) mod p`, pick even `y`, return `(x, y)`.
  **Never** implement as `hash_to_scalar(context) * G`: that makes the discrete log of B known and links every key image to its public key.

### 6.5 Ring hash

`ring_hash = SHA-256(b"CCB-RING" || ring_id || sorted compressed public keys concatenated)`. The board publishes the current `ring_hash` of every ring next to the chain `head_hash`.

### 6.6 Key-image contexts

Every key image is `x * hash_to_point(context)`. Context strings, exactly:

| Purpose | Context | Attached to | Server rule |
|---|---|---|---|
| One complaint per round | `round:<round_id>` | complaint | reject if seen before |
| One complaint per target per semester (A.1) | `target:<target_id>:<semester>` | complaint | reject if seen before |
| Block self-endorsement (A.2) | `endorse:<complaint_id>` | complaint **and** endorsement | endorsement rejected if this image already exists (including the author's) |
| Link follow-up answers to author (B.6) | `author:<complaint_id>` | complaint and follow-up answers | answer accepted only if its image equals the complaint's |

So a complaint signature carries **4** key images; an endorsement carries 1 (`endorse:<id>`); a follow-up answer carries 1 (`author:<id>`).

Because `complaint_id` is the hash of the record, the client computes it before signing.

### 6.7 Shared constants (`ccb/config.py`)

```python
MIN_RING_SIZE = 20          # DEMO_MODE allows 3
ENDORSEMENT_K = 3
WAITING_PERIOD_DAYS = 3
ESCROW_RELEASE_COUNT = 2    # distinct complainants against the same target
MAX_RING_SIZE = 500
MAX_BODY_BYTES = 256_000
MAX_TEXT_CHARS = 4000
RATE_LIMIT_PER_MIN = 10     # per connection, in-memory counter only
DEMO_MODE = False
```

## 7. Behaviour the server must implement (Geeth)

### 7.1 Registration

1. Student logs in to the desk, generates `token` locally, blinds it, gets `blinded_sig`, unblinds locally.
2. Later, from the complaint server (different time, ideally different network), student posts `{public_key, token, token_sig, ring_ids}`.
3. Complaint server checks `verify_token`, checks token unused, stores token as used, adds key to the requested rings (college ring always; scoped rings like course/hostel only if allowed by mock enrolment data held on the complaint server as **ring membership lists of tokens' scopes**, never names).
4. The desk and complaint servers share **only** the desk public key. They do not share a database.

### 7.2 Complaint submission (`verifier.py` order)

1. Body size ≤ `MAX_BODY_BYTES`; JSON schema valid; text length ≤ `MAX_TEXT_CHARS`.
2. Ring exists; `ring_hash` in signature equals the current ring hash; ring size ≥ `MIN_RING_SIZE`; `len(s) == ring size`.
3. All four required contexts present; all key images decode and are on the curve.
4. `timestamp_day` is today or yesterday; `nonce` unseen.
5. `round:` and `target:` key images unseen.
6. `lsag.verify(...)` passes.
7. Store complaint, signature, key images; append chain entry; call `ml.score` (failures → `priority = null`).

Return a specific error code for each failure (`ring_mismatch`, `duplicate_round`, `duplicate_target`, `replay`, `bad_signature`, ...). The attack scripts assert on these codes.

### 7.3 Status machine (`policy.py`)

```
pending ──(k endorsements AND waiting period passed)──▶ actionable
pending ──(committee verifies evidence hash)──────────▶ actionable
escrowed ─(ESCROW_RELEASE_COUNT distinct target images)▶ pending (both released)
any ──(committee decision)──▶ under_investigation ──▶ closed_upheld | closed_not_upheld
```

- Escrowed complaints are hidden from the committee view until released (policy-level seal; state this honestly in the UI).
- **Pending complaints with zero endorsements are still visible to the committee**, labelled "unendorsed". They can be investigated but cannot lead to a penalty on their own.
- Status changes are appended to the chain as `kind: status`.

### 7.4 Endorsement

Signature over `message = SHA-256(b"CCB-ENDORSE" || complaint_id)` with context `endorse:<complaint_id>`, ring = the complaint's ring. Reject if the key image already exists for that complaint (this includes the author, who attached it at submission).

### 7.5 Follow-up

Committee posts a question. Author answers with a signature over `SHA-256(b"CCB-FOLLOWUP" || complaint_id || q_id || answer_text)` with context `author:<complaint_id>`. Accept only if the key image matches the one on the complaint.

### 7.6 Self-identification (student's choice only)

In person, the committee gives a random challenge; the student signs it with context `author:<complaint_id>` and ring = `[their own public key]`. Matching key image proves authorship. There is no other path to identity.

### 7.7 Committee view

Password-protected HTML pages: queue sorted by status then ML priority; complaint detail; decrypt "committee only" fields with the committee private key (stored server-side for the project; documented as a limitation); evidence hash check (upload file → compare SHA-256); post follow-up question; change status.

## 8. Frontend (Hitesh)

### 8.1 Pages

`/` home and in-app guide · `/register` key generation + registration · `/submit` guided form · `/board` public board with head hash and ring hashes · `/complaint/<id>` endorse, follow-ups · `/verify` re-check the whole chain in the browser · `/help` emergency contacts and Internal Complaints Committee route.

### 8.2 Guided form (Appendix B.5)

- One question per screen, every question skippable, language switcher (en / kn / hi) using `static/i18n/*.json`.
- Before "when / where / witnesses": a warning that specific details can identify you; each answer has a "committee only" toggle (encrypt with `hybrid_enc` before signing).
- Optional evidence file: hash it in the browser (SubtleCrypto SHA-256), never upload it to the board.
- Option: "Only release my complaint if someone else reports the same person" → `escrow: true`.
- Read-back of the final text before signing using `speechSynthesis` with a voice where `voice.localService === true`; if no local voice exists, show the text instead. Suggest headphones.

### 8.3 Keys and signing

- Key generation and signing run in the browser via self-hosted Pyodide loading `ccb/crypto/*.py`. Nothing secret is sent to the server.
- Key file: downloaded JSON `{version, x (encrypted with a user password via PBKDF2 + AES-GCM in SubtleCrypto), public_key}`. Clear warning: treat it like a password; no recovery.
- **Before signing:** fetch the ring, compute `ring_hash` locally, compare with the hash on `/api/board`; refuse to sign if they differ or if the ring is smaller than `MIN_RING_SIZE`.
- Fallback if Pyodide is too slow for the demo: `tools/client.py`, a local command-line signer using the same modules. Document whichever is used in `docs/decisions.md`.

### 8.4 Speech-to-text

On-device only. Candidates: Vosk (WebAssembly) or whisper.cpp (WebAssembly). Check that the chosen model supports Hindi and Kannada; if a language has no usable offline model, offer typing for that language rather than any cloud service. Never use the Web Speech API recognition (it sends audio to a cloud service in most browsers). Audio stays in memory and is discarded after transcription.

### 8.5 No tracking

No cookies, no localStorage of anything identifying, no third-party requests. Check the browser Network tab shows only requests to our own server.

## 9. ML (Nithya)

- **Data:** synthetic, labelled `genuine | unclear | fake`. Never use real complaints. Target ~300+ examples across en/kn/hi; document how they were written.
- **Features (content only):** count of specifics (when/where/witnesses filled, role given), evidence present, length bucket, abusive/joke-lexicon hits, category. **Exclude writing-style features** (punctuation habits, function-word frequencies, character n-grams of style) because they can identify the author.
- **Fairness:** short or simple wording must not be penalised by itself; test this explicitly with pairs of complaints that differ only in fluency.
- **Model:** logistic regression (scikit-learn), saved with `joblib`, `model_version` string.
- **Duplicate check:** only against complaints from the same ring and round; flag only near-identical text (e.g. cosine similarity of TF-IDF > 0.95). Similar complaints about the same target from distinct key images are corroboration, not spam.
- **Report:** precision/recall per class, confusion matrix, the fluency-pair test, and the limitations (few labels, labeller bias, advisory only).

## 10. Tests and attacks

### 10.1 Nikil (`tests/crypto/`, `bench/`)

- secp256k1 known vectors (e.g. `1*G`, `2*G`, `3*G`, `(n-1)*G`, `n*G = INFINITY`).
- `hash_to_point` returns on-curve points; deterministic; different contexts differ.
- Sign/verify for every signer position in rings of 2, 5, 20; tampered message, wrong ring, swapped key image, modified `s_i` all fail.
- Same key + same context → same key image; different contexts → different images.
- Anonymity: 1000 signatures with random signers; a naive guesser's accuracy ≈ 1/n.
- Blind RSA round trip; unblinded signature verifies; desk cannot match blinded to unblinded values in the test log.
- Chain: editing, deleting or reordering any entry is detected at the right index.
- `bench/`: signing and verification time for ring sizes 5, 10, 20, 50, 100, 200 → CSV + PNG graph.

### 10.2 Geeth (`attacks/`, `tests/server/`)

Each script prints PASS when the attack is rejected with the expected error code:

| Script | Attack | Expected |
|---|---|---|
| `outsider_forgery.py` | sign with a key not in the ring | `bad_signature` |
| `edit_complaint.py` | change one character after signing | `bad_signature` |
| `replay.py` | resubmit a stored complaint | `replay` / `duplicate_round` |
| `flood_round.py` | second complaint in the same round | `duplicate_round` |
| `same_target.py` | second complaint against the same target this semester (new round) | `duplicate_target` |
| `self_endorse.py` | author endorses own complaint | `duplicate_endorsement` |
| `double_endorse.py` | same student endorses twice | `duplicate_endorsement` |
| `fake_ring.py` | server serves a ring that differs from the published hash | client refuses to sign |
| `tamper_log.py` | edit a DB row directly | `verify_chain` fails at that index |
| `admin_forgery.py` | admin inserts a complaint without a ring key | `bad_signature` |

Also test status transitions (2 endorsements → pending, 3 + waiting period → actionable; escrow release at 2 distinct targets), and that no IP or cookie appears in DB or logs.

### 10.3 Hitesh (`tests/web/`)

Form works with every question skipped; language switch; ring-hash mismatch blocks signing; no third-party network requests (Playwright or a manual checklist in `docs/`).

### 10.4 Nithya (`tests/ml/`)

`score()` always returns a value in [0,1] and never raises on missing fields; fluency-pair test; duplicate check does not flag two different students describing the same incident.

## 11. Build order

| Week | Nikil | Geeth | Hitesh | Nithya |
|---|---|---|---|---|
| 1 | `curve.py` + vectors; **freeze interfaces 5.1–5.4** | DB schema, Flask skeletons for both servers, `config.py` | page skeletons, i18n files, Pyodide loading test | dataset scheme, start synthetic data |
| 2 | `lsag.py`, `blind.py`, `chain.py` | registration + submission pipeline using real crypto | key generation, registration, guided form | features, first model |
| 3 | `hybrid_enc.py`, anonymity test, benchmarks | endorsement, follow-up, policy, committee view, attack scripts | signing in browser, board, endorse, follow-up, speech-to-text | `score()`, duplicate check, evaluation |
| 4 | bug fixes, report sections 6 and 8 | integration, report sections 7, 9, 10 | polish, demo video, report compilation, Appendix B | integration with Geeth, report B.3 |

Until a dependency is ready, code against the interface in section 5 with a stub, not against a guess.

## 12. Demo script (live viva)

1. Register three students (DEMO_MODE ring size 3).
2. Submit a valid complaint through the guided form, show it on the board, show the chain head hash.
3. Run each attack script; show each rejected.
4. Show the ring-hash check refusing a fake ring.
5. Endorse to k, show the status move to actionable after the waiting period (use a demo clock).
6. Show a lone complaint visible to the committee as unendorsed, then an escrowed complaint released by a second report.
7. Edit a DB row, show `/verify` detecting it.

## 13. Definition of done

- All tests and attack scripts pass on a clean checkout with `pip install -r requirements.txt && pytest`.
- Nothing in section 2 is violated (grep for `random.`, `print(request.remote_addr`, CDN URLs, logging of request metadata).
- Each owner can explain their module without notes.
- `docs/decisions.md` records every choice that departs from this file, with a reason.
