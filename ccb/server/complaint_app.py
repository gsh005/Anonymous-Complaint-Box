import os,json,sqlite3,time,datetime as dt,logging,threading
from flask import Flask,request,jsonify,render_template
from ..config import *
from ..crypto import lsag,blind,chain,curve
from ..crypto.encoding import canonical_json as cj,sha
FIELDS={"version","ring_id","round_id","semester","target_id","category","role","when","where","witnesses","text","lang","committee_only","evidence_hash","escrow","timestamp_day","nonce"}
class Err(Exception): pass
def create_app(db=":memory:",desk_pub=None,today=dt.date.today):
    app=Flask(__name__,template_folder="../web"); app.config["MAX_CONTENT_LENGTH"]=MAX_BODY_BYTES
    q=sqlite3.connect(db,check_same_thread=False,isolation_level=None); app.db=q
    q.executescript("""create table if not exists ring(pk text primary key);create table if not exists token(t text primary key);
    create table if not exists image(ctx text,img text,primary key(ctx,img));
    create table if not exists complaint(id text primary key,record text,sig text,status text,priority real);
    create table if not exists chain(seq integer primary key,entry text);""")
    lock=threading.Lock(); hits={}
    def ring(): return [curve.point_from_hex(r[0]) for r in q.execute("select pk from ring order by pk")]
    def entries(): return [json.loads(r[0]) for r in q.execute("select entry from chain order by seq")]
    def log(kind,cid,payload,sig):
        es=entries(); e={"seq":len(es),"kind":kind,"complaint_id":cid,"payload_hash":sha(cj(payload)),"signature_hash":sha(cj(sig)),"day":str(today())}
        e["hash"]=chain.entry_hash(es[-1]["hash"] if es else chain.GENESIS,e)
        q.execute("insert into chain values(?,?)",(e["seq"],json.dumps(e))); return e["seq"]
    def seen(ctx,img): return q.execute("select 1 from image where ctx=? and img=?",(ctx,img)).fetchone()
    def check(msg,sig,contexts,code=None):
        R=ring()
        if sig.get("ring_id")!="college" or sig.get("ring_hash")!=lsag.ring_hash(R): raise Err("ring_mismatch")
        if len(R)<MIN_RING_SIZE: raise Err("ring_too_small")
        if len(sig["s"])!=len(R): raise Err("bad_request")
        if set(sig["key_images"])!=set(contexts): raise Err("bad_signature")  # edited records change the contexts
        for h in sig["key_images"].values(): curve.point_from_hex(h)
        if not lsag.verify(msg,R,sig,contexts): raise Err("bad_signature")
    @app.before_request
    def limit():
        if request.method=="POST":
            k=(request.remote_addr,int(time.time()//60))   # memory only, never stored
            for old in [h for h in hits if h[1]!=k[1]]: del hits[old]
            hits[k]=hits.get(k,0)+1
            if hits[k]>RATE_LIMIT_PER_MIN and not app.testing and not DEMO_MODE: return jsonify(error="rate_limited",detail=""),429
    @app.errorhandler(Err)
    def err(e): return jsonify(error=str(e),detail=str(e).replace("_"," ")),400
    for X in (ValueError,KeyError,TypeError,AttributeError):
        app.register_error_handler(X,lambda e:(jsonify(error="bad_request",detail="malformed"),400))
    @app.post("/api/register")
    def register():
        d=request.get_json(); t=bytes.fromhex(d["token"]); curve.point_from_hex(d["public_key"])
        with lock:
            if len(t)!=32 or not blind.verify_token(t,int(d["token_sig"]),desk_pub): raise Err("bad_token")
            if q.execute("select 1 from token where t=?",(t.hex(),)).fetchone(): raise Err("token_used")
            if q.execute("select 1 from ring where pk=?",(d["public_key"],)).fetchone(): raise Err("key_exists")
            if len(ring())>=MAX_RING_SIZE: raise Err("ring_full")
            q.execute("insert into token values(?)",(t.hex(),)); q.execute("insert into ring values(?)",(d["public_key"],))
        return jsonify(ok=True)
    @app.get("/api/rings/college")
    def get_ring():
        R=ring(); return jsonify(ring_id="college",members=[curve.point_to_hex(P) for P in R],ring_hash=lsag.ring_hash(R))
    @app.post("/api/complaints")
    def submit():
        d=request.get_json(); r,sig=d["complaint"],d["signature"]
        if set(r)!=FIELDS or r["ring_id"]!="college" or len(r["text"])>MAX_TEXT_CHARS or len(sig["s"])>MAX_RING_SIZE: raise Err("bad_request")
        day=today(); half=f"{day.year}-S{1 if day.month<7 else 2}"
        if r["semester"]!=half or r["round_id"]!=f"{half}-M{day.month:02}": raise Err("wrong_round")
        if r["timestamp_day"] not in (str(day),str(day-dt.timedelta(1))): raise Err("stale")
        msg=bytes.fromhex(sha(cj(r))); cid=msg.hex()[:32]
        ctx=[f"round:{r['round_id']}",f"target:{r['target_id']}:{r['semester']}",f"endorse:{cid}",f"author:{cid}"]
        with lock:
            if q.execute("select 1 from complaint where id=? or json_extract(record,'$.nonce')=?",(cid,r["nonce"])).fetchone(): raise Err("replay")
            im=sig["key_images"]
            if seen(ctx[0],im[ctx[0]]): raise Err("duplicate_round")
            if seen(ctx[1],im[ctx[1]]): raise Err("duplicate_target")
            check(msg,sig,ctx)
            for c in ctx[:3]: q.execute("insert into image values(?,?)",(c,im[c]))
            try:
                from ..ml.model import score
                pr=score(r)["priority"]
            except Exception: pr=None
            st="escrowed" if r["escrow"] else "pending"
            q.execute("insert into complaint values(?,?,?,?,?)",(cid,json.dumps(r),json.dumps(sig),st,pr))
            seq=log("complaint",cid,r,sig)
            same="from complaint where json_extract(record,'$.target_id')=? and json_extract(record,'$.semester')=?"
            key=(r["target_id"],r["semester"])
            if q.execute("select count(*) "+same,key).fetchone()[0]>=ESCROW_RELEASE_COUNT:
                for (i,) in q.execute("select id "+same+" and status='escrowed'",key).fetchall():
                    q.execute("update complaint set status='pending' where id=?",(i,)); log("status",i,"pending",{})
                st="pending"
        return jsonify(complaint_id=cid,status=st,chain_seq=seq)
    def count(cid): return q.execute("select count(*) from chain where json_extract(entry,'$.kind')='endorsement' and json_extract(entry,'$.complaint_id')=?",(cid,)).fetchone()[0]
    @app.post("/api/complaints/<cid>/endorse")
    def endorse(cid):
        sig=request.get_json()["signature"]; c=f"endorse:{cid}"
        with lock:
            if not q.execute("select 1 from complaint where id=? and status!='escrowed'",(cid,)).fetchone(): raise Err("not_found")
            if seen(c,sig["key_images"][c]): raise Err("duplicate_endorsement")
            check(bytes.fromhex(sha(b"CCB-ENDORSE"+cid.encode())),sig,[c])
            q.execute("insert into image values(?,?)",(c,sig["key_images"][c])); log("endorsement",cid,cid,sig)
        return jsonify(endorsements=count(cid))
    def board_data():
        items=[]
        with lock:
            for cid,rec,st in q.execute("select id,record,status from complaint where status!='escrowed'").fetchall():
                n=count(cid); first=next(e for e in entries() if e["complaint_id"]==cid and e["kind"]=="complaint")
                if st=="pending" and n>=ENDORSEMENT_K and (today()-dt.date.fromisoformat(first["day"])).days>=WAITING_PERIOD_DAYS:
                    st="actionable"; q.execute("update complaint set status=? where id=?",(st,cid)); log("status",cid,st,{})
                items.append(dict(json.loads(rec),id=cid,status=st,endorsements=n))
            es=entries()
        ok=chain.verify_chain(es)[0]
        recs={i:sha(cj(json.loads(r))) for i,r in q.execute("select id,record from complaint")}
        ok=ok and all(recs.get(e["complaint_id"])==e["payload_hash"] for e in es if e["kind"]=="complaint")
        return {"items":items[::-1],"head_hash":es[-1]["hash"] if es else chain.GENESIS,"ring_hashes":{"college":lsag.ring_hash(ring())},"chain_ok":ok}
    @app.route("/committee",methods=["GET","POST"])
    def committee():
        a=request.authorization
        if not a or a.password!=os.getenv("COMMITTEE_PASSWORD","committee"):
            return "Committee sign-in needed",401,{"WWW-Authenticate":'Basic realm="committee"'}
        note=""
        if request.method=="POST":
            if request.headers.get("Origin") not in (None,request.host_url.rstrip("/")): return "blocked",403
            cid,new=request.form["id"],request.form.get("status")
            row=q.execute("select record from complaint where id=? and status!='escrowed'",(cid,)).fetchone()
            if not row: raise Err("not_found")
            f=request.files.get("evidence")
            if f:
                match=sha(f.read())==json.loads(row[0])["evidence_hash"]
                note="Evidence matches the signed hash." if match else "Evidence does NOT match."
                new="actionable" if match else None
            if new in ("actionable","under_investigation","closed_upheld","closed_not_upheld"):
                with lock:
                    q.execute("update complaint set status=? where id=?",(new,cid)); log("status",cid,new,{})
        data=board_data()
        data["items"].sort(key=lambda c:(c["status"].startswith("closed"),c["status"]!="actionable"))
        tables={"Registered public keys":q.execute("select pk from ring").fetchall(),
          "Used tokens":q.execute("select t from token").fetchall(),
          "Key images (context, image)":q.execute("select ctx,img from image").fetchall(),
          "Hash chain (seq, kind, complaint, hash)":[(e["seq"],e["kind"],e["complaint_id"],e["hash"]) for e in entries()]}
        return render_template("committee.html",note=note,tables=tables,**data)
    app.get("/api/board",endpoint="board")(lambda:jsonify(board_data()))
    app.get("/api/chain",endpoint="chain")(lambda:jsonify(entries()))
    app.get("/",endpoint="home")(lambda:render_template("board.html",k=ENDORSEMENT_K,**board_data()))
    return app
if __name__=="__main__":
    logging.getLogger("werkzeug").disabled=True
    pub=json.load(open("data/desk_pub.json"))
    print("Board: http://127.0.0.1:5000")
    create_app("data/complaints.db",pub).run(port=5000)
