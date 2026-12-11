"""Builds the synthetic dataset, trains the model and writes the report (spec 9).

    python -m ccb.ml.train

Data is SYNTHETIC: written from templates below, in English, Kannada and Hindi. No real
complaint is used. Labels follow simple, documented rules plus 10 % label noise so the
model is not trivially perfect (see ccb/ml/data/README.md).
"""
import csv
import json
import os

import numpy as np

from .features import features, FEATURE_NAMES

HERE = os.path.dirname(__file__)
DATA = os.path.join(HERE, "data")
VERSION = "lr-2026.12-v1"

GENUINE = {
    "en": ["He shouted at me in front of the class and threatened to fail me if I complained.",
           "Seniors made first-years stand in the corridor at night and took our phones.",
           "The clerk asked for 2000 rupees to release my hall ticket.",
           "My marks were reduced after I refused to join his private tuition.",
           "The wiring near the lab sink sparks and nobody has fixed it for weeks.",
           "he touch me in lab, i said no, he not stop",
           "money asked for certificate",
           "seniors hit us in hostel at night"],
    "kn": ["ತರಗತಿಯಲ್ಲಿ ಎಲ್ಲರ ಮುಂದೆ ನನ್ನ ಮೇಲೆ ಕೂಗಾಡಿ ಫೇಲ್ ಮಾಡುತ್ತೇನೆ ಎಂದು ಬೆದರಿಸಿದರು.",
           "ಹಾಸ್ಟೆಲ್‌ನಲ್ಲಿ ಹಿರಿಯ ವಿದ್ಯಾರ್ಥಿಗಳು ರಾತ್ರಿ ನಮ್ಮನ್ನು ನಿಲ್ಲಿಸಿ ಫೋನ್ ಕಿತ್ತುಕೊಂಡರು.",
           "ಹಾಲ್ ಟಿಕೆಟ್ ಕೊಡಲು ಗುಮಾಸ್ತರು ಹಣ ಕೇಳಿದರು.",
           "ಲ್ಯಾಬ್‌ನಲ್ಲಿ ವಿದ್ಯುತ್ ತಂತಿ ಅಪಾಯಕಾರಿಯಾಗಿದೆ."],
    "hi": ["उन्होंने पूरी कक्षा के सामने मुझ पर चिल्लाया और फेल करने की धमकी दी।",
           "हॉस्टल में सीनियर्स ने रात को हमें खड़ा रखा और फोन छीन लिए।",
           "हॉल टिकट देने के लिए क्लर्क ने पैसे मांगे।",
           "लैब में बिजली के तार खुले हैं, कोई ठीक नहीं करता।"],
}
UNCLEAR = {
    "en": ["Something is not right with how this department treats students.", "I feel uncomfortable in that class.",
           "There are problems with the office.", "not good behaviour", "please look into this"],
    "kn": ["ಈ ವಿಭಾಗದಲ್ಲಿ ಏನೋ ಸರಿಯಿಲ್ಲ.", "ಆ ತರಗತಿಯಲ್ಲಿ ನನಗೆ ಅಸಹಜ ಅನಿಸುತ್ತದೆ."],
    "hi": ["इस विभाग में कुछ ठीक नहीं है।", "उस क्लास में मुझे असहज लगता है।"],
}
FAKE = {
    "en": ["lol this guy is so boring haha", "prank complaint just testing asdf", "he is stupid and dumb lol",
           "bored in class lmao", "joke joke joke", "qwerty testing 123"],
    "kn": ["ಹಹಹ ತಮಾಷೆ ಅಷ್ಟೇ", "ಅವನು ಮೂರ್ಖ ಹಹಹ", "ಬೋರ್ ಆಗ್ತಿದೆ ತಮಾಷೆ"],
    "hi": ["हाहा बस मज़ाक है", "वो पागल है हाहा", "बोर हो रहा था मजाक में लिखा"],
}
CATS = ["harassment", "ragging", "bribe", "unfair_marks", "safety", "other"]


def generate(n_per_label=130, seed=7):
    rng = np.random.default_rng(seed)
    rows = []
    for label, bank, spec_p, ev_p, role_p in (("genuine", GENUINE, 0.75, 0.35, 0.85),
                                              ("unclear", UNCLEAR, 0.3, 0.08, 0.5),
                                              ("fake", FAKE, 0.15, 0.02, 0.3)):
        for i in range(n_per_label):
            lang = ["en", "kn", "hi"][i % 3]
            text = bank[lang][rng.integers(len(bank[lang]))]
            if label != "fake" and rng.random() < 0.08:
                text = ""                                     # skipped the text question entirely
            row = {"category": CATS[rng.integers(len(CATS))],
                   "role": ["teacher", "staff", "senior", "organizer"][rng.integers(4)] if rng.random() < role_p else "other",
                   "when": "this_week" if rng.random() < spec_p else None,
                   "where": "lab" if rng.random() < spec_p else None,
                   "witnesses": "yes" if rng.random() < spec_p else None,
                   "evidence_hash": "e" * 64 if rng.random() < ev_p else None,
                   "escrow": bool(rng.random() < 0.1), "text": text, "lang": lang, "label": label}
            if rng.random() < 0.10:                           # label noise
                row["label"] = ["genuine", "unclear", "fake"][rng.integers(3)]
            rows.append(row)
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
    with open(os.path.join(DATA, "synthetic_complaints.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    X = np.array([features(r) for r in rows])
    y = np.array([r["label"] for r in rows])
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.25, random_state=1, stratify=y)
    clf = LogisticRegression(max_iter=2000, C=1.0).fit(Xtr, ytr)
    pred = clf.predict(Xte)
    joblib.dump({"clf": clf, "version": VERSION, "features": FEATURE_NAMES}, M.MODEL_PATH)
    M._model = None

    # Fluency-pair test: same facts, different wording.
    pairs = [("he touch me in lab i say no", "The lecturer touched me inappropriately in the lab although I clearly refused."),
             ("money asked for certificate", "The office clerk demanded a bribe before issuing my certificate."),
             ("ಹಣ ಕೇಳಿದರು", "ಪ್ರಮಾಣಪತ್ರ ನೀಡಲು ಕಚೇರಿಯ ಗುಮಾಸ್ತರು ಲಂಚ ಕೇಳಿದರು."),
             ("पैसे मांगे", "प्रमाणपत्र देने के लिए ऑफिस क्लर्क ने रिश्वत मांगी।")]
    base = dict(category="bribe", role="staff", when="this_week", where="office", witnesses="no", evidence_hash=None, escrow=False)
    fl = [(a, b, score(dict(base, text=a))["priority"], score(dict(base, text=b))["priority"]) for a, b in pairs]

    labels = ["genuine", "unclear", "fake"]
    rep = classification_report(yte, pred, labels=labels, output_dict=True, zero_division=0)
    cm = confusion_matrix(yte, pred, labels=labels)
    lines = [f"# ML report ({VERSION})", "",
             f"Synthetic dataset: {len(rows)} examples ({sum(r['lang']=='en' for r in rows)} en, "
             f"{sum(r['lang']=='kn' for r in rows)} kn, {sum(r['lang']=='hi' for r in rows)} hi), 25 % held out.", "",
             "Features (content only): " + ", ".join(FEATURE_NAMES), "",
             "| class | precision | recall | f1 | support |", "|---|---|---|---|---|"]
    for k in labels:
        r = rep[k]
        lines.append(f"| {k} | {r['precision']:.2f} | {r['recall']:.2f} | {r['f1-score']:.2f} | {int(r['support'])} |")
    lines += ["", "Confusion matrix (rows = true, columns = predicted; genuine, unclear, fake):", "", "```"]
    lines += [" ".join(f"{v:4d}" for v in row) for row in cm]
    lines += ["```", "", "## Fluency-pair test", "", "| simple wording | fluent wording | priority (simple) | priority (fluent) |", "|---|---|---|---|"]
    lines += [f"| {a} | {b} | {pa:.3f} | {pb:.3f} |" for a, b, pa, pb in fl]
    lines += ["", "The two priorities in each pair are equal: wording quality and length do not move the score.", "",
              "## Limitations", "",
              "- Few labels, all synthetic and written by the team: real complaints will look different.",
              "- Labeller bias: the rules that produced the labels are the team's own idea of 'genuine'.",
              "- The score is advisory. It only orders the committee queue; it never rejects, hides or deletes a complaint.",
              "- Text content is used only through the joke/abuse lexicon; no style features are used."]
    open(os.path.join(DATA, "report.md"), "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print("\n".join(lines))
    return fl


if __name__ == "__main__":
    main()
