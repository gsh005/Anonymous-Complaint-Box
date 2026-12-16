"""Request validation pipeline (spec 7.2). Cheap checks first, curve maths last (rule 8)."""
import datetime as dt
import re

from ..config import (CATEGORIES, ROLES, WHEN, PLACES, WITNESSES, LANGS, MAX_TEXT_CHARS, MAX_RING_SIZE,
                      MIN_RING_SIZE as _MIN)
from ..crypto import curve, lsag
from ..client_core import FIELDS, round_for
from .db import Err

HEX64 = re.compile(r"[0-9a-f]{64}")
HEX32 = re.compile(r"[0-9a-f]{32}")
POINT = re.compile(r"0[23][0-9a-f]{64}")
TARGET = re.compile(r"(teacher|staff|senior|organizer|other):[A-Z0-9][A-Z0-9 ._-]{0,39}")
DAY = re.compile(r"\d{4}-\d{2}-\d{2}")


def _opt(v, allowed):
    return v is None or v in allowed


def validate_record(r):
    if not isinstance(r, dict) or set(r) != set(FIELDS):
        raise Err("bad_request", "record fields do not match the schema")
    ok = (r["version"] == 1 and r["ring_id"] == "college"
          and isinstance(r["target_id"], str) and TARGET.fullmatch(r["target_id"])
          and r["category"] in CATEGORIES and r["role"] in ROLES
          and (r["when"] is None or r["when"] in WHEN or (isinstance(r["when"], str) and DAY.fullmatch(r["when"])))
          and _opt(r["where"], PLACES) and _opt(r["witnesses"], WITNESSES)
          and isinstance(r["text"], str) and r["lang"] in LANGS
          and isinstance(r["escrow"], bool)
          and (r["evidence_hash"] is None or (isinstance(r["evidence_hash"], str) and HEX64.fullmatch(r["evidence_hash"])))
          and isinstance(r["nonce"], str) and HEX64.fullmatch(r["nonce"])
          and isinstance(r["timestamp_day"], str) and DAY.fullmatch(r["timestamp_day"]))
    if not ok:
        raise Err("bad_request", "record does not match the schema")
    if len(r["text"]) > MAX_TEXT_CHARS:
        raise Err("text_too_long")
    co = r["committee_only"]
    if co is not None:
        if not (isinstance(co, dict) and set(co) == {"eph", "nonce", "ct"} and isinstance(co["eph"], str)
                and POINT.fullmatch(co["eph"]) and isinstance(co["nonce"], str) and re.fullmatch(r"[0-9a-f]{24}", co["nonce"])
                and isinstance(co["ct"], str) and re.fullmatch(r"(?:[0-9a-f]{2}){16,20000}", co["ct"])):
            raise Err("bad_request", "committee_only blob is malformed")


def validate_signature_shape(sig, contexts):
    if not isinstance(sig, dict) or not isinstance(sig.get("s"), list) or not isinstance(sig.get("key_images"), dict):
        raise Err("bad_request", "signature is malformed")
    if len(sig["s"]) > MAX_RING_SIZE or not all(isinstance(s, str) and HEX64.fullmatch(s) for s in sig["s"]):
        raise Err("bad_request", "signature responses are malformed")
    if not (isinstance(sig.get("c0"), str) and HEX64.fullmatch(sig["c0"]) and isinstance(sig.get("ring_hash"), str)):
        raise Err("bad_request", "signature is malformed")
    if set(sig["key_images"]) != set(contexts):
        # fewer images than required → missing_context; same number but different contexts means the
        # signed record was edited (the complaint_id inside the contexts changed) → bad_signature
        raise Err("missing_context" if len(sig["key_images"]) < len(contexts) else "bad_signature")
    for h in sig["key_images"].values():
        if not (isinstance(h, str) and POINT.fullmatch(h)):
            raise Err("bad_key_image")
        try:
            curve.point_from_hex(h)            # on curve and not infinity
        except ValueError:
            raise Err("bad_key_image")


def check_round(r, today: dt.date):
    semester, round_id = round_for(today)
    if r["semester"] != semester or r["round_id"] != round_id:
        raise Err("wrong_round", f"current round is {round_id}")
    if r["timestamp_day"] not in (str(today), str(today - dt.timedelta(days=1))):
        raise Err("stale", "timestamp_day must be today or yesterday")


def check_ring_and_verify(message, sig, contexts, ring_hex, min_size=None):
    """Steps 2 and 6 of spec 7.2. Raises Err on any failure."""
    min_size = _MIN if min_size is None else min_size
    if sig.get("ring_id") != "college":
        raise Err("ring_mismatch", "unknown ring")
    ring = [curve.point_from_hex(h) for h in ring_hex]
    if sig["ring_hash"] != lsag.ring_hash(ring):
        raise Err("ring_mismatch")
    if len(ring) < min_size:
        raise Err("ring_too_small")
    if len(sig["s"]) != len(ring):
        raise Err("bad_request", "signature size does not match the ring")
    return ring


def verify(message, sig, contexts, ring):
    if not lsag.verify(message, ring, sig, contexts):
        raise Err("bad_signature")
