# Departures from PROJECT_SPEC.md

| Spec | This build | Why |
|---|---|---|
| §4/§8: Jinja templates + vanilla JS | React 19 + Vite + Tailwind, **built and self-hosted** from `ccb/web/dist` (no CDN, fonts bundled via @fontsource) | The team asked for a 21st.dev / UI UX Pro Max front end. Rule 5 still holds: the Network tab shows only our own origin and the desk (checked by `tests/web`). |
| §8.3 Pyodide signing | **Done**: Pyodide 314 runs `ccb/client_core.py` + `ccb/crypto/*.py`, fetched from `/py/…`, inside a Web Worker. The earlier local `student_app.py` is removed. `tools/client.py` remains the CLI fallback. | Same code signs and verifies. |
| §8.3 key file `{version, x encrypted, public_key}` | Same, plus `kdf`/`cipher` metadata. The encrypted payload may also hold an unused desk token (“join later”). | Lets students join from a different network/time (§7.1 step 2). |
| §6.6 round | `round_id = <semester>-M<month>` (monthly); semester = half-year `YYYY-S1/S2` | Simple, predictable rounds. |
| §5.2 `ring_hash(ring)`, `sign(...)` | Take an optional `ring_id` (default `college`) | Self-identification uses ring id `self`. |
| §7.1 scoped rings | Only the `college` ring | Out of scope for the demo. |
| §7.2 `timestamp_day` | Taken from the server's public `/api/config` (date only) | Keeps the demo clock and client consistent; still no time of day. |
| §7.7 committee pages | React page using HTTP Basic auth per request (password kept in tab memory) | No cookies on the complaint server (rule 6). |
| §8.4 speech-to-text | Vosk WASM (`vosk-browser`), lazy-loaded; models self-hosted under `data/models` via `scripts/fetch_speech_models.sh`. English + Hindi; **Kannada has no usable Vosk model, so typing is offered**. Mic button only appears when a model is installed. | Spec: never Web Speech recognition / cloud. Not exercised with real models in CI (models are not bundled). |
| §8.2 i18n | Student-facing pages translated to kn/hi; technical pages (Under the hood, Verify, Committee) fall back to English | Scope. Translations should be reviewed by native speakers. |
| §10.1 anonymity test, 1000 signatures | 300 by default; `CCB_ANON_TRIALS=1000 pytest tests/crypto` runs 1000 | Keeps `pytest` under a minute. |
| §10.2 attack scripts | In `attacks/`, run in-process against a real app instance (`attacks/run_all.py`; also a pytest) | No live server needed. |
| Committee private key | `data/committee_key.json` on the complaint server (0600) | Documented limitation (§7.7). Production should hold it offline / in an HSM. |
| Rate limit | In-memory, keyed by the connection's remote address (never stored or logged). Behind nginx all clients share the proxy address, so it becomes a global limit | nginx deliberately does not forward client IPs. |
| Status rule | `closed_upheld` needs corroboration (k endorsements + waiting period, or verified evidence) → `needs_corroboration` | §7.3: unendorsed complaints “cannot lead to a penalty on their own”. |
| Hosting without a disk | Desk and committee keys can be re-derived from `DESK_KEY_SEED` / `COMMITTEE_KEY_SEED` with an HMAC-SHA256 DRBG (`blind.SeededRNG`, `hybrid_enc.committee_key_from_seed`); the complaint server can fetch the desk public key from `DESK_PUBKEY_URL` | Render's free plan has no persistent disk (docs/DEPLOY.md). Randomness for everything else still comes from `secrets`. |
| Server log | `ccb/server/events.py` + `/api/server-log` + `/logs` page; on only in DEMO_MODE or with `SERVER_LOG=1` | Demonstrates the backend checks; public values only. Off for real deployments because hosts timestamp log lines. |
