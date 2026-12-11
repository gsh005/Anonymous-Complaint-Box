"""SQLite storage for the complaint server (spec 4).

Rule 4: no names, USNs, emails, IPs, user agents, cookies or exact times here.
The only date stored is the day (YYYY-MM-DD) inside chain entries and records.
"""
import json
import sqlite3
import threading

from ..crypto import chain
from ..crypto.encoding import canonical_json, sha

SCHEMA = """
create table if not exists ring(pk text primary key);
create table if not exists token(t text primary key);
create table if not exists image(ctx text, img text, primary key(ctx, img));
create table if not exists complaint(
    id text primary key, record text not null, sig text not null, status text not null,
    priority real, reasons text, model_version text, duplicate integer default 0,
    corroborated integer default 0);
create table if not exists followup(q_id text primary key, complaint_id text not null, question text not null, day text not null);
create table if not exists answer(q_id text not null, text text not null, sig text not null, day text not null);
create table if not exists chain(seq integer primary key, entry text not null);
"""


class Err(Exception):
    """An API error with a stable code (spec 7.2: the attack scripts assert on these)."""
    def __init__(self, code, detail=None, status=400):
        super().__init__(code)
        self.code, self.detail, self.status = code, detail or code.replace("_", " "), status


class DB:
    def __init__(self, path=":memory:"):
        self.q = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.q.executescript(SCHEMA)
        self.lock = threading.RLock()

    def one(self, sql, *a):
        return self.q.execute(sql, a).fetchone()

    def all(self, sql, *a):
        return self.q.execute(sql, a).fetchall()

    def run(self, sql, *a):
        return self.q.execute(sql, a)

    # ---- rings
    def ring_hex(self):
        return [r[0] for r in self.all("select pk from ring order by pk")]

    # ---- key images
    def seen(self, ctx, img):
        return self.one("select 1 from image where ctx=? and img=?", ctx, img) is not None

    def add_image(self, ctx, img):
        self.run("insert into image values(?,?)", ctx, img)

    # ---- chain
    def entries(self):
        return [json.loads(r[0]) for r in self.all("select entry from chain order by seq")]

    def head(self):
        r = self.one("select entry from chain order by seq desc limit 1")
        return json.loads(r[0]) if r else None

    def append(self, kind, cid, payload, sig, day):
        last = self.head()
        e = {"seq": (last["seq"] + 1) if last else 0, "kind": kind, "complaint_id": cid,
             "payload_hash": sha(canonical_json(payload)), "signature_hash": sha(canonical_json(sig)), "day": str(day)}
        e["hash"] = chain.entry_hash(last["hash"] if last else chain.GENESIS, e)
        self.run("insert into chain values(?,?)", e["seq"], json.dumps(e))
        return e["seq"]

    def endorsements(self, cid):
        return self.one("select count(*) from chain where json_extract(entry,'$.kind')='endorsement' "
                        "and json_extract(entry,'$.complaint_id')=?", cid)[0]

    def filed_day(self, cid):
        r = self.one("select json_extract(entry,'$.day'), json_extract(entry,'$.seq') from chain where "
                     "json_extract(entry,'$.kind')='complaint' and json_extract(entry,'$.complaint_id')=?", cid)
        return r if r else (None, None)
