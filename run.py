"""Starts the desk (port 5001) and the complaint server + web app (port 5000) in DEMO_MODE.

    python run.py            # then open http://127.0.0.1:5000
    python run.py --reset    # wipe data/ (keys, databases) first
"""
import os
import shutil
import subprocess as sp
import sys
import time
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
os.chdir(ROOT)
if "--reset" in sys.argv and os.path.isdir("data"):
    for f in os.listdir("data"):
        p = os.path.join("data", f)
        if f != "models":
            os.remove(p) if os.path.isfile(p) else shutil.rmtree(p)
if not os.path.exists("ccb/web/dist/index.html"):
    sys.exit("Build the web app first:  cd frontend && npm install && npm run build")
env = dict(os.environ, DEMO_MODE=os.getenv("DEMO_MODE", "1"), PYTHONUNBUFFERED="1")
procs = [sp.Popen([sys.executable, "-m", "ccb.server.desk_app"], env=env)]
try:
    while not os.path.exists("data/desk_pub.json"):
        time.sleep(0.5)
    time.sleep(1)
    procs.append(sp.Popen([sys.executable, "-m", "ccb.server.complaint_app"], env=env))
    time.sleep(2)
    print("\n  Web app:    http://127.0.0.1:5000\n  Committee:  http://127.0.0.1:5000/committee  (password: committee)\n  Ctrl+C stops everything\n")
    if "--no-browser" not in sys.argv:
        webbrowser.open("http://127.0.0.1:5000")
    procs[0].wait()
except KeyboardInterrupt:
    pass
finally:
    for p in procs:
        p.terminate()
