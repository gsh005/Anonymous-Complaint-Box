"""Signing and verification time vs ring size (spec 10.1). Writes bench/results.csv and bench/lsag_timing.png.
Uses 4 contexts, like a real complaint.   python -m bench.bench_lsag"""
import csv, os, statistics, time
from ccb.crypto import lsag
HERE = os.path.dirname(os.path.abspath(__file__))
SIZES, REPS, CTX = [5, 10, 20, 50, 100, 200], 3, ["round:R", "target:T:S", "endorse:C", "author:C"]

def main():
    rows = []
    for n in SIZES:
        keys = [lsag.keygen() for _ in range(n)]
        ring = [P for _, P in keys]
        st, vt = [], []
        for _ in range(REPS):
            t = time.perf_counter(); sig = lsag.sign(b"m" * 32, ring, n // 2, keys[n // 2][0], CTX); st.append(time.perf_counter() - t)
            t = time.perf_counter(); assert lsag.verify(b"m" * 32, ring, sig, CTX); vt.append(time.perf_counter() - t)
        rows.append({"ring_size": n, "sign_s": round(statistics.median(st), 4), "verify_s": round(statistics.median(vt), 4)})
        print(rows[-1])
    with open(os.path.join(HERE, "results.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
    import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(7, 4.2), dpi=130)
    ax.plot(SIZES, [r["sign_s"] for r in rows], marker="o", color="#0891b2", label="sign")
    ax.plot(SIZES, [r["verify_s"] for r in rows], marker="s", color="#a78bfa", label="verify")
    ax.set_xlabel("ring size (students)"); ax.set_ylabel("seconds (CPython, median of 3)")
    ax.set_title("LSAG with 4 key images, pure-Python secp256k1"); ax.grid(alpha=0.3); ax.legend(frameon=False)
    for s in ("top", "right"): ax.spines[s].set_visible(False)
    fig.tight_layout(); fig.savefig(os.path.join(HERE, "lsag_timing.png"))

if __name__ == "__main__":
    main()
