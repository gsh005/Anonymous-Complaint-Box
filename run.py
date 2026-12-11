"""Starts the desk, complaint server and student app together (demo mode)."""
import os,sys,time,subprocess as sp,webbrowser
env=dict(os.environ,DEMO_MODE="1")
def start(m): return sp.Popen([sys.executable,"-m",m],env=env)
ps=[start("ccb.server.desk_app")]
try:
    while not os.path.exists("data/desk_pub.json"): time.sleep(1)
    time.sleep(1); ps+=[start("ccb.server.complaint_app"),start("ccb.web.student_app")]
    time.sleep(2); print("Open http://127.0.0.1:5002  (Ctrl+C stops everything)"); webbrowser.open("http://127.0.0.1:5002")
    ps[0].wait()
except KeyboardInterrupt: pass
finally:
    for p in ps: p.terminate()
