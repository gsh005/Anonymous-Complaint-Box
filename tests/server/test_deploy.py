"""Hosting without a disk (Render free tier): seeded keys, fetched desk key, server log (spec rule 4)."""
import os
import secrets

from ccb.crypto import blind, hybrid_enc
from ccb.server.complaint_app import create_app
from tools.client import make_record, sign_record
from tests.conftest import PUB, make_env


def test_seeded_keys_are_stable_and_distinct():
    s1, s2 = secrets.token_bytes(32), secrets.token_bytes(32)
    assert blind.desk_keygen_from_seed(s1, 1024) == blind.desk_keygen_from_seed(s1, 1024)
    assert blind.desk_keygen_from_seed(s1, 1024) != blind.desk_keygen_from_seed(s2, 1024)
    assert hybrid_enc.committee_key_from_seed(s1) == hybrid_enc.committee_key_from_seed(s1)
    pub, priv = blind.desk_keygen_from_seed(s1, 1024)
    t = secrets.token_bytes(32); b, r = blind.blind(t, pub)
    assert blind.verify_token(t, blind.unblind(blind.sign_blinded(b, priv), r, pub), pub)


def test_desk_pub_can_be_fetched_lazily():
    calls = []
    app = create_app(desk_pub=lambda: (calls.append(1), PUB)[1], min_ring_size=3, demo=True)
    app.testing = True
    assert calls == []                                    # not fetched at start-up
    t = secrets.token_bytes(32); b, r = blind.blind(t, PUB)
    from tests.conftest import PRIV
    from ccb.crypto import curve, lsag
    _, P = lsag.keygen()
    body = {"public_key": curve.point_to_hex(P), "token": t.hex(), "token_sig": str(blind.unblind(blind.sign_blinded(b, PRIV), r, PUB)), "ring_ids": ["college"]}
    assert app.test_client().post("/api/register", json=body).json["ok"] and calls == [1]


def test_server_log_records_steps_without_identity():
    e = make_env(demo=True)
    good = sign_record(make_record("staff:A", "the lab wiring sparks", day=e.clock[0]), e.ring, e.xs[0])
    e.c.post("/api/complaints", json=good, environ_base={"REMOTE_ADDR": "203.0.113.9"}, headers={"User-Agent": "UA-XYZ"})
    e.c.post("/api/complaints", json=good)                                       # replay
    ev = e.c.get("/api/server-log").json["events"]
    kinds = [x["kind"] for x in ev]
    assert kinds.count("register") == 5 and kinds.count("complaint") == 2
    ok, bad = [x for x in ev if x["kind"] == "complaint"]
    assert ok["result"].startswith("accepted") and any(s["step"] == "6 LSAG verify" for s in ok["steps"])
    assert bad["result"] == "rejected" and bad["code"] in ("replay", "duplicate_round")
    dump = str(ev)
    assert "203.0.113.9" not in dump and "UA-XYZ" not in dump
    assert e.c.get("/api/server-log?after=%d" % ev[-1]["seq"]).json["events"] == []


def test_server_log_off_outside_demo():
    e = make_env(demo=False)
    assert e.c.get("/api/server-log").json == {"enabled": False, "events": []}


def test_desk_key_rotation_is_picked_up():
    """Desk restarts with a new key (no seed): the complaint server re-fetches and accepts the new token."""
    from tests.conftest import PRIV
    from ccb.crypto import curve, lsag
    keys = {"cur": (PUB, PRIV)}
    app = create_app(desk_pub=lambda: keys["cur"][0], min_ring_size=3, demo=True)
    app.testing = True
    c = app.test_client()

    def reg():
        pub, priv = keys["cur"]
        t = secrets.token_bytes(32); b, r = blind.blind(t, pub)
        _, P = lsag.keygen()
        return c.post("/api/register", json={"public_key": curve.point_to_hex(P), "token": t.hex(),
                                             "token_sig": str(blind.unblind(blind.sign_blinded(b, priv), r, pub)), "ring_ids": ["college"]}).json
    assert reg()["ok"]
    keys["cur"] = blind.desk_keygen(1024)        # desk restarted
    assert reg()["ok"]
