"""Edit DB rows directly: a chain entry, then a stored complaint record."""
import json
from _harness import env, complaint, submit, sign_record, expect
from ccb.crypto import chain
e = env()
for i in range(3):
    submit(e, sign_record(complaint(e, f"staff:T{i}"), e.ring, e.xs[i]))
e.app.db.execute("update chain set entry=json_set(entry,'$.day','2020-01-01') where seq=1")
entries = [json.loads(r[0]) for r in e.app.db.execute("select entry from chain order by seq")]
expect("tamper chain row", chain.verify_chain(entries), ((False, 1),))
e2 = env()
cids = [submit(e2, sign_record(complaint(e2, f"staff:T{i}"), e2.ring, e2.xs[i]))["complaint_id"] for i in range(3)]
e2.app.db.execute("update complaint set record=json_set(record,'$.text','nothing happened') where id=?", (cids[2],))
b = e2.c.get("/api/board").json
expect("tamper complaint row", (b["chain_ok"], b["chain_bad_index"]), ((False, 2),))
