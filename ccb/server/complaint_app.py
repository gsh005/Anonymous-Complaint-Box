"""Complaint server (spec 5.7, port 5000). No login, no cookies, no IP logging.

Also serves the built web app (ccb/web/dist) and the Python crypto sources that the
browser loads into Pyodide, so students sign with exactly the same code the server
verifies with.
"""
import base64
import datetime as dt
import hmac
import json
import logging
import os
import re
import secrets
import time
import threading

from flask import Flask, request, jsonify, send_from_directory, abort

from .. import config as C
from ..crypto import curve, blind, chain, hybrid_enc, lsag
from ..crypto.encoding import canonical_json, sha
from ..client_core import record_message, complaint_contexts, endorse_message, followup_message, identify_message
from . import policy, verifier
from .db import DB, Err
from .directory import TARGETS

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))          # .../ccb
DIST = os.path.join(ROOT, "web", "dist")
PY_FILES = {"ccb/__init__.py", "ccb/client_core.py", "ccb/crypto/__init__.py", "ccb/crypto/curve.py",
            "ccb/crypto/lsag.py", "ccb/crypto/blind.py", "ccb/crypto/chain.py", "ccb/crypto/encoding.py"}
SPA_ROUTES = ("/", "/register", "/unlock", "/submit", "/board", "/verify", "/help", "/how", "/committee", "/mine")
STATUS_ORDER = {"actionable": 0, "pending": 1, "under_investigation": 2, "closed_upheld": 3, "closed_not_upheld": 4}


def create_app(db=":memory:", desk_pub=None, today=dt.date.today, committee_priv=None,
               committee_password=None, min_ring_size=None, demo=None, desk_origin=None):
    app = Flask(__name__, static_folder=DIST, static_url_path="/static")
    app.config["MAX_CONTENT_LENGTH"] = C.MAX_BODY_BYTES
    store = DB(db)
    app.db = store.q
    app.store = store
    min_ring = C.MIN_RING_SIZE if min_ring_size is None else min_ring_size
    demo = C.DEMO_MODE if demo is None else demo
    committee_password = committee_password or os.getenv("COMMITTEE_PASSWORD", "committee")
    if committee_priv is None:
        committee_priv, _ = hybrid_enc.committee_keygen()
    committee_pub_hex = curve.point_to_hex(curve.scalar_mult(committee_priv, curve.G))
    desk_origin = desk_origin or os.getenv("DESK_ORIGIN", "http://127.0.0.1:5001")
    clock = {"offset": 0}
    models_dir = os.path.abspath(os.path.join(C.DATA_DIR, "models"))

    def day():
        return today() + dt.timedelta(days=clock["offset"])

    hits, challenges = {}, {}
    hits_lock = threading.Lock()

    # ------------------------------------------------------------------ plumbing
    @app.before_request
    def limit():
        if request.method == "POST":
            k = (request.remote_addr, int(time.time() // 60))   # memory only, never stored or logged
            with hits_lock:
                for old in [h for h in hits if h[1] != k[1]]:
                    del hits[old]
                hits[k] = hits.get(k, 0) + 1
                n = hits[k]
            if n > C.RATE_LIMIT_PER_MIN and not app.testing and not demo:
                return jsonify(error="rate_limited", detail="too many requests, wait a minute"), 429

    @app.after_request
    def headers(resp):
        resp.headers.pop("Set-Cookie", None)                    # rule 6: never set cookies
        resp.headers["Referrer-Policy"] = "no-referrer"
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["Permissions-Policy"] = "camera=(), geolocation=(), interest-cohort=()"
        resp.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'; worker-src 'self' blob:; "
            f"connect-src 'self' {desk_origin}; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
            "font-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        if request.path.startswith("/api/"):
            resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.errorhandler(Err)
    def err(e):
        return jsonify(error=e.code, detail=e.detail), e.status

    for X in (ValueError, KeyError, TypeError, AttributeError, IndexError):
        app.register_error_handler(X, lambda e: (jsonify(error="bad_request", detail="malformed request"), 400))
    app.register_error_handler(413, lambda e: (jsonify(error="too_large", detail="request body too large"), 413))
    app.register_error_handler(404, lambda e: (jsonify(error="not_found", detail="not found"), 404))

    def body():
        d = request.get_json(silent=True)
        if not isinstance(d, dict):
            raise Err("bad_request", "expected a JSON object")
        return d

    def ring_points():
        return [curve.point_from_hex(h) for h in store.ring_hex()]

    def current_ring_hash():
        return lsag.ring_hash(ring_points())

    # ------------------------------------------------------------------ public info
    @app.get("/api/config")
    def get_config():
        semester, round_id = verifier.round_for(day())
        return jsonify(min_ring_size=min_ring, endorsement_k=C.ENDORSEMENT_K, waiting_days=C.WAITING_PERIOD_DAYS,
                       escrow_release=C.ESCROW_RELEASE_COUNT, max_text=C.MAX_TEXT_CHARS, demo=demo,
                       committee_pub=committee_pub_hex, desk_url=desk_origin, today=str(day()),
                       round_id=round_id, semester=semester, categories=C.CATEGORIES, roles=C.ROLES,
                       places=C.PLACES, when=C.WHEN, witnesses=C.WITNESSES, langs=C.LANGS,
                       speech_models=[l for l in C.LANGS if os.path.exists(os.path.join(models_dir, f"vosk-{l}.tar.gz"))])

    @app.get("/models/<name>")
    def speech_model(name):
        """Self-hosted Vosk models for on-device speech-to-text (spec 8.4). See scripts/fetch_speech_models.sh."""
        if not re.fullmatch(r"vosk-(en|kn|hi)\.tar\.gz", name):
            abort(404)
        return send_from_directory(models_dir, name, mimetype="application/gzip")

    @app.get("/api/targets")
    def targets():
        return jsonify(TARGETS)

    @app.get("/api/round")
    def get_round():
        semester, round_id = verifier.round_for(day())
        return jsonify(round_id=round_id, semester=semester)

    @app.get("/api/rings")
    def rings():
        R = store.ring_hex()
        return jsonify([{"ring_id": "college", "scope": "college", "size": len(R), "ring_hash": current_ring_hash()}])

    @app.get("/api/rings/<ring_id>")
    def get_ring(ring_id):
        if ring_id != "college":
            raise Err("not_found", status=404)
        return jsonify(ring_id="college", members=store.ring_hex(), ring_hash=current_ring_hash())

    @app.get("/py/<path:p>")
    def py_source(p):
        if p not in PY_FILES:
            abort(404)
        d, f = os.path.split(os.path.join(os.path.dirname(ROOT), p))
        return send_from_directory(d, f, mimetype="text/x-python")

    # ------------------------------------------------------------------ registration (spec 7.1)
    @app.post("/api/register")
    def register():
        d = body()
        tok, ts, pk = d.get("token"), d.get("token_sig"), d.get("public_key")
        if not (isinstance(tok, str) and verifier.HEX64.fullmatch(tok) and isinstance(ts, str) and ts.isdigit()
                and len(ts) < 1000 and isinstance(pk, str) and verifier.POINT.fullmatch(pk)):
            raise Err("bad_request", "token, token_sig or public_key is malformed")
        if d.get("ring_ids", ["college"]) != ["college"]:
            raise Err("ring_not_allowed", "only the college ring exists in this build")
        try:
            curve.point_from_hex(pk)
        except ValueError:
            raise Err("bad_public_key")
        t = bytes.fromhex(tok)
        with store.lock:
            if not blind.verify_token(t, int(ts), desk_pub):
                raise Err("bad_token")
            if store.one("select 1 from token where t=?", tok):
                raise Err("token_used")
            if store.one("select 1 from ring where pk=?", pk):
                raise Err("key_exists")
            if len(store.ring_hex()) >= C.MAX_RING_SIZE:
                raise Err("ring_full")
            store.run("insert into token values(?)", tok)
            store.run("insert into ring values(?)", pk)
        return jsonify(ok=True, ring_size=len(store.ring_hex()), ring_hash=current_ring_hash())

    # ------------------------------------------------------------------ complaints (spec 7.2)
    @app.post("/api/complaints")
    def submit():
        d = body()
        r, sig = d.get("complaint"), d.get("signature")
        verifier.validate_record(r)                                            # 1
        msg, cid = record_message(r)
        ctx = complaint_contexts(r, cid)
        verifier.validate_signature_shape(sig, ctx)                            # 3 (shape before maths)
        today = day()
        with store.lock:
            ring = verifier.check_ring_and_verify(msg, sig, ctx, store.ring_hex(), min_ring)   # 2
            verifier.check_round(r, today)                                     # 4
            if store.one("select 1 from complaint where id=? or json_extract(record,'$.nonce')=?", cid, r["nonce"]):
                raise Err("replay")
            im = sig["key_images"]
            if store.seen(ctx[0], im[ctx[0]]):                                 # 5
                raise Err("duplicate_round")
            if store.seen(ctx[1], im[ctx[1]]):
                raise Err("duplicate_target")
            verifier.verify(msg, sig, ctx, ring)                               # 6
            for c in ctx:                                                      # 7
                store.add_image(c, im[c])
            pr, reasons, mv, dup = None, [], None, 0
            plain = {k: v for k, v in r.items() if k != "committee_only"}
            plain["has_committee_only"] = bool(r.get("committee_only"))
            try:
                from ..ml.model import score
                s = score(plain)
                pr, reasons, mv = s["priority"], s["reasons"], s["model_version"]
            except Exception:
                pass
            try:
                from ..ml.duplicate import is_near_duplicate
                recent = [json.loads(x) for (x,) in store.all(
                    "select record from complaint where json_extract(record,'$.round_id')=?", r["round_id"])]
                dup = int(is_near_duplicate(plain, [{k: v for k, v in x.items() if k != "committee_only"} for x in recent]))
            except Exception:
                pass
            st = "escrowed" if r["escrow"] else "pending"
            store.run("insert into complaint(id,record,sig,status,priority,reasons,model_version,duplicate) values(?,?,?,?,?,?,?,?)",
                      cid, json.dumps(r, ensure_ascii=False), json.dumps(sig), st, pr, json.dumps(reasons), mv, dup)
            seq = store.append("complaint", cid, r, sig, today)
            if cid in policy.release_escrow(store, r, today) or st == "pending":
                st = store.one("select status from complaint where id=?", cid)[0]
        return jsonify(complaint_id=cid, status=st, chain_seq=seq)

    @app.post("/api/complaints/<cid>/endorse")
    def endorse(cid):
        if not verifier.HEX32.fullmatch(cid):
            raise Err("bad_request")
        d = body()
        sig, c = d.get("signature"), f"endorse:{cid}"
        verifier.validate_signature_shape(sig, [c])
        with store.lock:
            row = store.one("select status from complaint where id=?", cid)
            if not row or row[0] == "escrowed":
                raise Err("not_found", status=404)
            if row[0].startswith("closed"):
                raise Err("closed")
            if store.seen(c, sig["key_images"][c]):
                raise Err("duplicate_endorsement")
            msg = endorse_message(cid)
            ring = verifier.check_ring_and_verify(msg, sig, [c], store.ring_hex(), min_ring)
            verifier.verify(msg, sig, [c], ring)
            store.add_image(c, sig["key_images"][c])
            store.append("endorsement", cid, {"complaint_id": cid}, sig, day())
            st = policy.refresh(store, cid, day())
        return jsonify(endorsements=store.endorsements(cid), status=st)

    def item(cid, rec, st, full=False):
        rec = json.loads(rec) if isinstance(rec, str) else rec
        filed, seq = store.filed_day(cid)
        sig = json.loads(store.one("select sig from complaint where id=?", cid)[0])
        it = {"id": cid, "status": st, "endorsements": store.endorsements(cid), "filed_day": filed, "chain_seq": seq,
              "author_image": sig["key_images"].get(f"author:{cid}"),
              "followups": store.one("select count(*) from followup where complaint_id=?", cid)[0],
              "record": rec}
        return it

    def board_data(status=None):
        today = day()
        with store.lock:
            rows = store.all("select id from complaint where status!='escrowed'")
            for (cid,) in rows:
                policy.refresh(store, cid, today)
            q = "select id,record,status from complaint where status!='escrowed'"
            args = ()
            if status:
                q += " and status=?"
                args = (status,)
            items = [item(*row) for row in store.all(q, *args)]
            es = store.entries()
            sealed = store.one("select count(*) from complaint where status='escrowed'")[0]
        ok, bad = chain.verify_chain(es)
        if ok:
            recs = {i: sha(canonical_json(json.loads(r))) for i, r in store.all("select id,record from complaint")}
            for i, e in enumerate(es):
                if e["kind"] == "complaint" and recs.get(e["complaint_id"]) != e["payload_hash"]:
                    ok, bad = False, i
                    break
        items.sort(key=lambda x: x["chain_seq"] or 0, reverse=True)
        return {"items": items, "head_hash": es[-1]["hash"] if es else chain.GENESIS,
                "ring_hashes": {"college": current_ring_hash()}, "ring_sizes": {"college": len(store.ring_hex())},
                "chain_ok": ok, "chain_bad_index": bad, "chain_length": len(es), "sealed": sealed, "today": str(today)}

    @app.get("/api/board")
    def board():
        st = request.args.get("status")
        if st and st not in C.STATUSES:
            raise Err("bad_request")
        return jsonify(board_data(st))

    @app.get("/api/complaints/<cid>")
    def get_complaint(cid):
        if not verifier.HEX32.fullmatch(cid):
            raise Err("bad_request")
        with store.lock:
            policy.refresh(store, cid, day()) if store.one("select 1 from complaint where id=?", cid) else None
            row = store.one("select id,record,status from complaint where id=? and status!='escrowed'", cid)
            if not row:
                raise Err("not_found", status=404)
            it = item(*row)
        it["followup_list"] = followups_of(cid)
        return jsonify(it)

    def followups_of(cid):
        out = []
        for q_id, question, d in store.all("select q_id,question,day from followup where complaint_id=? order by rowid", cid):
            out.append({"q_id": q_id, "question": question, "day": d,
                        "answers": [{"text": t, "day": ad} for t, ad in store.all("select text,day from answer where q_id=? order by rowid", q_id)]})
        return out

    @app.get("/api/complaints/<cid>/followups")
    def get_followups(cid):
        if not verifier.HEX32.fullmatch(cid):
            raise Err("bad_request")
        return jsonify(followups_of(cid))

    @app.post("/api/complaints/<cid>/followups/<q_id>/answer")
    def answer(cid, q_id):
        d = body()
        text, sig, c = d.get("text"), d.get("signature"), f"author:{cid}"
        if not (isinstance(text, str) and 0 < len(text) <= C.MAX_TEXT_CHARS):
            raise Err("bad_request", "answer text missing or too long")
        verifier.validate_signature_shape(sig, [c])
        with store.lock:
            row = store.one("select sig from complaint where id=?", cid)
            if not row or not store.one("select 1 from followup where q_id=? and complaint_id=?", q_id, cid):
                raise Err("not_found", status=404)
            if sig["key_images"][c] != json.loads(row[0])["key_images"][c]:
                raise Err("not_author", "only the author of this complaint can answer")
            msg = followup_message(cid, q_id, text)
            ring = verifier.check_ring_and_verify(msg, sig, [c], store.ring_hex(), min_ring)
            verifier.verify(msg, sig, [c], ring)
            store.run("insert into answer values(?,?,?,?)", q_id, text, json.dumps(sig), str(day()))
            store.append("followup", cid, {"q_id": q_id, "answer": text}, sig, day())
        return jsonify(ok=True)

    @app.get("/api/chain")
    def get_chain():
        return jsonify(store.entries())

    @app.get("/api/transparency")
    def transparency():
        """Everything the server stores, minus encrypted committee fields' plaintext. Nothing here identifies a student."""
        with store.lock:
            return jsonify(
                ring=store.ring_hex(), tokens=[t for (t,) in store.all("select t from token")],
                key_images=[{"context": c, "image": i} for c, i in store.all("select ctx,img from image order by ctx")],
                complaints=[{"id": i, "status": s} for i, s in store.all("select id,status from complaint")],
                chain=store.entries())

    # ------------------------------------------------------------------ committee (spec 7.7)
    def committee():
        a = request.authorization
        if not a or not hmac.compare_digest((a.password or "").encode(), committee_password.encode()):
            raise Err("committee_auth", "committee password needed", 401)

    def decrypt(rec):
        if not rec.get("committee_only"):
            return None
        try:
            return json.loads(hybrid_enc.decrypt_as_committee(rec["committee_only"], committee_priv))
        except Exception:
            return {"error": "could not decrypt"}

    @app.get("/committee/api/queue")
    def queue():
        committee()
        today = day()
        with store.lock:
            for (cid,) in store.all("select id from complaint where status!='escrowed'"):
                policy.refresh(store, cid, today)
            rows = store.all("select id,record,status,priority,reasons,model_version,duplicate,corroborated "
                             "from complaint where status!='escrowed'")
            items = []
            for cid, rec, st, pr, reasons, mv, dup, corr in rows:
                it = item(cid, rec, st)
                it.update(priority=pr, reasons=json.loads(reasons or "[]"), model_version=mv, duplicate=bool(dup),
                          corroborated=bool(corr), unendorsed=it["endorsements"] == 0,
                          committee_only=decrypt(it["record"]), followup_list=followups_of(cid))
                items.append(it)
            sealed = store.one("select count(*) from complaint where status='escrowed'")[0]
        items.sort(key=lambda x: (STATUS_ORDER.get(x["status"], 9), -(x["priority"] if x["priority"] is not None else -1)))
        return jsonify(items=items, sealed=sealed, today=str(today), demo=demo)

    @app.post("/committee/api/status")
    def change_status():
        committee()
        d = body()
        if not d.get("id") or d.get("status") not in C.DECISIONS:
            raise Err("bad_request")
        with store.lock:
            st = policy.committee_decision(store, d["id"], d["status"], day())
        return jsonify(status=st)

    @app.post("/committee/api/evidence")
    def evidence():
        committee()
        cid, f = request.form.get("id"), request.files.get("evidence")
        if not cid or not f:
            raise Err("bad_request")
        with store.lock:
            row = store.one("select record from complaint where id=? and status!='escrowed'", cid)
            if not row:
                raise Err("not_found", status=404)
            h = sha(f.read())
            match = h == json.loads(row[0])["evidence_hash"]
            st = policy.evidence_verified(store, cid, day()) if match else None
        return jsonify(match=match, file_hash=h, status=st)

    @app.post("/committee/api/followup")
    def post_followup():
        committee()
        d = body()
        cid, question = d.get("id"), d.get("question")
        if not (isinstance(question, str) and 0 < len(question) <= 1000):
            raise Err("bad_request")
        with store.lock:
            if not store.one("select 1 from complaint where id=? and status!='escrowed'", cid):
                raise Err("not_found", status=404)
            q_id = secrets.token_hex(8)
            store.run("insert into followup values(?,?,?,?)", q_id, cid, question, str(day()))
            store.append("followup", cid, {"q_id": q_id, "question": question}, {}, day())
        return jsonify(q_id=q_id)

    @app.get("/committee/api/challenge")
    def challenge():
        committee()
        c = secrets.token_hex(16)
        challenges[c] = time.time()
        return jsonify(challenge=c)

    @app.post("/committee/api/identify")
    def identify():
        """Spec 7.6. The student brings a proof made on their own device. There is no other path to identity."""
        committee()
        d = body()
        cid, chal, pk, sig = d.get("complaint_id"), d.get("challenge"), d.get("public_key"), d.get("signature")
        if challenges.pop(chal, 0) < time.time() - 900:
            raise Err("bad_challenge", "challenge unknown, used or expired")
        c = f"author:{cid}"
        verifier.validate_signature_shape(sig, [c])
        row = store.one("select sig from complaint where id=?", cid)
        if not row:
            raise Err("not_found", status=404)
        P = curve.point_from_hex(pk)
        if sig.get("ring_id") != "self" or not lsag.verify(identify_message(cid, chal), [P], sig, [c]):
            raise Err("bad_signature")
        match = sig["key_images"][c] == json.loads(row[0])["key_images"][c]
        return jsonify(match=match, public_key=pk)

    @app.post("/committee/api/demo/advance")
    def advance():
        committee()
        if not demo:
            raise Err("not_demo", "the demo clock only exists in DEMO_MODE", 403)
        n = body().get("days", 1)
        if not isinstance(n, int) or not 0 < n <= 60:
            raise Err("bad_request")
        clock["offset"] += n
        return jsonify(today=str(day()))

    # ------------------------------------------------------------------ web app
    def spa():
        if not os.path.exists(os.path.join(DIST, "index.html")):
            return ("The web app is not built yet. Run: cd frontend && npm install && npm run build", 503)
        return send_from_directory(DIST, "index.html")

    for i, rt in enumerate(SPA_ROUTES):
        app.add_url_rule(rt, f"spa{i}", spa)
    app.add_url_rule("/complaint/<cid>", "spa_c", lambda cid: spa())
    return app


def load_or_create_committee_key(path):
    if os.path.exists(path):
        return int(json.load(open(path))["d"], 16)
    d, _ = hybrid_enc.committee_keygen()
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump({"d": f"{d:064x}"}, f)
    return d


def production_app():
    """WSGI entry point: gunicorn 'ccb.server.complaint_app:production_app()'."""
    logging.getLogger("werkzeug").disabled = True
    data = C.DATA_DIR
    pub = json.load(open(os.path.join(data, "desk_pub.json")))
    return create_app(os.path.join(data, "complaints.db"), pub,
                      committee_priv=load_or_create_committee_key(os.path.join(data, "committee_key.json")))


if __name__ == "__main__":
    app = production_app()
    print("Complaint server: http://127.0.0.1:5000")
    app.run(host=os.getenv("HOST", "127.0.0.1"), port=int(os.getenv("PORT", "5000")))
