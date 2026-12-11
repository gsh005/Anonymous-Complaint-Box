"""Server serves a ring that differs from the published hash (e.g. to single someone out).
The client-side check (ccb/client_core.check_ring, used by the browser and the CLI) must refuse."""
from _harness import env, expect
from ccb import client_core
from ccb.crypto import curve
e = env()
published = e.c.get("/api/board").json["ring_hashes"]["college"]
real = e.c.get("/api/rings/college").json["members"]
x = e.xs[0]
mine = curve.point_to_hex(curve.scalar_mult(x, curve.G))
fake = [mine] + [client_core.keygen()["public_key"] for _ in range(4)]   # victim + attacker keys
try:
    client_core.sign_complaint(client_core.make_record("staff:A", "t", day=e.clock[0]), fake, published, 3, f"{x:064x}")
    got = "signed"
except ValueError as err:
    got = str(err).split(":")[0]
expect("fake ring", got, "ring_hash_mismatch")
assert client_core.check_ring(real, published, 3)
