"""Near-duplicate check (spec 9). Only against complaints from the same ring and round, and
only near-identical text. Similar complaints about the same target from distinct key
images are corroboration, not spam, so this threshold is deliberately very high."""
THRESHOLD = 0.95


def is_near_duplicate(complaint: dict, recent_same_ring_round: list[dict]) -> bool:
    text = (complaint.get("text") or "").strip()
    others = [(o.get("text") or "").strip() for o in recent_same_ring_round
              if o.get("ring_id") == complaint.get("ring_id") and o.get("round_id") == complaint.get("round_id")]
    others = [o for o in others if o]
    if len(text) < 20 or not others:
        return False
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics.pairwise import cosine_similarity
    m = TfidfVectorizer(analyzer="word", token_pattern=r"(?u)\b\w+\b").fit_transform([text] + others)
    return bool((cosine_similarity(m[0], m[1:]) > THRESHOLD).any())
