"""Server pipeline, status machine, committee API and privacy rules (spec 7, 10.2)."""
import datetime as dt
import json
import secrets

from ccb import client_core as core
from ccb.crypto import blind, curve, hybrid_enc, lsag
from tools.client import make_record, sign_record, sign_endorse
from tests.conftest import PUB, PRIV, COMMITTEE_P, make_env


def post(e, body):
    return e.c.post("/api/complaints", json=body).json


def new(e, t="staff:A", **k):
    return make_record(t, "hello there, this happened in the lab", day=e.clock[0], **k)


def test_attacks_and_flow(env):
    e = env
    good = sign_record(new(e), e.ring, e.xs[0])
    edited = json.loads(json.dumps(good))
    edited["complaint"]["text"] = "hellO"
    assert post(e, edited)["error"] == "bad_signature"
    ox, oP = lsag.keygen()
    forged = sign_record(new(e), [oP] + e.ring[1:], ox)
    forged["signature"]["ring_hash"] = lsag.ring_hash(e.ring)
    assert post(e, forged)["error"] == "bad_signature"
    res = post(e, good)
    cid = res["complaint_id"]
    assert res["status"] == "pending"
    assert post(e, good)["error"] == "replay"
    assert post(e, sign_record(new(e, "staff:B"), e.ring, e.xs[0]))["error"] == "duplicate_round"
    end = lambda k: e.c.post(f"/api/complaints/{cid}/endorse", json=sign_endorse(cid, e.ring, e.xs[k])).json
    assert end(0)["error"] == "duplicate_endorsement"           # author
    assert end(1)["endorsements"] == 1 and end(1)["error"] == "duplicate_endorsement"
    assert end(2)["status"] == "pending"                        # 2 endorsements → still pending
    end(3)
    assert e.c.get("/api/board").json["items"][0]["status"] == "pending"   # 3, but waiting period not over
    e.clock[0] = dt.date(2026, 11, 5)
    assert e.c.get("/api/board").json["items"][0]["status"] == "actionable"
    e.clock[0] = dt.date(2026, 12, 1)
    assert post(e, sign_record(new(e), e.ring, e.xs[0]))["error"] == "duplicate_target"
    assert post(e, sign_record(new(e, "staff:Z", escrow=True), e.ring, e.xs[1]))["status"] == "escrowed"
    assert all(i["record"]["target_id"] != "staff:Z" for i in e.c.get("/api/board").json["items"])
    assert post(e, sign_record(new(e, "staff:Z"), e.ring, e.xs[2]))["status"] == "pending"
    assert sum(i["record"]["target_id"] == "staff:Z" for i in e.c.get("/api/board").json["items"]) == 2
    assert e.c.get("/api/board").json["chain_ok"]
    e.app.db.execute("update complaint set record=json_set(record,'$.text','changed') where id=?", (cid,))
    b = e.c.get("/api/board").json
    assert b["chain_ok"] is False and b["chain_bad_index"] == 0


def test_validation_before_maths(env):
    e = env
    g = sign_record(new(e), e.ring, e.xs[0])
    bad = json.loads(json.dumps(g)); bad["complaint"]["category"] = "nonsense"
    assert post(e, bad)["error"] == "bad_request"
    bad = json.loads(json.dumps(g)); bad["signature"]["key_images"].popitem()
    assert post(e, bad)["error"] in ("missing_context", "bad_signature")
    bad = json.loads(json.dumps(g)); k = next(iter(bad["signature"]["key_images"])); bad["signature"]["key_images"][k] = "02" + "f" * 64
    assert post(e, bad)["error"] == "bad_key_image"
    bad = json.loads(json.dumps(g)); bad["complaint"]["text"] = "x" * 5000
    assert post(e, bad)["error"] == "text_too_long"
    assert e.c.post("/api/complaints", data=b"x" * 300_000, content_type="application/json").status_code == 413
    assert e.c.post("/api/complaints", data=b"not json", content_type="application/json").json["error"] == "bad_request"


def test_ring_mismatch_and_too_small():
    e = make_env(n=2)
    g = sign_record(new(e), e.ring, e.xs[0])
    assert post(e, g)["error"] == "ring_too_small"
    e2 = make_env(n=4)
    mine = curve.scalar_mult(e2.xs[0], curve.G)
    sub = [mine] + [P for P in e2.ring if P != mine][:2]          # a 3-key ring that differs from the real 4-key ring
    g = sign_record(new(e2), sub, e2.xs[0])
    assert post(e2, g)["error"] == "ring_mismatch"


def test_registration_rules(env):
    e = env
    x, P = lsag.keygen()
    t = secrets.token_bytes(32)
    b, r = blind.blind(t, PUB)
    s = blind.unblind(blind.sign_blinded(b, PRIV), r, PUB)
    reg = lambda pk, tok, sig: e.c.post("/api/register", json={"public_key": pk, "token": tok, "token_sig": sig, "ring_ids": ["college"]}).json
    assert reg(curve.point_to_hex(P), t.hex(), str(s + 1))["error"] == "bad_token"
    assert reg(curve.point_to_hex(P), t.hex(), str(s))["ok"]
    x2, P2 = lsag.keygen()
    assert reg(curve.point_to_hex(P2), t.hex(), str(s))["error"] == "token_used"


def test_committee_only_followup_identify_and_decisions(env):
    e = env
    blob = hybrid_enc.encrypt_for_committee(json.dumps({"where": "lab", "text": "secret detail"}).encode(), COMMITTEE_P)
    r = new(e, "teacher:CS-042", committee_only=blob, evidence_hash=core.sha(b"photo-bytes") if hasattr(core, "sha") else None)
    out = post(e, sign_record(r, e.ring, e.xs[0]))
    cid = out["complaint_id"]
    assert e.c.get("/committee/api/queue").status_code == 401
    q = e.c.get("/committee/api/queue", headers=e.auth).json
    it = q["items"][0]
    assert it["committee_only"] == {"where": "lab", "text": "secret detail"} and it["unendorsed"] and 0 <= it["priority"] <= 1
    # unendorsed complaint can be investigated but not upheld alone
    assert e.c.post("/committee/api/status", json={"id": cid, "status": "under_investigation"}, headers=e.auth).json["status"] == "under_investigation"
    assert e.c.post("/committee/api/status", json={"id": cid, "status": "closed_upheld"}, headers=e.auth).json["error"] == "needs_corroboration"
    # follow-up answered by the author only
    q_id = e.c.post("/committee/api/followup", json={"id": cid, "question": "Which lab?"}, headers=e.auth).json["q_id"]
    members, h = [curve.point_to_hex(P) for P in e.ring], lsag.ring_hash(e.ring)
    other = core.sign_followup(cid, q_id, "lab 3", members, h, 0, f"{e.xs[1]:064x}")
    assert e.c.post(f"/api/complaints/{cid}/followups/{q_id}/answer", json=other).json["error"] == "not_author"
    mine = core.sign_followup(cid, q_id, "lab 3", members, h, 0, f"{e.xs[0]:064x}")
    assert e.c.post(f"/api/complaints/{cid}/followups/{q_id}/answer", json=mine).json["ok"]
    assert e.c.get(f"/api/complaints/{cid}/followups").json[0]["answers"][0]["text"] == "lab 3"
    # the author finds their own complaint locally
    items = e.c.get("/api/board").json["items"]
    assert core.find_mine(f"{e.xs[0]:064x}", items) == [cid] and core.find_mine(f"{e.xs[1]:064x}", items) == []
    # self-identification (student's choice only)
    ch = e.c.get("/committee/api/challenge", headers=e.auth).json["challenge"]
    proof = core.sign_identify(cid, ch, f"{e.xs[0]:064x}")
    proof.pop("trace")
    assert e.c.post("/committee/api/identify", json=proof, headers=e.auth).json["match"] is True
    assert e.c.post("/committee/api/identify", json=proof, headers=e.auth).json["error"] == "bad_challenge"
    ch = e.c.get("/committee/api/challenge", headers=e.auth).json["challenge"]
    wrong = core.sign_identify(cid, ch, f"{e.xs[1]:064x}"); wrong.pop("trace")
    assert e.c.post("/committee/api/identify", json=wrong, headers=e.auth).json["match"] is False
    # the chain is still valid after all of that
    assert e.c.get("/api/board").json["chain_ok"]


def test_evidence_route_makes_actionable(env):
    e = env
    from ccb.crypto.encoding import sha
    r = new(e, "staff:EXM-204", evidence_hash=sha(b"receipt.pdf bytes"))
    cid = post(e, sign_record(r, e.ring, e.xs[0]))["complaint_id"]
    import io
    res = e.c.post("/committee/api/evidence", data={"id": cid, "evidence": (io.BytesIO(b"other"), "x")}, headers=e.auth).json
    assert res["match"] is False
    res = e.c.post("/committee/api/evidence", data={"id": cid, "evidence": (io.BytesIO(b"receipt.pdf bytes"), "x")}, headers=e.auth).json
    assert res["match"] is True and res["status"] == "actionable"


def test_demo_clock():
    e = make_env(demo=True)
    assert e.c.post("/committee/api/demo/advance", json={"days": 3}, headers=e.auth).json["today"] == "2026-11-05"
    e2 = make_env()
    assert e2.c.post("/committee/api/demo/advance", json={"days": 3}, headers=e2.auth).json["error"] == "not_demo"


def test_no_cookies_no_identity_in_db(env):
    e = env
    res = e.c.post("/api/complaints", json=sign_record(new(e), e.ring, e.xs[0]), environ_base={"REMOTE_ADDR": "203.0.113.77"},
                   headers={"User-Agent": "UA-FINGERPRINT-123"})
    assert res.status_code == 200 and "Set-Cookie" not in res.headers
    dump = "\n".join(e.app.db.iterdump())
    assert "203.0.113.77" not in dump and "UA-FINGERPRINT" not in dump and "USN" not in dump
    for path in ("/api/board", "/api/config", "/api/rings", "/api/chain", "/api/transparency"):
        assert "Set-Cookie" not in e.c.get(path).headers


def test_python_sources_whitelist(env):
    assert e_ok(env.c.get("/py/ccb/crypto/lsag.py"))
    assert env.c.get("/py/ccb/server/desk_app.py").status_code == 404
    assert env.c.get("/py/../data/desk_key.json").status_code == 404


def e_ok(r):
    return r.status_code == 200 and b"def sign" in r.data
