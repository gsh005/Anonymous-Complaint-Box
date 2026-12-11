"""Same student endorses twice."""
from _harness import env, complaint, submit, sign_record, sign_endorse, expect
e = env()
cid = submit(e, sign_record(complaint(e), e.ring, e.xs[0]))["complaint_id"]
assert e.c.post(f"/api/complaints/{cid}/endorse", json=sign_endorse(cid, e.ring, e.xs[1])).json["endorsements"] == 1
r = e.c.post(f"/api/complaints/{cid}/endorse", json=sign_endorse(cid, e.ring, e.xs[1])).json
expect("double endorse", r.get("error"), "duplicate_endorsement")
