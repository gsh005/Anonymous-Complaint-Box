"""Command-line signer (spec 8.3 fallback). Runs on the student's device and uses the same
ccb/client_core.py as the browser. The private key stays in the key file.

    python -m tools.client register  mykey.json
    python -m tools.client submit    mykey.json
    python -m tools.client endorse   mykey.json
"""
import getpass
import http.cookiejar
import json
import os
import sys
import urllib.request as u

from ccb import client_core as core
from ccb.client_core import make_record  # noqa: F401  (re-exported for tests and attack scripts)
from ccb.crypto import curve, lsag

S = os.getenv("CCB_SERVER", "http://127.0.0.1:5000")
D = os.getenv("CCB_DESK", "http://127.0.0.1:5001")
opener = u.build_opener(u.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def call(url, body=None):
    try:
        req = u.Request(url, json.dumps(body).encode() if body is not None else None, {"Content-Type": "application/json"})
        return json.load(opener.open(req))
    except u.HTTPError as e:
        sys.exit(e.read().decode())


# ---- in-process helpers used by tests/attacks (ring given as Points, x as int)
def sign_record(r, ring, x):
    members = [curve.point_to_hex(P) for P in ring]
    out = core.sign_complaint(r, members, lsag.ring_hash(ring), 0, f"{x:064x}")
    return {"complaint": out["complaint"], "signature": out["signature"]}


def sign_endorse(cid, ring, x):
    members = [curve.point_to_hex(P) for P in ring]
    out = core.sign_endorse(cid, members, lsag.ring_hash(ring), 0, f"{x:064x}")
    return {"signature": out["signature"], "ring_id": "college"}


def get_ring():
    d = call(S + "/api/rings/college")
    b = call(S + "/api/board")
    cfg = call(S + "/api/config")
    try:
        core.check_ring(d["members"], b["ring_hashes"]["college"], cfg["min_ring_size"])
    except ValueError as e:
        sys.exit(str(e))
    return d["members"], b["ring_hashes"]["college"], cfg["min_ring_size"]


def main():
    cmd, keyfile = sys.argv[1], sys.argv[2]
    if cmd == "register":
        call(D + "/desk/login", {"usn": input("USN: "), "password": getpass.getpass("College password: ")})
        pub = call(D + "/desk/pubkey")
        k = core.keygen()
        bt = core.blind_token(pub)
        ub = core.unblind_token(bt["token"], call(D + "/desk/issue", {"blinded_msg": bt["blinded_msg"]})["blinded_sig"], bt["r"], pub)
        fd = os.open(keyfile, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as f:
            json.dump({"version": 1, "x": k["x"], "public_key": k["public_key"]}, f)
        print(call(S + "/api/register", {"public_key": k["public_key"], "token": bt["token"], "token_sig": ub["token_sig"], "ring_ids": ["college"]}))
        return
    x = json.load(open(keyfile))["x"]
    if cmd == "submit":
        r = core.make_record(input("Target ID (e.g. staff:EXM-204): ").strip(), input("What happened: "),
                             input("Category: ") or "other", input("Hold until someone else reports them? y/n: ") == "y")
        members, h, m = get_ring()
        out = core.sign_complaint(r, members, h, m, x)
        print(call(S + "/api/complaints", {"complaint": out["complaint"], "signature": out["signature"]}))
    elif cmd == "endorse":
        cid = input("Complaint ID: ").strip()
        members, h, m = get_ring()
        out = core.sign_endorse(cid, members, h, m, x)
        print(call(f"{S}/api/complaints/{cid}/endorse", {"signature": out["signature"], "ring_id": "college"}))


if __name__ == "__main__":
    main()
