"""score() for the committee queue (spec 5.6). Advisory only: it orders the queue and never
rejects, hides or deletes a complaint (rule 9)."""
import os

from .features import features, reasons, lexicon_hits

MODEL_PATH = os.path.join(os.path.dirname(__file__), "data", "model.joblib")
_model = None


def _load():
    global _model
    if _model is None:
        import joblib
        _model = joblib.load(MODEL_PATH)
    return _model


def score(complaint: dict) -> dict:
    """Returns {"priority": float in [0,1], "reasons": [...], "model_version": str}. Never raises
    on missing fields; if the model file is missing it falls back to a transparent rule."""
    c = complaint if isinstance(complaint, dict) else {}
    try:
        m = _load()
        proba = m["clf"].predict_proba([features(c)])[0]
        labels = list(m["clf"].classes_)
        p = proba[labels.index("genuine")] + 0.5 * proba[labels.index("unclear")]
        version = m["version"]
    except Exception:
        f = features(c)
        # f: [specifics, role_given, evidence, has_text, has_committee_only, lexicon_hits, escrow, ...]
        p = 0.35 + 0.12 * f[0] + 0.1 * f[2] + 0.08 * max(f[3], f[4]) - 0.15 * f[5]
        version = "rule-fallback"
    if c.get("category") in ("harassment", "ragging", "safety") and lexicon_hits(c.get("text")) == 0:
        p = 0.85 * p + 0.15          # urgent categories float up unless joke/abuse words are present
    return {"priority": round(float(min(1.0, max(0.0, p))), 4), "reasons": reasons(c), "model_version": version}
