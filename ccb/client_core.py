"""Student-side logic, shared by the browser (Pyodide) and tools/client.py.

Everything here runs on the student's own device. The private key `x` is passed in
as a hex string and is never returned or sent anywhere. Each function also returns a
`trace`: a list of the steps it took with the public values involved, which the web
app shows in its "Under the hood" panel so students can see how the keys and
signatures are built.
"""
import datetime as dt
import hashlib
import secrets

from ccb.crypto import blind, curve, lsag
from ccb.crypto.encoding import canonical_json, sha

FIELDS = ("version", "ring_id", "round_id", "semester", "target_id", "category", "role", "when", "where",
          "witnesses", "text", "lang", "committee_only", "evidence_hash", "escrow", "timestamp_day", "nonce")


def _short(h, n=16):
    h = str(h)
    return h if len(h) <= 2 * n + 3 else f"{h[:n]}…{h[-n:]}"


# ---------------------------------------------------------------- rounds and records
def round_for(day: dt.date) -> tuple[str, str]:
    """Semester is half-year; a round is one calendar month (docs/decisions.md)."""
    semester = f"{day.year}-S{1 if day.month < 7 else 2}"
    return semester, f"{semester}-M{day.month:02}"


def make_record(target_id, text, category="other", escrow=False, day=None, role="other", when=None,
                where=None, witnesses=None, lang="en", committee_only=None, evidence_hash=None):
    day = day or dt.date.today()
    semester, round_id = round_for(day)
    return dict(version=1, ring_id="college", round_id=round_id, semester=semester, target_id=target_id,
                category=category, role=role, when=when, where=where, witnesses=witnesses, text=text, lang=lang,
                committee_only=committee_only, evidence_hash=evidence_hash, escrow=bool(escrow),
                timestamp_day=str(day), nonce=secrets.token_hex(32))


def record_message(record: dict) -> tuple[bytes, str]:
    msg = hashlib.sha256(canonical_json(record)).digest()
    return msg, msg.hex()[:32]


def complaint_contexts(record: dict, cid: str) -> list[str]:
    """Spec 6.6: four key images on every complaint."""
    return [f"round:{record['round_id']}", f"target:{record['target_id']}:{record['semester']}",
            f"endorse:{cid}", f"author:{cid}"]


def endorse_message(cid: str) -> bytes:
    return hashlib.sha256(b"CCB-ENDORSE" + cid.encode()).digest()


def followup_message(cid: str, q_id: str, text: str) -> bytes:
    return hashlib.sha256(b"CCB-FOLLOWUP" + cid.encode() + q_id.encode() + text.encode()).digest()


def identify_message(cid: str, challenge: str) -> bytes:
    return hashlib.sha256(b"CCB-IDENTIFY" + cid.encode() + challenge.encode()).digest()


# ---------------------------------------------------------------- keys and registration
def keygen() -> dict:
    x, P = lsag.keygen()
    return {"x": f"{x:064x}", "public_key": curve.point_to_hex(P), "trace": [
        {"step": "Pick a random private key x", "detail": "secrets.randbelow(n-1)+1, a 256-bit number. Never leaves this device.", "value": "hidden"},
        {"step": "Compute the public key P = x·G", "detail": "Scalar multiplication on secp256k1 (Jacobian coordinates, 4-bit window). P is shared, x is not.", "value": curve.point_to_hex(P)},
    ]}


def public_key_of(x_hex: str) -> str:
    return curve.point_to_hex(curve.scalar_mult(int(x_hex, 16), curve.G))


def blind_token(desk_pub: dict) -> dict:
    """Student side of blind RSA (spec 5.3). The desk signs without seeing the token."""
    pub = {"n": int(desk_pub["n"]), "e": int(desk_pub["e"])}
    t = secrets.token_bytes(32)
    b, r = blind.blind(t, pub)
    return {"token": t.hex(), "blinded_msg": str(b), "r": str(r), "trace": [
        {"step": "Generate a one-time token t", "detail": "32 random bytes made on this device.", "value": t.hex()},
        {"step": "Hash the token to a number", "detail": "Full-domain hash: SHAKE-256('CCB-FDH'‖t) mod N, as wide as the desk's 2048-bit modulus N.", "value": _short(hex(blind._fdh(t, pub["n"])))},
        {"step": "Blind it with a random r", "detail": "blinded = FDH(t) · r^e mod N. The desk only ever sees this number, which looks random.", "value": _short(hex(b))},
    ]}


def unblind_token(token_hex: str, blinded_sig: str, r: str, desk_pub: dict) -> dict:
    pub = {"n": int(desk_pub["n"]), "e": int(desk_pub["e"])}
    s = blind.unblind(int(blinded_sig), int(r), pub)
    ok = blind.verify_token(bytes.fromhex(token_hex), s, pub)
    if not ok:
        raise ValueError("desk signature does not verify")
    return {"token_sig": str(s), "trace": [
        {"step": "Desk signed the blinded number", "detail": "blinded_sig = blinded^d mod N, made with the desk's private key after checking your USN once.", "value": _short(hex(int(blinded_sig)))},
        {"step": "Remove the blinding", "detail": "s = blinded_sig · r⁻¹ mod N. Now s is a valid desk signature on t, but the desk has never seen t or s.", "value": _short(hex(s))},
        {"step": "Check the token signature", "detail": "s^e mod N == FDH(t). This is what the complaint server will check too.", "value": "valid"},
    ]}


# ---------------------------------------------------------------- ring check (spec 8.3)
def check_ring(members: list[str], published_hash: str, min_size: int, ring_id="college") -> dict:
    ring = [curve.point_from_hex(h) for h in members]
    local = lsag.ring_hash(ring, ring_id)
    trace = [{"step": "Download the ring", "detail": f"{len(ring)} registered public keys (no names).", "value": f"{len(ring)} keys"},
             {"step": "Hash the ring on this device", "detail": "SHA-256('CCB-RING'‖ring_id‖sorted compressed keys).", "value": local},
             {"step": "Compare with the hash published on the board", "detail": "If the server showed you a different ring (to single you out), the hashes differ.", "value": published_hash}]
    if local != published_hash:
        raise ValueError("ring_hash_mismatch: the ring does not match the published hash. Not signing.")
    if len(ring) < min_size:
        raise ValueError(f"ring_too_small: only {len(ring)} students have joined; at least {min_size} are needed.")
    trace.append({"step": "Ring check passed", "detail": f"Your signature will hide you among {len(ring)} students.", "value": "match"})
    return {"ring": ring, "trace": trace}


def _sign(message, ring, x_hex, contexts, ring_id="college"):
    x = int(x_hex, 16)
    P = curve.scalar_mult(x, curve.G)
    if P not in ring:
        raise ValueError("not_in_ring: your public key is not in this ring yet.")
    pi = ring.index(P)
    sig = lsag.sign(message, ring, pi, x, contexts, ring_id)
    trace = [{"step": "Message digest", "detail": "What is signed: SHA-256 of the canonical JSON.", "value": message.hex()}]
    for c in contexts:
        trace.append({"step": f"Key image for “{c}”", "detail": "B = hash_to_point(context) (try-and-increment, nobody knows its discrete log); I = x·B. Same student + same context ⇒ same I, so repeats are caught without knowing who.", "value": sig["key_images"][c]})
    trace += [
        {"step": "Random nonce α, commitments L = α·G and R_j = α·B_j", "detail": "α is fresh from secrets and discarded right after.", "value": "hidden"},
        {"step": f"Go round the ring ({len(ring)} members)", "detail": "For every other member pick a random s_i and compute the next challenge c_{i+1} = H(ring_hash, images, message, s_i·G + c_i·P_i, s_i·B_j + c_i·I_j). Your position is closed with s_π = α − c_π·x.", "value": f"{len(sig['s'])} responses"},
        {"step": "Output c0, s[0..n-1] and the key images", "detail": "Anyone can verify the loop closes at c0, but every member looks equally likely to be the signer.", "value": sig["c0"]},
    ]
    return sig, trace


def sign_complaint(record: dict, members: list[str], published_hash: str, min_size: int, x_hex: str) -> dict:
    rc = check_ring(members, published_hash, min_size)
    msg, cid = record_message(record)
    sig, trace = _sign(msg, rc["ring"], x_hex, complaint_contexts(record, cid))
    head = [{"step": "Canonical JSON of the record", "detail": "Keys sorted, no spaces, UTF-8. Only the date is included, never the time.", "value": _short(canonical_json(record).decode(), 60)},
            {"step": "Complaint ID", "detail": "First 32 hex chars of SHA-256(record). Computed before signing so it can go into the contexts.", "value": cid}]
    return {"complaint": record, "signature": sig, "complaint_id": cid, "trace": rc["trace"] + head + trace}


def sign_endorse(cid: str, members, published_hash, min_size, x_hex) -> dict:
    rc = check_ring(members, published_hash, min_size)
    sig, trace = _sign(endorse_message(cid), rc["ring"], x_hex, [f"endorse:{cid}"])
    return {"signature": sig, "ring_id": "college", "trace": rc["trace"] + trace}


def sign_followup(cid, q_id, text, members, published_hash, min_size, x_hex) -> dict:
    rc = check_ring(members, published_hash, min_size)
    sig, trace = _sign(followup_message(cid, q_id, text), rc["ring"], x_hex, [f"author:{cid}"])
    return {"text": text, "signature": sig, "trace": rc["trace"] + trace}


def sign_identify(cid: str, challenge: str, x_hex: str) -> dict:
    """Spec 7.6: only the student can choose to prove authorship. Ring = [own key]."""
    P = curve.point_from_hex(public_key_of(x_hex))
    sig, trace = _sign(identify_message(cid, challenge), [P], x_hex, [f"author:{cid}"], ring_id="self")
    return {"complaint_id": cid, "challenge": challenge, "public_key": curve.point_to_hex(P), "signature": sig, "trace": trace}


def author_image(x_hex: str, cid: str) -> str:
    return curve.point_to_hex(lsag.key_image(int(x_hex, 16), f"author:{cid}"))


def find_mine(x_hex: str, items: list[dict]) -> list[str]:
    """Which complaints did I write? Checked locally by recomputing my author key image."""
    x = int(x_hex, 16)
    return [it["id"] for it in items if it.get("author_image") and
            curve.point_to_hex(lsag.key_image(x, f"author:{it['id']}")) == it["author_image"]]


def verify_chain_with_records(entries: list[dict], records: dict) -> dict:
    """Used by /verify in the browser: same chain.py code the server runs."""
    from ccb.crypto import chain
    ok, bad = chain.verify_chain(entries)
    if ok:
        for i, e in enumerate(entries):
            if e["kind"] == "complaint" and e["complaint_id"] in records:
                if sha(canonical_json(records[e["complaint_id"]])) != e["payload_hash"]:
                    ok, bad = False, i
                    break
    return {"ok": ok, "bad_index": bad, "length": len(entries),
            "head": entries[-1]["hash"] if entries else chain.GENESIS}


def demo_playground(ring_size: int = 5) -> dict:
    """For the 'Under the hood' page: throwaway keys only, nothing is stored or sent."""
    import time
    keys = [lsag.keygen() for _ in range(ring_size)]
    ring = [P for _, P in keys]
    x, P = keys[2]
    msg = hashlib.sha256(b"demo message").digest()
    t0 = time.time()
    sig = lsag.sign(msg, ring, 2, x, ["round:DEMO", "target:staff:X:DEMO"], "demo")
    t1 = time.time()
    ok = lsag.verify(msg, ring, sig, ["round:DEMO", "target:staff:X:DEMO"])
    t2 = time.time()
    sig2 = lsag.sign(hashlib.sha256(b"another message").digest(), ring, 2, x, ["round:DEMO", "target:staff:Y:DEMO"], "demo")
    other = lsag.sign(msg, ring, 0, keys[0][0], ["round:DEMO", "target:staff:X:DEMO"], "demo")
    tampered = dict(sig, c0=f"{(int(sig['c0'], 16) + 1) % curve.N_ORDER:064x}")
    B = curve.hash_to_point("round:DEMO")
    return {
        "ring": [curve.point_to_hex(Q) for Q in ring], "signer": 2, "private_key": f"{x:064x}", "public_key": curve.point_to_hex(P),
        "ring_hash": lsag.ring_hash(ring, "demo"), "base_point_round": curve.point_to_hex(B),
        "signature": sig, "verify": ok, "verify_tampered": lsag.verify(msg, ring, tampered, ["round:DEMO", "target:staff:X:DEMO"]),
        "sign_ms": round((t1 - t0) * 1000), "verify_ms": round((t2 - t1) * 1000),
        "same_round_image_again": sig2["key_images"]["round:DEMO"], "different_target_image": sig2["key_images"]["target:staff:Y:DEMO"],
        "other_student_round_image": other["key_images"]["round:DEMO"],
    }
