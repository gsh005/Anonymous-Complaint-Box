"""Server log for demonstrations: what the complaint server checked for each request.

Each event lists the verification steps (schema, ring hash, round, key images, LSAG, chain
append…) with their result. Events hold only public values: complaint ids, key images, ring
sizes, status codes and the day. Never IPs, user agents, cookies or times (rule 4); an event's
`seq` is just a counter. Kept in memory (last 300) for /api/server-log, and printed to stdout
so the host's log viewer (e.g. Render's) shows them too.

On by default only in DEMO_MODE; set SERVER_LOG=1/0 to override. A real deployment should keep
it off, because the hosting provider stamps its own log lines with times.
"""
import collections
import json
import os
import sys
import threading


class ServerLog:
    def __init__(self, enabled: bool, size=300):
        self.enabled = enabled
        self.items = collections.deque(maxlen=size)
        self.seq = 0
        self.lock = threading.Lock()

    def event(self, kind: str, day):
        return Event(self, kind, str(day))

    def add(self, ev: dict):
        if not self.enabled:
            return
        with self.lock:
            self.seq += 1
            ev["seq"] = self.seq
            self.items.append(ev)
        line = f"[ccb] #{ev['seq']} {ev['kind']} {ev['result']}" + (f" ({ev['code']})" if ev.get("code") else "")
        line += " | " + " → ".join(f"{s['step']}:{'ok' if s['ok'] else 'FAIL'}" for s in ev["steps"])
        print(line, file=sys.stdout, flush=True)

    def since(self, after: int):
        with self.lock:
            return [e for e in self.items if e["seq"] > after]


class Event:
    def __init__(self, log, kind, day):
        self.log, self.d = log, {"kind": kind, "day": day, "steps": [], "result": "pending", "code": None, "ref": None}

    def step(self, name, detail="", ok=True):
        self.d["steps"].append({"step": name, "detail": str(detail)[:200], "ok": bool(ok)})
        return self

    def ref(self, value):
        self.d["ref"] = value
        return self

    def done(self, result="accepted"):
        self.d["result"] = result
        self.log.add(self.d)

    def fail(self, code, step=None):
        if step:
            self.step(step, code, ok=False)
        self.d["result"], self.d["code"] = "rejected", code
        self.log.add(self.d)


def enabled_default(demo: bool) -> bool:
    v = os.getenv("SERVER_LOG")
    return demo if v is None else v == "1"


def dumps(e):
    return json.dumps(e, ensure_ascii=False)
