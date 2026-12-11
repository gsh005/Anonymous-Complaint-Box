import json,os,secrets,sqlite3,hmac
from flask import Flask,request,jsonify,session
from ..crypto import blind
if not os.path.exists("data/desk_key.json"):
    os.makedirs("data",exist_ok=True); pub,priv=blind.desk_keygen()
    json.dump(priv,open("data/desk_key.json","w")); json.dump(pub,open("data/desk_pub.json","w"))
PRIV=json.load(open("data/desk_key.json")); PUB=json.load(open("data/desk_pub.json"))
USERS={f"USN{i:03}":"demo" for i in range(1,31)}   # mock college records
db=sqlite3.connect("data/desk.db",check_same_thread=False,isolation_level=None)
db.execute("create table if not exists issued(usn text primary key)")
app=Flask(__name__); app.secret_key=secrets.token_bytes(32)
@app.post("/desk/login")
def login():
    d=request.get_json()
    if not hmac.compare_digest(USERS.get(d.get("usn"),"\0").encode(),str(d.get("password")).encode()): return jsonify(error="bad_login",detail=""),401
    session["usn"]=d["usn"]; return jsonify(ok=True)
@app.get("/desk/pubkey")
def pubkey(): return jsonify(PUB)
@app.post("/desk/issue")
def issue():
    if "usn" not in session: return jsonify(error="login_required",detail=""),401
    sig=blind.sign_blinded(int(request.get_json()["blinded_msg"]),PRIV)
    try: db.execute("insert into issued values(?)",(session["usn"],))
    except sqlite3.IntegrityError: return jsonify(error="already_issued",detail=""),400
    return jsonify(blinded_sig=str(sig))
if __name__=="__main__": app.run(port=5001)
