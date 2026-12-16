import datetime as dt
import os
import secrets
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from ccb.crypto import blind, curve, lsag, hybrid_enc  # noqa: E402
from ccb.server.complaint_app import create_app  # noqa: E402

PUB, PRIV = blind.desk_keygen(1024)          # small desk key keeps tests fast
COMMITTEE_D, COMMITTEE_P = hybrid_enc.committee_keygen()


class Env:
    pass


def make_env(n=5, start=dt.date(2026, 11, 2), demo=False):
    e = Env()
    e.clock = [start]
    e.app = create_app(desk_pub=PUB, today=lambda: e.clock[0], committee_priv=COMMITTEE_D,
                       committee_password="committee", min_ring_size=3, demo=demo)
    e.app.testing = True
    e.c = e.app.test_client()
    e.xs = []
    for _ in range(n):
        x, P = lsag.keygen()
        t = secrets.token_bytes(32)
        b, r = blind.blind(t, PUB)
        s = blind.unblind(blind.sign_blinded(b, PRIV), r, PUB)
        res = e.c.post("/api/register", json={"public_key": curve.point_to_hex(P), "token": t.hex(), "token_sig": str(s), "ring_ids": ["college"]})
        assert res.json["ok"], res.json
        e.xs.append(x)
    e.ring = [curve.point_from_hex(h) for h in e.c.get("/api/rings/college").json["members"]]
    e.auth = {"Authorization": "Basic Y29tbWl0dGVlOmNvbW1pdHRlZQ=="}   # committee:committee
    return e


@pytest.fixture
def env():
    return make_env()
