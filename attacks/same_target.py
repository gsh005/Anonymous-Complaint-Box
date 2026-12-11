"""Second complaint against the same person this semester, in a new round."""
import datetime as dt
from _harness import env, complaint, submit, sign_record, expect
e = env()
submit(e, sign_record(complaint(e), e.ring, e.xs[0]))
e.clock[0] = e.clock[0] + dt.timedelta(days=31)
expect("same target", submit(e, sign_record(complaint(e), e.ring, e.xs[0])).get("error"), "duplicate_target")
