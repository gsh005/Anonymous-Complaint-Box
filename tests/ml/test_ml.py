"""ML tests (spec 10.4)."""
from ccb.ml.model import score
from ccb.ml.duplicate import is_near_duplicate


def test_score_always_in_range_and_never_raises():
    for c in ({}, {"text": None}, {"category": "nope"}, None, {"when": "today", "evidence_hash": "e" * 64, "text": "x"}):
        s = score(c)
        assert 0 <= s["priority"] <= 1 and isinstance(s["reasons"], list) and s["model_version"]


def test_fluency_pairs_equal():
    base = dict(category="harassment", role="teacher", when="this_week", where="lab", witnesses="yes", evidence_hash=None, escrow=False)
    pairs = [("he touch me in lab i say no", "The lecturer touched me inappropriately in the lab even though I refused."),
             ("पैसे मांगे", "प्रमाणपत्र देने के लिए ऑफिस क्लर्क ने रिश्वत मांगी।"),
             ("ಹಣ ಕೇಳಿದರು", "ಪ್ರಮಾಣಪತ್ರ ನೀಡಲು ಕಚೇರಿಯ ಗುಮಾಸ್ತರು ಲಂಚ ಕೇಳಿದರು.")]
    for a, b in pairs:
        assert abs(score(dict(base, text=a))["priority"] - score(dict(base, text=b))["priority"]) < 1e-9


def test_specifics_and_jokes_move_priority_in_the_right_direction():
    rich = score(dict(category="bribe", role="staff", when="today", where="office", witnesses="yes", evidence_hash="e" * 64, text="asked money"))
    joke = score(dict(category="other", role="other", text="lol prank haha joke"))
    assert rich["priority"] > joke["priority"]


def test_duplicate_check():
    a = {"ring_id": "college", "round_id": "R", "text": "The warden in block B shouted at us and locked the gate at 8pm yesterday."}
    same_incident_other_student = {"ring_id": "college", "round_id": "R", "text": "Yesterday at 8 the block B warden locked us out and yelled at everyone."}
    assert not is_near_duplicate(same_incident_other_student, [a])
    assert is_near_duplicate(dict(a), [a])
    assert not is_near_duplicate(dict(a), [dict(a, round_id="other")])
