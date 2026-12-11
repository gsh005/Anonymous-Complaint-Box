import json,datetime as dt,secrets,pytest
from ccb import config
from ccb.server import complaint_app as app_mod
from ccb.crypto import lsag,blind,curve
from tools.client import make_record,sign_record,sign_endorse
PUB,PRIV=blind.desk_keygen(1024)   # small key keeps tests fast
@pytest.fixture
def env(monkeypatch):
    monkeypatch.setattr(app_mod,"MIN_RING_SIZE",3)
    clock=[dt.date(2026,11,1)]
    app=app_mod.create_app(desk_pub=PUB,today=lambda:clock[0]); app.testing=True; c=app.test_client(); xs=[]
    for _ in range(5):
        x,P=lsag.keygen(); t=secrets.token_bytes(32); b,r=blind.blind(t,PUB)
        s=blind.unblind(blind.sign_blinded(b,PRIV),r,PUB)
        assert c.post("/api/register",json={"public_key":curve.point_to_hex(P),"token":t.hex(),"token_sig":str(s)}).json["ok"]
        xs.append(x)
    ring=[curve.point_from_hex(h) for h in c.get("/api/rings/college").json["members"]]
    return c,app,ring,xs,clock
def test_vectors():
    assert curve.scalar_mult(2,curve.G).x==0xC6047F9441ED7D6D3045406E95C07CD85C778E4B8CEF3CA7ABAC09B95C709EE5
    assert curve.scalar_mult(curve.N_ORDER,curve.G)==curve.Point.INFINITY
def test_attacks_and_flow(env):
    c,app,ring,x,clock=env
    new=lambda t="staff:A",**k:make_record(t,"hello",day=clock[0],**k)
    post=lambda body:c.post("/api/complaints",json=body).json
    good=sign_record(new(),ring,x[0])
    edited=json.loads(json.dumps(good)); edited["complaint"]["text"]="hellO"
    assert post(edited)["error"]=="bad_signature"
    ox,oP=lsag.keygen()
    forged=sign_record(new(),[oP]+ring[1:],ox); forged["signature"]["ring_hash"]=lsag.ring_hash(ring)
    assert post(forged)["error"]=="bad_signature"
    cid=post(good)["complaint_id"]
    assert post(good)["error"]=="replay"
    assert post(sign_record(new("staff:B"),ring,x[0]))["error"]=="duplicate_round"
    end=lambda k:c.post(f"/api/complaints/{cid}/endorse",json=sign_endorse(cid,ring,x[k])).json
    assert end(0)["error"]=="duplicate_endorsement"
    assert end(1)["endorsements"]==1 and end(1)["error"]=="duplicate_endorsement"
    end(2); end(3)
    assert c.get("/api/board").json["items"][0]["status"]=="pending"
    clock[0]=dt.date(2026,11,4)
    assert c.get("/api/board").json["items"][0]["status"]=="actionable"
    clock[0]=dt.date(2026,12,1)
    assert post(sign_record(new(),ring,x[0]))["error"]=="duplicate_target"
    assert post(sign_record(new("staff:Z",escrow=True),ring,x[1]))["status"]=="escrowed"
    assert post(sign_record(new("staff:Z"),ring,x[2]))["status"]=="pending"
    assert b"Log check passed" in c.get("/").data
    app.db.execute("update complaint set record=json_set(record,'$.text','changed') where id=?",(cid,))
    assert c.get("/api/board").json["chain_ok"] is False
