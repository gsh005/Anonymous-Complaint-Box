# How the Campus Complaint Box is built

This guide covers every key in the system and how it is made, what crosses the network, how the servers are
set up (on a laptop, on a Linux server with systemd + nginx, and with Docker), and how to show it all in a
demo. The web app shows most of this live: press **Under the hood** (bottom right) for your own session's
trace, or open the **/how** page.

---

## 1. Architecture

```
            ┌──────────────────────── student's browser ───────────────────────┐
            │  React app (ccb/web/dist)          Web Worker                    │
            │  guided form, board, verify  ◄──►  Pyodide (CPython → WASM)      │
            │                                     ccb/client_core.py            │
            │                                     ccb/crypto/{curve,lsag,       │
            │                                       blind,chain,encoding}.py    │
            │                                     private key x lives HERE only │
            └───────┬───────────────────────────────────────┬──────────────────┘
     USN + password │ blinded token                         │ public key, token, signed complaints
     (once)         ▼                                       ▼ (never x, never the USN)
   ┌────────────────────────┐  desk_pub.json   ┌──────────────────────────────────────┐
   │ Desk server :5001      │ ───────────────► │ Complaint server :5000               │
   │ ccb/server/desk_app.py │  (only shared    │ ccb/server/complaint_app.py          │
   │ login, blind-sign      │   thing)         │ no login · no cookies · no IP logs   │
   │ data/desk.db: issued   │                  │ verifier.py → policy.py → db.py      │
   │   USNs (nothing else)  │                  │ ML advisory score (ccb/ml)           │
   └────────────────────────┘                  │ serves web app + /py/*.py sources    │
                                               └───────────────┬──────────────────────┘
                                                               │ /api/board, /api/chain
                                                    public board · committee (Basic auth)
```

| Path | What |
|---|---|
| `ccb/crypto/curve.py` | secp256k1 from scratch: Jacobian coordinates, 4-bit window, compressed points, `hash_to_point` (try-and-increment), `hash_to_scalar` |
| `ccb/crypto/lsag.py` | Linkable ring signature with several key images bound into every challenge |
| `ccb/crypto/blind.py` | Blind RSA with full-domain hash, 2048-bit, Miller–Rabin prime generation with `secrets` |
| `ccb/crypto/chain.py` | SHA-256 hash chain |
| `ccb/crypto/hybrid_enc.py` | ECIES for “committee only” answers (ECDH on our curve → HKDF-SHA256 → AES-256-GCM) |
| `ccb/client_core.py` | Everything the student's device does (records, contexts, signing, ring check), shared by browser and CLI |
| `ccb/server/verifier.py` | Validation pipeline, cheap checks before curve maths |
| `ccb/server/policy.py` | Status machine, waiting period, escrow, corroboration rule |
| `ccb/server/db.py` | SQLite schema; no identity columns exist |
| `ccb/ml/` | Content-only features, logistic regression, duplicate check, synthetic data |
| `frontend/` | React + Vite + Tailwind source; `npm run build` writes `ccb/web/dist` |
| `attacks/` | 10 attack scripts; `run_all.py` |
| `deploy/` | gunicorn config, nginx, systemd units, Dockerfile, docker-compose |

---

## 2. Every key, and how it is created

### 2.1 Student private key `x` and public key `P`

Created in the browser by `client_core.keygen()` → `lsag.keygen()`:

```python
x = secrets.randbelow(N_ORDER - 1) + 1     # 256-bit, from the OS CSPRNG (crypto.getRandomValues inside Pyodide)
P = scalar_mult(x, G)                       # secp256k1
public_key = point_to_hex(P)                # "02"/"03" + 64 hex chars, e.g. 03b0f8009d55f313…6e3c7f
```

`x` exists only in the Web Worker's memory (`py.worker.ts`, variable `x`). The React side never holds it.
**Lock**, closing the tab or reloading the page wipes it.

### 2.2 The key file

When you choose a key-file password, the worker runs (WebCrypto):

```
salt  = 16 random bytes
K     = PBKDF2-HMAC-SHA256(password, salt, 600 000 iterations) → AES-256-GCM key
nonce = 12 random bytes
ct    = AES-GCM(K, nonce, plaintext = {"x": …, "pending_registration": null | {token, token_sig}},
                AAD = "ccb-key-v1|" + public_key)
```

The downloaded file (real example, ciphertext shortened):

```json
{ "format": "ccb-key", "version": 1,
  "public_key": "03b0f8009d55f3130297d0301199161151069c1a91e7bdf326dc4bb336a46e3c7f",
  "kdf": { "name": "PBKDF2", "hash": "SHA-256", "iterations": 600000, "salt": "351edc6101fc8186282434cf056cd825" },
  "cipher": { "name": "AES-256-GCM", "nonce": "…", "aad": "ccb-key-v1|<public_key>" },
  "ciphertext": "…",
  "note": "Treat this file like a password. It cannot be recovered…" }
```

Opening it re-derives `K`, decrypts, and checks `x·G == public_key`. There is no recovery path by design.

### 2.3 Desk RSA key `(N, e, d)` and the blind token

Created by the desk on first start (`desk_app.load_or_create_desk_keys` → `blind.desk_keygen(2048)`):
two 1024-bit primes from `secrets.randbits` + 40 Miller–Rabin rounds, `e = 65537`, `d = e⁻¹ mod φ(N)`.
`data/desk_key.json` (mode 0600) holds `d`. `data/desk_pub.json` holds `N, e` and is the **only** file the
complaint server receives from the desk.

Registration (spec 7.1), as the browser does it:

```
browser                                   desk                         complaint server
t   = 32 random bytes
m   = SHAKE-256("CCB-FDH" ‖ t) mod N      (full-domain hash)
r   = random, gcd(r, N) = 1
b   = m · r^e mod N        ── POST /desk/login {usn, password}
                           ── POST /desk/issue {blinded_msg: b} ─►  s' = b^d mod N
                                                                   records "USN001 issued" (no b, no s')
s   = s' · r⁻¹ mod N       ◄── {blinded_sig: s'}
check s^e mod N == m
(r is discarded)
                           ── POST /api/register {public_key, token: t, token_sig: s} ──────────► s^e == FDH(t)?
                                                                                                t unused? → mark used
                                                                                                add P to ring
```

The desk saw `b` and `s'`; the complaint server sees `t` and `s`. Because `r` is random, nobody can link them.
With **“Join the ring now” off**, `t` and `s` stay inside the encrypted key file and you register later,
ideally from a different network.

### 2.4 Ring and ring hash

The ring is every registered public key. `ring_hash = SHA-256("CCB-RING" ‖ "college" ‖ sorted compressed keys)`.
The board publishes it. Before signing, the browser downloads the ring, recomputes the hash, and **refuses to
sign** if it differs (`client_core.check_ring`, raising `ring_hash_mismatch`), or if the ring is smaller
than `MIN_RING_SIZE` (20, or 3 in demo mode). This stops a malicious server from showing one student a
small or fake ring to single them out.

### 2.5 Key images (what catches duplicates without names)

For each context string, `B = hash_to_point(context)` (try-and-increment, so nobody knows `log_G(B)`) and
`I = x·B`. A complaint carries four:

| Context | Catches |
|---|---|
| `round:2026-S2-M12` | a 2nd complaint by the same student this month → `duplicate_round` |
| `target:staff:EXM-204:2026-S2` | a 2nd complaint against the same person this semester → `duplicate_target` |
| `endorse:<complaint_id>` | the author endorsing themselves, or anyone endorsing twice → `duplicate_endorsement` |
| `author:<complaint_id>` | lets the author answer follow-ups and find their own complaints, still anonymously |

Same student and same context give the same image. Different students, or different contexts, give
unrelated images.

### 2.6 The LSAG signature

`lsag.sign` (spec 5.2): random `α`; `L = α·G`, `R_j = α·B_j`; go round the ring computing
`c_{i+1} = H(ring_hash, I_1..I_m, msg, s_i·G + c_i·P_i, s_i·B_j + c_i·I_j)`; close with `s_π = α − c_π·x`.
The output is `{ring_id, ring_hash, c0, s[0..n-1], key_images}`. `verify` recomputes the loop and checks it
closes at `c0`. Cost is about 10 scalar multiplications per member (see `bench/lsag_timing.png`: 0.36 s for
20 students and 3.8 s for 200 in CPython; Pyodide is about 2× slower).

### 2.7 The complaint record and its ID

The browser builds the record (spec 6.2), and `complaint_id = SHA-256(canonical_json(record))[:32 hex]`. Real example:

```json
{ "version": 1, "ring_id": "college", "round_id": "2026-S2-M12", "semester": "2026-S2",
  "target_id": "staff:EXM-204", "category": "bribe", "role": "staff",
  "when": "this_week", "where": null, "witnesses": null,
  "text": "The clerk asked for 2000 rupees before releasing my hall ticket. He said everyone pays.",
  "lang": "en",
  "committee_only": { "eph": "03299bed…4511a3", "nonce": "8c2c5e1fd3e80feef27554b0", "ct": "936e1fe6…a931" },
  "evidence_hash": "2950918b77af6f46170e589aa9768c193fcb138a5e294ada883e9fa0ee083856",
  "escrow": false, "timestamp_day": "2026-12-11", "nonce": "25c69e2f…2a88a7" }
```

Here “where” was marked *committee only*, so it is `null` in public and sits encrypted in `committee_only`.
The evidence file never left the device; only its SHA-256 is signed.

### 2.8 Committee key `(d, C)`, “committee only” encryption

`hybrid_enc.committee_keygen()` runs on the first start of the complaint server → `data/committee_key.json`.
`C` is published in `/api/config`. The browser encrypts before signing: ephemeral `e`, `E = e·G`,
`S = e·C` (ECDH in Pyodide), `K = HKDF-SHA256(S.x, salt "CCB-HYBRID-v1", info E)`,
`AES-256-GCM(K, nonce, AAD "CCB-COMMITTEE-ONLY")` (WebCrypto). The committee view decrypts with `d`.
Limitation: `d` sits on the server; production should keep it offline or in an HSM.

### 2.9 Hash chain

Every complaint, endorsement, follow-up and status change appends
`{seq, kind, complaint_id, payload_hash, signature_hash, day}` with
`hash = SHA-256(prev_hash ‖ canonical_json(entry))`, starting from 64 zeros. Real first entry:

```json
{ "seq": 0, "kind": "complaint", "complaint_id": "e8284043ec74e1cbb14a6da03776ff51", "day": "2026-12-11",
  "payload_hash": "e8284043ec74e1cbb14a6da03776ff517160979ca230981c558ae7cfdc070d66",
  "signature_hash": "ed60c996…a48a7b", "hash": "cb708322450ccf5fc27a9a6647df5c60551c626bb964b8a0ebb0da100e741d41" }
```

`/verify` downloads all entries and public records and re-runs `chain.py` in the browser. Editing a record
breaks its `payload_hash`; editing, deleting or reordering an entry breaks the links; both are reported with
the index of the first bad entry.

### 2.10 Self-identification (only if the student wants)

The committee generates a challenge. The student's browser signs
`SHA-256("CCB-IDENTIFY" ‖ complaint_id ‖ challenge)` with ring `[P]` and context `author:<id>`.
If the key image matches the complaint's, that key wrote it. There is no other path to identity.

---

## 3. What each server stores

| Server | Table / file | Content |
|---|---|---|
| desk | `desk_key.json`, `desk_pub.json` | RSA key |
| desk | `desk.db: issued(usn)` | which USNs have received their one token. Nothing that links to a key or token |
| complaint | `ring(pk)` | public keys |
| complaint | `token(t)` | used tokens |
| complaint | `image(ctx, img)` | seen key images |
| complaint | `complaint(id, record, sig, status, priority, …)` | signed records |
| complaint | `followup`, `answer` | questions and signed answers |
| complaint | `chain(seq, entry)` | the hash chain (day only, never time) |
| complaint | `committee_key.json` | committee private key (limitation) |

No names, USNs, emails, IPs, user agents, cookies or times of day are stored by the complaint server
(`tests/server/test_flow.py::test_no_cookies_no_identity_in_db` checks the DB dump). Werkzeug and gunicorn
access logs are off, nginx `access_log off`, and nginx does not forward client IPs. `/api/transparency`
returns all of the above (minus the committee key) for anyone to inspect.

---

## 4. Server set-up

### 4.1 Prerequisites

Python 3.11+, Node 20+ (only to build the front end).

```bash
git clone <repo> ccb && cd ccb
python -m venv venv && . venv/bin/activate
pip install -r requirements.txt
cd frontend && npm install && npm run build && cd ..     # copies Pyodide into the build, writes ccb/web/dist
python -m ccb.ml.train                                     # optional: model.joblib is already committed
```

### 4.2 Local demo

```bash
python run.py --reset     # DEMO_MODE=1: ring ≥ 3, demo clock, no rate limit
```

On first start the desk generates its 2048-bit RSA key (takes a few seconds, from scratch) and the complaint
server generates the committee key. Both live in `data/`. Front-end development with hot reload:
`cd frontend && npm run dev` (port 5173, proxies `/api`, `/py`, `/committee/api` to :5000).

### 4.3 Environment variables

| Variable | Server | Default | Meaning |
|---|---|---|---|
| `DEMO_MODE` | both | unset | `1` → ring ≥ 3, demo clock endpoint, no rate limit |
| `CCB_DATA_DIR` | both | `data` | where keys and databases live (**use different directories / machines for desk and complaint server**) |
| `COMMITTEE_PASSWORD` | complaint | `committee` | committee view password. **Change it** |
| `DESK_ORIGIN` | complaint | `http://127.0.0.1:5001` | desk URL the browser calls (also put in CSP `connect-src`) |
| `APP_ORIGIN` | desk | `http://127.0.0.1:5000` | the only origin allowed by the desk's CORS |
| `SECURE_COOKIES` | desk | unset | `1` behind HTTPS |
| `HOST`, `PORT` | both | 127.0.0.1 / 5000, 5001 | for `python -m …` runs |

### 4.4 Production on a Linux server (systemd + nginx + Let's Encrypt)

1. DNS: `complain.example.edu` and `desk.example.edu` → your server (or two servers, which is better: the desk
   and complaint server should not share a machine or an admin if you can avoid it).
2. Install to `/opt/ccb` with a venv as in 4.1. Create two users and data dirs:
   ```bash
   sudo useradd -r ccb-desk && sudo useradd -r ccb-box
   sudo install -d -o ccb-desk -m 700 /var/lib/ccb-desk
   sudo install -d -o ccb-box  -m 700 /var/lib/ccb-box
   ```
3. Start the desk once so it makes its key, then copy **only** the public key across:
   ```bash
   sudo cp deploy/systemd/*.service /etc/systemd/system/
   sudo systemctl enable --now ccb-desk
   sudo install -o ccb-box -m 644 /var/lib/ccb-desk/desk_pub.json /var/lib/ccb-box/desk_pub.json
   ```
4. Committee password: `echo "COMMITTEE_PASSWORD=<long passphrase>" | sudo tee /etc/ccb/complaint.env && sudo chmod 600 /etc/ccb/complaint.env`,
   then `sudo systemctl enable --now ccb-complaint`.
5. nginx: copy `deploy/nginx/complaint-box.conf` to `/etc/nginx/conf.d/`, replace `example.edu`, change the
   upstreams `complaint:5000` / `desk:5001` to `127.0.0.1:5000` / `127.0.0.1:5001`, get certificates with
   `sudo certbot certonly --nginx -d complain.example.edu -d desk.example.edu`, and run `sudo nginx -t && sudo systemctl reload nginx`.
6. Edit the units' `DESK_ORIGIN` / `APP_ORIGIN` to your real HTTPS origins.
7. Check: `curl -sI https://complain.example.edu/api/board` shows no `Set-Cookie`;
   `/var/log/nginx` has no access log for either host; `python -m pytest` passes on the server.

gunicorn runs **one worker with threads** (`deploy/gunicorn.conf.py`), because SQLite and the in-process lock
assume a single process. That handles a college easily: verification is the bottleneck (about 0.4 s for a
20-key ring).

### 4.5 Docker

```bash
docker compose -f deploy/docker-compose.yml up --build
```

This starts the desk and complaint server in separate containers with separate volumes. A one-shot
`share-pubkey` step copies only `desk_pub.json`, and nginx sits in front. Edit the origins, the committee
password and the certificate paths first. (The compose file was written for this repo but not run in the
build environment.)

### 4.6 Speech-to-text models (optional)

```bash
./scripts/fetch_speech_models.sh     # downloads Vosk small en + hi into data/models/
```

The mic button then appears for English and Hindi. Kannada has no usable offline model, so typing is offered.

### 4.7 Before going live

- Replace the mock `USERS` in `desk_app.py` with the college's student records (LDAP/SSO), and the mock
  `directory.py` with the real staff list.
- Fill in the college ICC / anti-ragging contacts on the Help page (`help.icc_contact` in `frontend/public/i18n/*.json`).
- Set `COMMITTEE_PASSWORD`, unset `DEMO_MODE`, back up `data/` (both servers). Losing `desk_key.json` means
  re-issuing everyone; losing `committee_key.json` makes committee-only answers unreadable.
- Have native speakers review the kn/hi translations.

---

## 5. HTTP API (spec 5.7) as implemented

Complaint server: `GET /api/config`, `/api/targets`, `/api/round`, `/api/rings`, `/api/rings/college`,
`/api/board?status=`, `/api/complaints/<id>`, `/api/complaints/<id>/followups`, `/api/chain`,
`/api/transparency`, `/py/<whitelisted .py>`, `/models/vosk-<lang>.tar.gz`;
`POST /api/register`, `/api/complaints`, `/api/complaints/<id>/endorse`,
`/api/complaints/<id>/followups/<q_id>/answer`.
Committee (HTTP Basic, any user name): `GET /committee/api/queue`, `/committee/api/challenge`;
`POST /committee/api/status`, `/committee/api/evidence` (multipart), `/committee/api/followup`,
`/committee/api/identify`, `/committee/api/demo/advance` (demo only).
Desk: `POST /desk/login`, `/desk/issue`, `/desk/logout`; `GET /desk/pubkey`.

Errors are always `{"error": "<code>", "detail": "<text>"}`. Codes include `bad_request`, `text_too_long`,
`missing_context`, `bad_key_image`, `ring_mismatch`, `ring_too_small`, `wrong_round`, `stale`, `replay`,
`duplicate_round`, `duplicate_target`, `bad_signature`, `duplicate_endorsement`, `not_author`, `bad_token`,
`token_used`, `key_exists`, `needs_corroboration`, `bad_transition`, `rate_limited`, `too_large`.

---

## 6. Demo script (spec 12)

1. `python run.py --reset`. Join USN001–USN003 in three browser windows (or one at a time with **Lock**).
   Keep **Under the hood** open to show keygen → blinding → unblinding → key-file encryption.
2. File a complaint through the guided form (mark “where” as committee-only, add an evidence file). Show it on
   the **Board**, the chain head, and the ring hash.
3. `python attacks/run_all.py`: every attack prints PASS.
4. Fake ring: the browser test `tests/web/test_web.py::test_ring_hash_mismatch_blocks_signing` (or
   `python attacks/fake_ring.py`) shows the client refusing.
5. Endorse from the other two students, then the author tries (`duplicate_endorsement`). In **Committee**,
   press **Demo: next day** three times and the complaint turns *actionable*.
6. File an unendorsed complaint: the committee sees it labelled *unendorsed* and cannot uphold it alone.
   File with “hold until someone else reports” (escrow): it shows only as “sealed” until a second student
   reports the same person.
7. Tamper: `sqlite3 data/complaints.db "update complaint set record=json_set(record,'$.text','x') where rowid=1"`,
   then **Verify** shows the bad entry in red.
