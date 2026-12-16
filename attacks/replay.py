"""Resubmit a stored complaint."""
from _harness import env, complaint, submit, sign_record, expect
e = env()
body = sign_record(complaint(e), e.ring, e.xs[0])
assert submit(e, body)["status"] == "pending"
expect("replay", submit(e, body).get("error"), ("replay", "duplicate_round"))
