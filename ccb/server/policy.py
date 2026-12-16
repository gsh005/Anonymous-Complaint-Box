"""Thresholds, waiting period, escrow and status transitions (spec 7.3).

    pending ──(k endorsements AND waiting period passed)──▶ actionable
    pending ──(committee verifies evidence hash)──────────▶ actionable
    escrowed ─(ESCROW_RELEASE_COUNT distinct target images)▶ pending
    any ──(committee decision)──▶ under_investigation ──▶ closed_upheld | closed_not_upheld

A complaint that never became actionable (no endorsements, no verified evidence) can be
investigated but cannot be closed as upheld on its own: `needs_corroboration`.
"""
import datetime as dt
import json

from ..config import ENDORSEMENT_K, WAITING_PERIOD_DAYS, ESCROW_RELEASE_COUNT
from .db import Err


def set_status(db, cid, new, today, corroborated=None):
    db.run("update complaint set status=? where id=?", new, cid)
    if corroborated is not None:
        db.run("update complaint set corroborated=? where id=?", int(corroborated), cid)
    db.append("status", cid, {"status": new}, {}, today)


def refresh(db, cid, today):
    """Lazy pending → actionable once the endorsement count and waiting period are met."""
    st = db.one("select status from complaint where id=?", cid)[0]
    if st != "pending":
        return st
    day, _ = db.filed_day(cid)
    if day and db.endorsements(cid) >= ENDORSEMENT_K and (today - dt.date.fromisoformat(day)).days >= WAITING_PERIOD_DAYS:
        set_status(db, cid, "actionable", today, corroborated=True)
        return "actionable"
    return st


def release_escrow(db, record, today):
    """Called after a complaint is stored. Releases every escrowed complaint against the same
    target this semester once ESCROW_RELEASE_COUNT distinct students (distinct target key
    images, already guaranteed unique by the verifier) have reported that target."""
    same = ("from complaint where json_extract(record,'$.target_id')=? and json_extract(record,'$.semester')=?")
    key = (record["target_id"], record["semester"])
    if db.one("select count(*) " + same, *key)[0] < ESCROW_RELEASE_COUNT:
        return []
    released = [i for (i,) in db.all("select id " + same + " and status='escrowed'", *key)]
    for i in released:
        set_status(db, i, "pending", today)
    return released


def evidence_verified(db, cid, today):
    st = db.one("select status from complaint where id=?", cid)[0]
    db.run("update complaint set corroborated=1 where id=?", cid)
    if st == "pending":
        set_status(db, cid, "actionable", today, corroborated=True)
        return "actionable"
    return st


ALLOWED = {
    "pending": {"under_investigation"},
    "actionable": {"under_investigation"},
    "under_investigation": {"closed_upheld", "closed_not_upheld"},
}


def committee_decision(db, cid, new, today):
    row = db.one("select status, corroborated from complaint where id=?", cid)
    if not row or row[0] == "escrowed":
        raise Err("not_found", status=404)
    st, corroborated = row
    if new not in ALLOWED.get(st, set()):
        raise Err("bad_transition", f"cannot go from {st} to {new}")
    if new == "closed_upheld" and not corroborated:
        raise Err("needs_corroboration", "an unendorsed complaint without verified evidence cannot be upheld on its own")
    set_status(db, cid, new, today)
    return new
