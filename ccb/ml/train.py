"""Builds the synthetic dataset, trains the model and writes the report (spec 9).

    python -m ccb.ml.train

Data is SYNTHETIC: written from templates and slot combinations below, in English, Kannada
and Hindi. No real complaint is used. Labels follow simple, documented rules plus 10 % label
noise so the model is not trivially perfect (see ccb/ml/data/README.md).
"""
import csv
import os
import time

import numpy as np

from .features import features, FEATURE_NAMES

HERE = os.path.dirname(__file__)
DATA = os.path.join(HERE, "data")
VERSION = "lr-2026.12-v1"

# Each entry is (category, role, text_template) with {place}, {time}, {actor} slots
# so generate() produces >300 genuinely distinct synthetic complaints across en/kn/hi.
GENUINE_TEMPLATES = {
    "en": [
        ("harassment", "teacher", "{actor} shouted at me in {place} {time} and threatened to fail me if I complained."),
        ("harassment", "teacher", "{actor} made inappropriate comments toward me in {place} {time}."),
        ("harassment", "staff", "{actor} touched me inappropriately in {place} {time} even after I said no."),
        ("harassment", "senior", "{actor} kept following me near {place} {time} and refused to leave."),
        ("ragging", "senior", "{actor} forced first-year students to stand outside {place} {time} and took our phones."),
        ("ragging", "senior", "{actor} hit juniors and mocked us inside {place} {time}."),
        ("ragging", "senior", "{actor} locked new students in {place} {time} and demanded personal tasks."),
        ("bribe", "staff", "{actor} asked for 2000 rupees in {place} {time} to release my hall ticket."),
        ("bribe", "staff", "{actor} demanded cash for signing my bonafide certificate in {place} {time}."),
        ("bribe", "organizer", "{actor} asked for extra money in {place} {time} to approve event attendance."),
        ("unfair_marks", "teacher", "{actor} cut my internal marks in {place} {time} after I refused private tuition."),
        ("unfair_marks", "teacher", "{actor} refused to evaluate my lab record fairly in {place} {time}."),
        ("safety", "staff", "Exposed electrical wiring near {place} has been sparking {time} with no repair."),
        ("safety", "other", "Broken handrail and wet stairs at {place} {time} caused two students to slip."),
        ("other", "staff", "Drinking water cooler in {place} {time} has been leaking and dirty for days."),
    ],
    "kn": [
        ("harassment", "teacher", "{place} ನಲ್ಲಿ {time} {actor} ಎಲ್ಲರ ಮುಂದೆ ನನ್ನ ಮೇಲೆ ಕೂಗಾಡಿ ಫೇಲ್ ಮಾಡುತ್ತೇನೆ ಎಂದು ಬೆದರಿಸಿದರು."),
        ("harassment", "staff", "{place} ಹತ್ತಿರ {time} {actor} ಅನುಚಿತವಾಗಿ ವರ್ತಿಸಿ ನನ್ನನ್ನು ತಡೆದರು."),
        ("ragging", "senior", "{place} ನಲ್ಲಿ {time} {actor} ಮೊದಲ ವರ್ಷದ ವಿದ್ಯಾರ್ಥಿಗಳನ್ನು ನಿಲ್ಲಿಸಿ ಫೋನ್ ಕಿತ್ತುಕೊಂಡರು."),
        ("ragging", "senior", "{place} ಒಳಗೆ {time} {actor} ಜೂನಿಯರ್ ವಿದ್ಯಾರ್ಥಿಗಳಿಗೆ ಹೊಡೆದು ಕಿರುಕುಳ ನೀಡಿದರು."),
        ("bribe", "staff", "{place} ನಲ್ಲಿ {time} ಹಾಲ್ ಟಿಕೆಟ್ ಕೊಡಲು {actor} ಹಣ ಕೇಳಿದರು."),
        ("bribe", "staff", "{place} ಕಚೇರಿಯಲ್ಲಿ {time} ಪ್ರಮಾಣಪತ್ರ ನೀಡಲು {actor} ಲಂಚ ಕೇಳಿದರು."),
        ("unfair_marks", "teacher", "{place} ನಲ್ಲಿ {time} ಟ್ಯೂಷನ್‌ಗೆ ಬರಲಿಲ್ಲ ಎಂದು {actor} ಆಂತರಿಕ ಅಂಕ ಕಡಿಮೆ ಮಾಡಿದರು."),
        ("safety", "staff", "{place} ಬಳಿ {time} ವಿದ್ಯುತ್ ತಂತಿ ಅಪಾಯಕಾರಿಯಾಗಿ ತೆರೆದಿದೆ, ಯಾರೂ ಸರಿಪಡಿಸಿಲ್ಲ."),
        ("safety", "other", "{place} ಮೆಟ್ಟಿಲುಗಳ ಬಳಿ {time} ನೀರು ಸೋರಿ ಜಾರುವ ಪರಿಸ್ಥಿತಿ ಇದೆ."),
        ("other", "staff", "{place} ನಲ್ಲಿ {time} ಕುಡಿಯುವ ನೀರಿನ ವ್ಯವಸ್ಥೆ ತುಂಬಾ ಕೊಳಕಾಗಿದೆ."),
    ],
    "hi": [
        ("harassment", "teacher", "{place} में {time} {actor} ने सबके सामने मुझ पर चिल्लाया और फेल करने की धमकी दी।"),
        ("harassment", "staff", "{place} के पास {time} {actor} ने मेरे साथ अनुचित व्यवहार किया।"),
        ("ragging", "senior", "{place} में {time} {actor} ने फर्स्ट ईयर के छात्रों को खड़ा रखा और फोन छीन लिए।"),
        ("ragging", "senior", "{place} के अंदर {time} {actor} ने जूनियर्स के साथ मारपीट और बदसलूकी की।"),
        ("bribe", "staff", "{place} में {time} हॉल टिकट देने के लिए {actor} ने पैसे मांगे।"),
        ("bribe", "staff", "{place} कार्यालय में {time} सर्टिफिकेट के लिए {actor} ने रिश्वत मांगी।"),
        ("unfair_marks", "teacher", "{place} में {time} प्राइवेट ट्यूशन न लेने पर {actor} ने मेरे अंक कम कर दिए।"),
        ("safety", "staff", "{place} के पास {time} बिजली के खुले तारों से चिंगारी निकल रही है।"),
        ("safety", "other", "{place} की सीढ़ियों पर {time} टूटी रेलिंग और पानी से फिसलन बनी हुई है।"),
        ("other", "staff", "{place} में {time} पीने के पानी की मशीन कई दिनों से खराब और गंदी है।"),
    ],
}

UNCLEAR_TEMPLATES = {
    "en": [
        ("other", "other", "Something is not right with how {place} handles students {time}."),
        ("harassment", "teacher", "I feel uncomfortable during sessions in {place} {time}."),
        ("other", "staff", "There are ongoing problems with {actor} in {place} {time}."),
        ("unfair_marks", "teacher", "Grading in {place} {time} did not seem fair to me."),
        ("safety", "other", "Please check the condition of {place} {time}, it seems unsafe."),
        ("other", "other", "Not good behaviour from {actor} {time}, please look into this."),
    ],
    "kn": [
        ("other", "other", "{place} ನಲ್ಲಿ {time} ಏನೋ ಸರಿಯಿಲ್ಲ, ದಯವಿಟ್ಟು ಪರಿಶೀಲಿಸಿ."),
        ("harassment", "teacher", "{place} ತರಗತಿಯಲ್ಲಿ {time} ನನಗೆ ಅಸಹಜ ಅನಿಸುತ್ತದೆ."),
        ("other", "staff", "{place} ಕಚೇರಿಯಲ್ಲಿ {time} {actor} ಸರಿಯಾಗಿ ಸ್ಪಂದಿಸುತ್ತಿಲ್ಲ."),
        ("safety", "other", "{place} ಪರಿಸ್ಥಿತಿ {time} ಸುರಕ್ಷಿತವಾಗಿಲ್ಲ ಎಂದು ಅನಿಸುತ್ತದೆ."),
    ],
    "hi": [
        ("other", "other", "{place} में {time} कुछ ठीक नहीं लग रहा है, कृपया देखें।"),
        ("harassment", "teacher", "{place} की क्लास में {time} मुझे असहज महसूस होता है।"),
        ("other", "staff", "{place} में {time} {actor} का व्यवहार ठीक नहीं है।"),
        ("safety", "other", "{place} की हालत {time} सुरक्षित नहीं लग रही है।"),
    ],
}

FAKE_TEMPLATES = {
    "en": [
        ("other", "other", "lol {actor} in {place} is so boring haha {time}"),
        ("other", "other", "prank complaint just testing asdf in {place} {time}"),
        ("other", "other", "{actor} is an idiot and stupid lol {time}"),
        ("other", "other", "bored in {place} lmao whatever {time}"),
        ("other", "other", "joke joke joke qwerty testing 123 {time}"),
        ("other", "other", "rofl xd this {place} thing is dumb {time}"),
    ],
    "kn": [
        ("other", "other", "ಹಹಹ {place} ನಲ್ಲಿ ತಮಾಷೆ ಅಷ್ಟೇ {time}"),
        ("other", "other", "{actor} ಮೂರ್ಖ ಹುಚ್ಚ ಹಹಹ {time}"),
        ("other", "other", "{place} ನಲ್ಲಿ ಬೋರ್ ಆಗ್ತಿದೆ ತಮಾಷೆ {time}"),
        ("other", "other", "ಹಹಹ ಸುಮ್ಮನೆ ಟೆಸ್ಟ್ ಮಾಡ್ತಿದ್ದೇನೆ ತಮಾಷೆ {time}"),
    ],
    "hi": [
        ("other", "other", "हाहा {place} में बस मज़ाक है {time}"),
        ("other", "other", "{actor} बेवकूफ और पागल है हाहा {time}"),
        ("other", "other", "{place} में बोर हो रहा था मजाक में लिखा {time}"),
        ("other", "other", "हाहा बस ऐसे ही मज़ाक कर रहा था {time}"),
    ],
}

SLOTS = {
    "en": {
        "place": ["the CS lab", "Block B hostel", "the admin office", "lecture hall 3", "the library corridor", "the canteen area"],
        "time": ["yesterday", "this morning", "last night", "this week", "on Monday", "after class"],
        "actor": ["the instructor", "a senior student", "the office clerk", "the lab assistant", "the coordinator"],
    },
    "kn": {
        "place": ["ಲ್ಯಾಬ್", "ಹಾಸ್ಟೆಲ್ ಬಿ ಬ್ಲಾಕ್", "ಕಚೇರಿ", "ತರಗತಿ ಕೊಠಡಿ", "ಗ್ರಂಥಾಲಯ"],
        "time": ["ನಿನ್ನೆ", "ಇಂದು ಬೆಳಗ್ಗೆ", "ಕಳೆದ ರಾತ್ರಿ", "ಈ ವಾರ"],
        "actor": ["ಅಧ್ಯಾಪಕರು", "ಹಿರಿಯ ವಿದ್ಯಾರ್ಥಿ", "ಗುಮಾಸ್ತರು", "ಸಿಬ್ಬಂದಿ"],
    },
    "hi": {
        "place": ["लैब", "हॉस्टल ब्लॉक बी", "कार्यालय", "कक्षा 3", "पुस्तकालय"],
        "time": ["कल", "आज सुबह", "कल रात", "इस हफ्ते"],
        "actor": ["शिक्षक", "सीनियर छात्र", "क्लर्क", "कर्मचारी"],
    },
}


def _render_text(rng, lang: str, template: str) -> str:
    s = SLOTS[lang]
    return template.format(
        place=s["place"][rng.integers(len(s["place"]))],
        time=s["time"][rng.integers(len(s["time"]))],
        actor=s["actor"][rng.integers(len(s["actor"]))],
    )


def generate(n_per_label=140, seed=7):
    rng = np.random.default_rng(seed)
    rows = []
    specs = (
        ("genuine", GENUINE_TEMPLATES, 0.75, 0.35),
        ("unclear", UNCLEAR_TEMPLATES, 0.30, 0.08),
        ("fake", FAKE_TEMPLATES, 0.15, 0.02),
    )
    for label, bank, spec_p, ev_p in specs:
        for i in range(n_per_label):
            lang = ["en", "kn", "hi"][i % 3]
            cat, role, tmpl = bank[lang][rng.integers(len(bank[lang]))]
            text = _render_text(rng, lang, tmpl)
            if label != "fake" and rng.random() < 0.08:
                text = ""  # skipped the text question entirely
            has_co = label != "fake" and bool(rng.random() < 0.12)
            if has_co and rng.random() < 0.5:
                text = ""  # text moved into encrypted committee_only blob
            row = {
                "category": cat,
                "role": role,
                "when": None if has_co else ("this_week" if rng.random() < spec_p else None),
                "where": None if has_co else ("lab" if rng.random() < spec_p else None),
                "witnesses": None if has_co else ("yes" if rng.random() < spec_p else None),
                "evidence_hash": "e" * 64 if rng.random() < ev_p else None,
                "has_committee_only": has_co,
                "escrow": bool(rng.random() < 0.1),
                "text": text,
                "lang": lang,
                "label": label,
            }
            if rng.random() < 0.10:  # label noise
                row["label"] = ["genuine", "unclear", "fake"][rng.integers(3)]
            rows.append(row)

    # Also incorporate CC0-1.0 synthetic grievance examples (abhisheksingh016/citizen-grievance-dataset)
    kaggle_csv = os.path.join(DATA, "citizen_grievance_sample.csv")
    if os.path.exists(kaggle_csv):
        with open(kaggle_csv, encoding="utf-8") as f:
            for krow in csv.DictReader(f):
                has_co = bool(rng.random() < 0.10)
                text = "" if (has_co and rng.random() < 0.5) else krow["text"]
                lang = "hi" if any("\u0900" <= ch <= "\u097f" for ch in krow["text"]) else "en"
                label = "genuine"
                if rng.random() < 0.10:
                    label = ["genuine", "unclear", "fake"][rng.integers(3)]
                rows.append({
                    "category": krow["ccb_category"],
                    "role": "staff" if krow["ccb_category"] in ("bribe", "unfair_marks") else "other",
                    "when": None if has_co else ("this_week" if rng.random() < 0.70 else None),
                    "where": None if has_co else ("office" if rng.random() < 0.70 else None),
                    "witnesses": None if has_co else ("yes" if rng.random() < 0.55 else None),
                    "evidence_hash": "e" * 64 if rng.random() < 0.30 else None,
                    "has_committee_only": has_co,
                    "escrow": bool(rng.random() < 0.1),
                    "text": text,
                    "lang": lang,
                    "label": label,
                })
    return rows


def main():
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import train_test_split
    from sklearn.metrics import classification_report, confusion_matrix
    import joblib
    from .model import score
    import ccb.ml.model as M

    os.makedirs(DATA, exist_ok=True)
    rows = generate()
    distinct_texts = len({r["text"] for r in rows if r["text"]})
    with open(os.path.join(DATA, "synthetic_complaints.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    X = np.array([features(r) for r in rows])
    y = np.array([r["label"] for r in rows])
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.25, random_state=1, stratify=y)
    t0 = time.perf_counter()
    clf = LogisticRegression(max_iter=2000, C=1.0).fit(Xtr, ytr)
    train_ms = (time.perf_counter() - t0) * 1000.0
    pred = clf.predict(Xte)
    joblib.dump({"clf": clf, "version": VERSION, "features": FEATURE_NAMES}, M.MODEL_PATH)
    M._model = None

    # Fluency-pair test: same facts, different wording.
    pairs = [
        ("he touch me in lab i say no", "The lecturer touched me inappropriately in the lab although I clearly refused."),
        ("money asked for certificate", "The office clerk demanded a bribe before issuing my certificate."),
        ("ಹಣ ಕೇಳಿದರು", "ಪ್ರಮಾಣಪತ್ರ ನೀಡಲು ಕಚೇರಿಯ ಗುಮಾಸ್ತರು ಲಂಚ ಕೇಳಿದರು."),
        ("पैसे मांगे", "प्रमाणपत्र देने के लिए ऑफिस क्लर्क ने रिश्वत मांगी।"),
    ]
    base = dict(category="bribe", role="staff", when="this_week", where="office", witnesses="no", evidence_hash=None, escrow=False)
    fl = [(a, b, score(dict(base, text=a))["priority"], score(dict(base, text=b))["priority"]) for a, b in pairs]
    fl_equal = all(abs(pa - pb) < 1e-9 for _, _, pa, pb in fl)

    labels = ["genuine", "unclear", "fake"]
    rep = classification_report(yte, pred, labels=labels, output_dict=True, zero_division=0)
    cm = confusion_matrix(yte, pred, labels=labels)
    lines = [
        f"# ML report ({VERSION})",
        "",
        f"Synthetic dataset: {len(rows)} examples ({distinct_texts} distinct non-empty texts; "
        f"{sum(r['lang'] == 'en' for r in rows)} en, "
        f"{sum(r['lang'] == 'kn' for r in rows)} kn, {sum(r['lang'] == 'hi' for r in rows)} hi), 25 % held out.",
        "",
        "Features (content only): " + ", ".join(FEATURE_NAMES),
        "",
        "| class | precision | recall | f1 | support |",
        "|---|---|---|---|---|",
    ]
    for k in labels:
        r = rep[k]
        lines.append(f"| {k} | {r['precision']:.2f} | {r['recall']:.2f} | {r['f1-score']:.2f} | {int(r['support'])} |")
    lines += ["", "Confusion matrix (rows = true, columns = predicted; genuine, unclear, fake):", "", "```"]
    lines += [" ".join(f"{v:4d}" for v in row) for row in cm]
    lines += ["```", "", f"Training time (`LogisticRegression`): {train_ms:.1f} ms on {len(Xtr)} training rows.", ""]
    lines += ["## Model coefficients (`clf.coef_`)", "", "| feature | " + " | ".join(clf.classes_) + " |", "|---|" + "|".join(["---"] * len(clf.classes_)) + "|"]
    for idx, fname in enumerate(FEATURE_NAMES):
        vals = " | ".join(f"{clf.coef_[c_idx, idx]:+.3f}" for c_idx in range(len(clf.classes_)))
        lines.append(f"| {fname} | {vals} |")
    lines += ["", "## Fluency-pair test", "", "| simple wording | fluent wording | priority (simple) | priority (fluent) |", "|---|---|---|---|"]
    lines += [f"| {a} | {b} | {pa:.3f} | {pb:.3f} |" for a, b, pa, pb in fl]
    fl_msg = (
        "PASS: The two priorities in each pair are equal; wording quality and length do not move the score."
        if fl_equal
        else "FAIL: One or more fluency pairs produced different priorities."
    )
    lines += [
        "",
        fl_msg,
        "",
        "## Limitations",
        "",
        "- Synthetic data only: all examples are generated from team-authored templates with simulated metadata probabilities and 10 % label noise; real complaints will differ.",
        "- Labeller bias: the rules that produced the labels reflect the team's own definition of 'genuine', 'unclear', and 'fake'.",
        "- The score is advisory. It only orders the committee queue; it never rejects, hides or deletes a complaint.",
        "- Text content is used only through the joke/abuse lexicon; no writing-style features are used.",
    ]
    open(os.path.join(DATA, "report.md"), "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print("\n".join(lines))
    return fl


if __name__ == "__main__":
    main()
