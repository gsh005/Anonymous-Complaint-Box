"""Second complaint by the same student in the same round."""
from _harness import env, complaint, submit, sign_record, expect
e = env()
submit(e, sign_record(complaint(e, "staff:A"), e.ring, e.xs[0]))
expect("flood round", submit(e, sign_record(complaint(e, "staff:B"), e.ring, e.xs[0])).get("error"), "duplicate_round")
