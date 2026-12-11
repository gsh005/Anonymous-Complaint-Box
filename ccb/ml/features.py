"""Content-only features (spec 9). No writing-style features: no punctuation habits,
function-word frequencies or character n-grams, because those can identify the author.
Length is deliberately coarse (empty vs. not empty) so short or simple wording is not
penalised by itself (fairness requirement)."""
import re

CATEGORIES = ("harassment", "ragging", "bribe", "unfair_marks", "safety", "other")

# Joke / abuse lexicon in en, kn, hi. Hits lower priority; they never hide a complaint.
LEXICON = {
    "lol", "lmao", "haha", "hahaha", "joke", "prank", "bored", "asdf", "qwerty", "testing", "idiot", "stupid",
    "loser", "dumb", "whatever", "rofl", "xd",
    "मज़ाक", "मजाक", "हाहा", "बेवकूफ", "पागल", "बोर",
    "ತಮಾಷೆ", "ಹಹಹ", "ಮೂರ್ಖ", "ಹುಚ್ಚ", "ಬೋರ್",
}
_WORD = re.compile(r"\w+", re.UNICODE)

FEATURE_NAMES = ["specifics", "role_given", "evidence", "has_text", "lexicon_hits", "escrow"] + [f"cat_{c}" for c in CATEGORIES]


def lexicon_hits(text):
    return sum(1 for w in _WORD.findall((text or "").lower()) if w in LEXICON)


def features(c: dict) -> list[float]:
    specifics = sum(1 for k in ("when", "where", "witnesses") if c.get(k))
    role_given = 1.0 if c.get("role") not in (None, "", "other") else 0.0
    text = c.get("text") or ""
    cat = c.get("category") if c.get("category") in CATEGORIES else "other"
    return [float(specifics), role_given, 1.0 if c.get("evidence_hash") else 0.0,
            1.0 if text.strip() else 0.0, float(min(lexicon_hits(text), 3)),
            1.0 if c.get("escrow") else 0.0] + [1.0 if cat == k else 0.0 for k in CATEGORIES]


def reasons(c: dict) -> list[str]:
    out = []
    n = sum(1 for k in ("when", "where", "witnesses") if c.get(k))
    out.append(f"{n} of 3 specific details given (when / where / witnesses)")
    if c.get("evidence_hash"):
        out.append("evidence fingerprint attached")
    if not (c.get("text") or "").strip():
        out.append("no description (not a reason to dismiss: ask a follow-up)")
    h = lexicon_hits(c.get("text"))
    if h:
        out.append(f"{h} joke/abuse word(s) found")
    if c.get("category") in ("harassment", "ragging", "safety"):
        out.append(f"category '{c['category']}' is treated as urgent")
    return out
