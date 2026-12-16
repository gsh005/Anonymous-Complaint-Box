"""Shared set-up for the attack scripts (spec 10.2). Runs an in-memory complaint server with
5 registered students (real blind-RSA tokens, real LSAG keys) and prints PASS/FAIL."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from tests.conftest import make_env  # noqa: E402
from tools.client import make_record, sign_record, sign_endorse  # noqa: E402,F401


def env():
    return make_env()


def complaint(e, target="staff:EXM-204", text="asked for money for the hall ticket", **kw):
    return make_record(target, text, day=e.clock[0], **kw)


def submit(e, body):
    return e.c.post("/api/complaints", json=body).json


def copy(o):
    return json.loads(json.dumps(o))


def expect(name, got, want):
    ok = got in (want if isinstance(want, tuple) else (want,))
    print(f"{'PASS' if ok else 'FAIL'}  {name}: got {got!r}, expected {want!r}")
    if not ok:
        sys.exit(1)
