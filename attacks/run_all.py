"""Runs every attack script; exits non-zero if any attack is not rejected."""
import glob, os, subprocess, sys
here = os.path.dirname(os.path.abspath(__file__))
fail = 0
for f in sorted(glob.glob(os.path.join(here, "*.py"))):
    if os.path.basename(f) in ("run_all.py", "_harness.py"):
        continue
    r = subprocess.run([sys.executable, f], cwd=here, capture_output=True, text=True)
    print("\n".join((r.stdout or r.stderr).strip().splitlines()[-2:]) if "tamper" in f else (r.stdout or r.stderr).strip().splitlines()[-1])
    fail |= r.returncode != 0
sys.exit(fail)
