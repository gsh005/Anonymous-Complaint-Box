"""An admin with full DB/server access posts a complaint without any ring key: they can only
make up a signature, which fails. (Inserting straight into the DB is caught by tamper_log.)"""
import secrets
from _harness import env, complaint, submit, expect
from ccb.client_core import record_message, complaint_contexts
from ccb.crypto import curve, lsag
e = env()
r = complaint(e)
_, cid = record_message(r)
ctx = complaint_contexts(r, cid)
fake = {"ring_id": "college", "ring_hash": lsag.ring_hash(e.ring), "c0": secrets.token_hex(32),
        "s": [secrets.token_hex(32) for _ in e.ring],
        "key_images": {c: curve.point_to_hex(curve.scalar_mult(secrets.randbelow(curve.N_ORDER), curve.G)) for c in ctx}}
expect("admin forgery", submit(e, {"complaint": r, "signature": fake}).get("error"), "bad_signature")
