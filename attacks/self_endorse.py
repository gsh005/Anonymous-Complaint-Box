"""Author endorses their own complaint."""
from _harness import env, complaint, submit, sign_record, sign_endorse, expect
e = env()
cid = submit(e, sign_record(complaint(e), e.ring, e.xs[0]))["complaint_id"]
r = e.c.post(f"/api/complaints/{cid}/endorse", json=sign_endorse(cid, e.ring, e.xs[0])).json
expect("self endorse", r.get("error"), "duplicate_endorsement")
