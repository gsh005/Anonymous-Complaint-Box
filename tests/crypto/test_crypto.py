"""Crypto core tests (spec 10.1)."""
import json
import os
import secrets

import pytest

from ccb.crypto import blind, chain, curve, hybrid_enc, lsag
from ccb.crypto.curve import G, N_ORDER, Point, scalar_mult, point_add, point_double, is_on_curve

# Known secp256k1 multiples
V2 = (0xC6047F9441ED7D6D3045406E95C07CD85C778E4B8CEF3CA7ABAC09B95C709EE5, 0x1AE168FEA63DC339A3C58419466CEAEEF7F632653266D0E1236431A950CFE52A)
V3 = (0xF9308A019258C31049344F85F89D5229B531C845836F99B08601F113BCE036F9, 0x388F7B0F632DE8140FE337E62A37F3566500A99934C2231B6CB9FD7584B8E672)


def test_known_vectors():
    assert scalar_mult(1, G) == G
    assert (scalar_mult(2, G).x, scalar_mult(2, G).y) == V2 == (point_double(G).x, point_double(G).y)
    assert (scalar_mult(3, G).x, scalar_mult(3, G).y) == V3 == (point_add(G, point_double(G)).x, point_add(G, point_double(G)).y)
    nm1 = scalar_mult(N_ORDER - 1, G)
    assert nm1.x == G.x and nm1.y == curve.P_FIELD - G.y
    assert scalar_mult(N_ORDER, G) == Point.INFINITY
    assert point_add(G, nm1) == Point.INFINITY


def test_point_encoding_rejects_bad_points():
    P = scalar_mult(12345, G)
    assert curve.point_from_hex(curve.point_to_hex(P)) == P
    for bad in ["04" + "00" * 32, "02" + "f" * 64, "02" + "00" * 31, "02" + "AB" * 32, 5, "02" + "0" * 63 + "5"]:
        with pytest.raises(ValueError):
            curve.point_from_hex(bad)


def test_hash_to_point():
    a, b = curve.hash_to_point("round:2026-S2-M12"), curve.hash_to_point("round:2026-S2-M11")
    assert is_on_curve(a) and is_on_curve(b) and a != b
    assert a == curve.hash_to_point("round:2026-S2-M12")
    assert a.y % 2 == 0


@pytest.mark.parametrize("n", [2, 5, 20])
def test_sign_verify_every_position(n):
    keys = [lsag.keygen() for _ in range(n)]
    ring = [P for _, P in keys]
    ctx = ["round:R", "target:T:S"]
    positions = range(n) if n <= 5 else [0, 7, n - 1]
    for pi in positions:
        sig = lsag.sign(b"m" * 32, ring, pi, keys[pi][0], ctx)
        assert lsag.verify(b"m" * 32, ring, sig, ctx)
    sig = lsag.sign(b"m" * 32, ring, 1, keys[1][0], ctx)
    assert not lsag.verify(b"x" * 32, ring, sig, ctx)                      # tampered message
    other = [lsag.keygen()[1]] + ring[1:]
    assert not lsag.verify(b"m" * 32, other, sig, ctx)                     # wrong ring
    swapped = json.loads(json.dumps(sig))
    swapped["key_images"]["round:R"] = curve.point_to_hex(lsag.key_image(keys[0][0], "round:R"))
    assert not lsag.verify(b"m" * 32, ring, swapped, ctx)                  # swapped key image
    mod = json.loads(json.dumps(sig))
    mod["s"][0] = f"{(int(mod['s'][0], 16) + 1) % N_ORDER:064x}"
    assert not lsag.verify(b"m" * 32, ring, mod, ctx)                      # modified s_i


def test_outsider_cannot_sign():
    ring = [lsag.keygen()[1] for _ in range(3)]
    x, _ = lsag.keygen()
    with pytest.raises(ValueError):
        lsag.sign(b"m", ring, 0, x, ["c"])


def test_key_image_linkability():
    x, _ = lsag.keygen()
    y, _ = lsag.keygen()
    assert lsag.key_image(x, "a") == lsag.key_image(x, "a")
    assert lsag.key_image(x, "a") != lsag.key_image(x, "b")
    assert lsag.key_image(x, "a") != lsag.key_image(y, "a")


def test_anonymity_naive_guesser():
    """Guess the signer as the index of the smallest s_i. Accuracy should be ≈ 1/n."""
    n, trials = 4, int(os.getenv("CCB_ANON_TRIALS", "300"))
    keys = [lsag.keygen() for _ in range(n)]
    ring = [P for _, P in keys]
    hits = 0
    for _ in range(trials):
        pi = secrets.randbelow(n)
        sig = lsag.sign(secrets.token_bytes(32), ring, pi, keys[pi][0], ["c"])
        guess = min(range(n), key=lambda i: int(sig["s"][i], 16))
        hits += guess == pi
    assert abs(hits / trials - 1 / n) < 0.1


def test_blind_rsa_round_trip_and_unlinkability():
    pub, priv = blind.desk_keygen(1024)
    log = []
    for _ in range(3):
        t = secrets.token_bytes(32)
        b, r = blind.blind(t, pub)
        s = blind.unblind(blind.sign_blinded(b, priv), r, pub)
        assert blind.verify_token(t, s, pub)
        assert not blind.verify_token(secrets.token_bytes(32), s, pub)
        log.append((b, t, s))
    desk_saw = {b for b, _, _ in log}
    assert not any(s in desk_saw or blind._fdh(t, pub["n"]) in desk_saw for _, t, s in log)


def _chain(n=5):
    es, prev = [], chain.GENESIS
    for i in range(n):
        e = {"seq": i, "kind": "complaint", "complaint_id": f"{i:032x}", "payload_hash": "aa", "signature_hash": "bb", "day": "2026-12-11"}
        e["hash"] = chain.entry_hash(prev, e)
        prev = e["hash"]
        es.append(e)
    return es


def test_chain_detects_edit_delete_reorder():
    es = _chain()
    assert chain.verify_chain(es) == (True, None)
    ed = json.loads(json.dumps(es)); ed[2]["day"] = "2026-12-12"
    assert chain.verify_chain(ed) == (False, 2)
    assert chain.verify_chain(es[:1] + es[2:]) == (False, 1)
    assert chain.verify_chain([es[0], es[2], es[1]] + es[3:]) == (False, 1)


def test_hybrid_encryption_round_trip():
    d, C = hybrid_enc.committee_keygen()
    blob = hybrid_enc.encrypt_for_committee(b'{"where":"lab"}', C)
    assert hybrid_enc.decrypt_as_committee(blob, d) == b'{"where":"lab"}'
    d2, _ = hybrid_enc.committee_keygen()
    with pytest.raises(Exception):
        hybrid_enc.decrypt_as_committee(blob, d2)
    bad = dict(blob, ct=blob["ct"][:-2] + ("00" if blob["ct"][-2:] != "00" else "01"))
    with pytest.raises(Exception):
        hybrid_enc.decrypt_as_committee(bad, d)


def test_no_forbidden_imports_in_core():
    root = os.path.join(os.path.dirname(__file__), "..", "..", "ccb", "crypto")
    for f in ("curve.py", "lsag.py", "blind.py", "chain.py", "encoding.py"):
        src = open(os.path.join(root, f)).read()
        for bad in ("import random", "ecdsa", "coincurve", "cryptography", "Crypto."):
            assert bad not in src, (f, bad)
