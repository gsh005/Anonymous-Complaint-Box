"""Runs on the student's own computer (127.0.0.1:5002). Keys never leave it."""
import os,re,json,secrets,hashlib,hmac,logging
from flask import Flask,request,session,redirect,render_template,abort
from tools import client as C
from ccb.crypto import lsag,blind,curve
app=Flask(__name__,template_folder="."); app.secret_key=secrets.token_bytes(32)
app.config["SESSION_COOKIE_SAMESITE"]="Strict"
KEYS={}
def path(name):
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,40}",name): abort(400)
    return f"data/keys/{name}.json"
def derive(phrase,salt):
    k=hashlib.pbkdf2_hmac("sha256",phrase.encode(),salt,600_000,64); return int.from_bytes(k[:32],"big"),k[32:]
WORDS={"bad_login":"Wrong USN or college password. For the demo use USN001 and demo.","already_issued":"This USN has already joined. Use “I already joined”, or try another USN.",
 "duplicate_round":"You have already filed a complaint this month.","duplicate_target":"You have already reported this person this semester.","duplicate_endorsement":"You already agreed, or this is your own complaint.","ring_too_small":"At least 3 students must join first."}
def page(name,msg="",**kw):
    msg=next((v for k,v in WORDS.items() if k in msg),msg)
    session.setdefault("csrf",secrets.token_hex(16))
    return render_template("app.html",page=name,msg=msg,csrf=session["csrf"],me=session.get("sid") in KEYS,**kw)
@app.before_request
def guard():
    if request.host not in ("127.0.0.1:5002","localhost:5002"): abort(403)
    if request.method=="POST" and request.form.get("csrf")!=session.get("csrf"): abort(403)
    if request.path not in ("/","/login","/register") and session.get("sid") not in KEYS: return redirect("/")
def unlock(x):
    session["sid"]=secrets.token_hex(16); KEYS[session["sid"]]=x
    return redirect("/board")
@app.get("/")
def home(): return page("login")
@app.post("/register")
def register():
    f=request.form; file=path(f["name"])
    if os.path.exists(file): return page("login","That nickname is taken.")
    try:
        C.call(C.D+"/desk/login",{"usn":f["usn"].strip().upper(),"password":f["password"].strip()})
        pub=C.call(C.D+"/desk/pubkey"); t=secrets.token_bytes(32); b,r=blind.blind(t,pub); x,P=lsag.keygen()
        sig=blind.unblind(int(C.call(C.D+"/desk/issue",{"blinded_msg":str(b)})["blinded_sig"]),r,pub)
        salt=secrets.token_bytes(16); pad,mk=derive(f["phrase"],salt); ct=(x^pad).to_bytes(32,"big")
        os.makedirs("data/keys",exist_ok=True)
        json.dump({"salt":salt.hex(),"ct":ct.hex(),"mac":hmac.new(mk,ct,"sha256").hexdigest()},open(file,"x"))
        C.call(C.S+"/api/register",{"public_key":curve.point_to_hex(P),"token":t.hex(),"token_sig":str(sig),"ring_ids":["college"]})
    except SystemExit as e: return page("login",f"Registration failed: {e}")
    return unlock(x)
@app.post("/login")
def login():
    try:
        k=json.load(open(path(request.form["name"]))); ct=bytes.fromhex(k["ct"])
        pad,mk=derive(request.form["phrase"],bytes.fromhex(k["salt"]))
        if hmac.compare_digest(hmac.new(mk,ct,"sha256").hexdigest(),k["mac"]): return unlock(int.from_bytes(ct,"big")^pad)
    except FileNotFoundError: pass
    return page("login","Wrong nickname or secret password.")
@app.get("/logout")
def logout():
    KEYS.pop(session.get("sid"),None); session.clear(); return redirect("/")
def board_page(msg=""):
    try: return page("board",msg,b=C.call(C.S+"/api/board"))
    except SystemExit as e: return page("login",str(e))
app.get("/board")(board_page)
@app.route("/file",methods=["GET","POST"])
def file_complaint():
    if request.method=="GET": return page("file")
    f=request.form
    r=C.make_record(f"{f['role']}:{f['who'].strip().upper()}",f["text"],f["category"],"escrow" in f)
    r.update(role=f["role"],evidence_hash=f["evidence_hash"] or None,**{k:f[k] or None for k in ("when","where","witnesses")})
    try: out=C.call(C.S+"/api/complaints",C.sign_record(r,C.get_ring(),KEYS[session["sid"]]))
    except (SystemExit,ValueError) as e: return board_page(f"Not sent: {e}")
    return board_page(f"Sent. Status: {out['status']}. Complaint ID: {out['complaint_id']}")
@app.post("/endorse/<cid>")
def endorse(cid):
    if not re.fullmatch("[0-9a-f]{32}",cid): abort(400)
    try: C.call(f"{C.S}/api/complaints/{cid}/endorse",C.sign_endorse(cid,C.get_ring(),KEYS[session["sid"]]))
    except (SystemExit,ValueError) as e: return board_page(f"Not endorsed: {e}")
    return board_page("Endorsed.")
if __name__=="__main__":
    logging.getLogger("werkzeug").disabled=True; app.run(port=5002)
