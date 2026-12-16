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


def test_indic_and_english_lexicon_matching():
    from ccb.ml.features import lexicon_hits
    assert lexicon_hits("हाहा बस मज़ाक है") == 2
    assert lexicon_hits("ಅವನು ಮೂರ್ಖ ಹಹಹ") == 2
    assert lexicon_hits("this is so boring") == 1
    assert lexicon_hits("ye sab mazaak aur bakwas hai") == 2
    assert lexicon_hits("sumne bore aagtide") == 2


def test_trained_model_and_committee_only_scoring():
    import os
    from ccb.ml.model import MODEL_PATH
    assert os.path.exists(MODEL_PATH), "Run python -m ccb.ml.train to generate model.joblib"
    s = score(dict(category="bribe", role="staff", when="today", where="office", witnesses="yes", text="asked money"))
    assert s["model_version"] == "lr-2026.12-v1"

    empty = score(dict(category="other", role="other", text=""))
    private_co = score(dict(category="other", role="other", text="", has_committee_only=True))
    assert private_co["priority"] >= empty["priority"]
    assert any("committee-only" in r for r in private_co["reasons"])


def test_duplicate_check():
    a = {"ring_id": "college", "round_id": "R", "text": "The warden in block B shouted at us and locked the gate at 8pm yesterday."}
    same_incident_other_student = {"ring_id": "college", "round_id": "R", "text": "Yesterday at 8 the block B warden locked us out and yelled at everyone."}
    assert not is_near_duplicate(same_incident_other_student, [a])
    assert is_near_duplicate(dict(a), [a])
    assert not is_near_duplicate(dict(a), [dict(a, round_id="other")])

    # Short 4+ token Hindi complaint (< 20 chars) should still be checked
    hi_short = {"ring_id": "college", "round_id": "R", "text": "लैब में तार खुले"}
    hi_diff = {"ring_id": "college", "round_id": "R", "text": "हॉस्टल में कल रात सीनियर्स ने छात्रों को बाहर खड़ा रखा और फोन छीन लिए।"}
    assert is_near_duplicate(dict(hi_short), [hi_short])
    assert not is_near_duplicate(hi_diff, [hi_short])
