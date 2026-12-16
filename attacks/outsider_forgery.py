"""Sign with a key that is not in the ring."""
from _harness import env, complaint, submit, sign_record, expect
from ccb.crypto import lsag
e = env()
x, P = lsag.keygen()
body = sign_record(complaint(e), [P] + e.ring[1:], x)
body["signature"]["ring_hash"] = lsag.ring_hash(e.ring)
expect("outsider forgery", submit(e, body).get("error"), "bad_signature")
