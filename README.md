# Anonymous Campus Complaint Box

Only registered students can file. Nobody, including the administrators, can tell which student wrote
a complaint. Complaints cannot be edited or silently deleted, a student cannot flood the box, and
nothing is acted on automatically. The core is a **linkable ring signature (LSAG) on secp256k1, written
from scratch**, which runs **in the student's browser** (the same Python files, via self-hosted Pyodide).

## Run it (demo mode)

```bash
pip install -r requirements.txt
cd frontend && npm install && npm run build && cd ..   # builds the web app into ccb/web/dist
python run.py --reset                                  # desk :5001 + complaint server/web app :5000
```

Open http://127.0.0.1:5000.

1. **Join** three students (USN001, USN002, USN003, college password `demo`). Use a separate browser
   window, or press **Lock**, between them. Each one downloads an encrypted key file.
2. **File a complaint** with the guided form. Press **Under the hood** (bottom right) to see every key,
   hash and signature your browser made.
3. Open your key file as another student and press **I agree** on the board. After 3 endorsements and
   the 3-day waiting period it becomes *actionable*. Use **Committee → Demo: next day** to move the clock.
4. **Verify** re-checks the whole hash chain in your browser. **Committee** (password `committee`)
   shows the queue, decrypted committee-only answers, evidence checks, follow-ups and self-identification.

## Test

```bash
python -m pytest                 # 31 tests: crypto, server, attacks, ML, browser (Playwright)
python attacks/run_all.py        # each attack script prints PASS when rejected
python -m bench.bench_lsag       # bench/results.csv + bench/lsag_timing.png
python -m ccb.ml.train           # rebuilds the synthetic dataset, model and ccb/ml/data/report.md
```

## Documentation

- [`docs/GUIDE.md`](docs/GUIDE.md): how everything works: every key and how it is made, each request
  on the wire, the server set-up (local, systemd + nginx, Docker), configuration and the demo script.
- [`docs/decisions.md`](docs/decisions.md): where and why this build departs from `PROJECT_SPEC.md`.
- [`docs/design.md`](docs/design.md): the UI design system (UI UX Pro Max) and components (21st.dev / Magic UI).
- [`PROJECT_SPEC.md`](PROJECT_SPEC.md): the team contract.
