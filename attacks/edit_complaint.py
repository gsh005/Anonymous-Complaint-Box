"""Change one character after signing."""
from _harness import env, complaint, submit, sign_record, copy, expect
e = env()
body = copy(sign_record(complaint(e), e.ring, e.xs[0]))
body["complaint"]["text"] = body["complaint"]["text"].replace("a", "A", 1)
expect("edit after signing", submit(e, body).get("error"), "bad_signature")
