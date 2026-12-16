"""Registration / verification desk (spec 5.7, port 5001). The only server with a login.

It checks a student's USN once and blind-signs a token it never sees. It shares nothing
with the complaint server except its RSA public key (data/desk_pub.json).
"""
import hmac
import json
import logging
import os
import secrets
import sqlite3

from flask import Flask, request, jsonify, session

from .. import config as C
from ..crypto import blind

USERS = {f"USN{i:03}": "demo" for i in range(1, 31)}      # mock college records


def load_or_create_desk_keys(data_dir, bits=2048):
    os.makedirs(data_dir, exist_ok=True)
    priv_p, pub_p = os.path.join(data_dir, "desk_key.json"), os.path.join(data_dir, "desk_pub.json")
    if not os.path.exists(priv_p):
        print(f"Generating the desk's {bits}-bit RSA key (Miller-Rabin, from scratch). This takes a few seconds…")
        pub, priv = blind.desk_keygen(bits)
        fd = os.open(priv_p, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as f:
            json.dump(priv, f)
        json.dump(pub, open(pub_p, "w"))
    return json.load(open(pub_p)), json.load(open(priv_p))


def create_desk_app(pub, priv, db=":memory:", users=USERS, app_origin=None, secure_cookie=False):
    app = Flask(__name__)
    app.secret_key = secrets.token_bytes(32)
    app.config.update(SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SECURE=secure_cookie,
                      MAX_CONTENT_LENGTH=16_000)
    app_origin = app_origin or os.getenv("APP_ORIGIN", "http://127.0.0.1:5000")
    q = sqlite3.connect(db, check_same_thread=False, isolation_level=None)
    q.execute("create table if not exists issued(usn text primary key)")     # who has joined; never what they got
    app.db = q

    @app.after_request
    def cors(resp):
        if request.headers.get("Origin") == app_origin:
            resp.headers["Access-Control-Allow-Origin"] = app_origin
            resp.headers["Access-Control-Allow-Credentials"] = "true"
            resp.headers["Access-Control-Allow-Headers"] = "Content-Type"
            resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
            resp.headers["Vary"] = "Origin"
        resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.route("/desk/<path:_p>", methods=["OPTIONS"])
    def preflight(_p):
        return "", 204

    def bad(code, detail, status=400):
        return jsonify(error=code, detail=detail), status

    @app.get("/healthz")
    def healthz():
        return jsonify(ok=True)

    @app.post("/desk/login")
    def login():
        d = request.get_json(silent=True) or {}
        usn = str(d.get("usn", "")).strip().upper()
        if not hmac.compare_digest(users.get(usn, "\0").encode(), str(d.get("password", "")).encode()):
            return bad("bad_login", "wrong USN or college password", 401)
        session.clear()
        session["usn"] = usn
        joined = q.execute("select 1 from issued where usn=?", (usn,)).fetchone() is not None
        return jsonify(ok=True, already_issued=joined)

    @app.post("/desk/logout")
    def logout():
        session.clear()
        return jsonify(ok=True)

    @app.get("/desk/pubkey")
    def pubkey():
        return jsonify(n=str(pub["n"]), e=pub["e"])

    @app.post("/desk/issue")
    def issue():
        if "usn" not in session:
            return bad("login_required", "sign in at the desk first", 401)
        m = (request.get_json(silent=True) or {}).get("blinded_msg")
        if not (isinstance(m, str) and m.isdigit() and 0 < int(m) < pub["n"]):
            return bad("bad_request", "blinded_msg must be a decimal number below N")
        try:
            q.execute("insert into issued values(?)", (session["usn"],))
        except sqlite3.IntegrityError:
            return bad("already_issued", "this USN already has a token")
        sig = blind.sign_blinded(int(m), priv)
        session.clear()                                   # one token per login, nothing kept
        return jsonify(blinded_sig=str(sig))

    return app


def production_app():
    """WSGI entry point. With DESK_KEY_SEED set (≥32 random bytes), the RSA key is re-derived from it on
    every start, for hosts without a persistent disk; otherwise it lives in CCB_DATA_DIR."""
    logging.getLogger("werkzeug").disabled = True
    seed = os.getenv("DESK_KEY_SEED")
    if seed:
        pub, priv = blind.desk_keygen_from_seed(seed.encode())
        os.makedirs(C.DATA_DIR, exist_ok=True)
    else:
        pub, priv = load_or_create_desk_keys(C.DATA_DIR)
    return create_desk_app(pub, priv, os.path.join(C.DATA_DIR, "desk.db"),
                           secure_cookie=os.getenv("SECURE_COOKIES") == "1")


if __name__ == "__main__":
    app = production_app()
    print("Desk: http://127.0.0.1:5001")
    app.run(host=os.getenv("HOST", "127.0.0.1"), port=int(os.getenv("PORT", "5001")))
