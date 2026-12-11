"""Runs on the student's device. The private key stays in the key file."""
import sys,json,secrets,datetime as dt,urllib.request as u,http.cookiejar,getpass
from ccb.crypto import lsag,blind,curve
from ccb.crypto.encoding import canonical_json as cj,sha
S,D="http://127.0.0.1:5000","http://127.0.0.1:5001"
opener=u.build_opener(u.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(url,body=None):
    try: return json.load(opener.open(u.Request(url,json.dumps(body).encode() if body else None,{"Content-Type":"application/json"})))
    except u.HTTPError as e: sys.exit(e.read().decode())
def make_record(target,text,category="other",escrow=False,day=None):
    day=day or dt.date.today(); half=f"{day.year}-S{1 if day.month<7 else 2}"
    return dict(version=1,ring_id="college",round_id=f"{half}-M{day.month:02}",semester=half,target_id=target,category=category,role="other",when=None,where=None,witnesses=None,text=text,lang="en",committee_only=None,evidence_hash=None,escrow=escrow,timestamp_day=str(day),nonce=secrets.token_hex(32))
def sign_record(r,ring,x):
    m=bytes.fromhex(sha(cj(r))); cid=m.hex()[:32]
    ctx=[f"round:{r['round_id']}",f"target:{r['target_id']}:{r['semester']}",f"endorse:{cid}",f"author:{cid}"]
    return {"complaint":r,"signature":lsag.sign(m,ring,ring.index(curve.scalar_mult(x,curve.G)),x,ctx)}
def sign_endorse(cid,ring,x):
    return {"signature":lsag.sign(bytes.fromhex(sha(b"CCB-ENDORSE"+cid.encode())),ring,ring.index(curve.scalar_mult(x,curve.G)),x,[f"endorse:{cid}"])}
def get_ring():
    d=call(S+"/api/rings/college"); ring=[curve.point_from_hex(h) for h in d["members"]]
    if lsag.ring_hash(ring)!=call(S+"/api/board")["ring_hashes"]["college"]: sys.exit("Ring does not match the published hash. Not signing.")
    return ring
def main():
    cmd=sys.argv[1]; keyfile=input("Key file name: ")
    if cmd=="register":
        call(D+"/desk/login",{"usn":input("USN: "),"password":getpass.getpass()})
        pub=call(D+"/desk/pubkey"); t=secrets.token_bytes(32); b,r=blind.blind(t,pub); x,P=lsag.keygen()
        sig=blind.unblind(int(call(D+"/desk/issue",{"blinded_msg":str(b)})["blinded_sig"]),r,pub)
        json.dump({"x":f"{x:064x}"},open(keyfile,"x"))
        print(call(S+"/api/register",{"public_key":curve.point_to_hex(P),"token":t.hex(),"token_sig":str(sig),"ring_ids":["college"]}))
        return
    x=int(json.load(open(keyfile))["x"],16)
    if cmd=="submit":
        r=make_record(input("Target ID (e.g. staff:CS-042): "),input("What happened: "),input("Category: ") or "other",input("Hold until someone else reports them? y/n: ")=="y")
        print(call(S+"/api/complaints",sign_record(r,get_ring(),x)))
    elif cmd=="endorse":
        cid=input("Complaint ID: "); print(call(f"{S}/api/complaints/{cid}/endorse",sign_endorse(cid,get_ring(),x)))
if __name__=="__main__": main()
