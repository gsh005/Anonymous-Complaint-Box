# ML report (lr-2026.12-v1)

Synthetic dataset: 720 examples (614 distinct non-empty texts; 261 en, 141 kn, 318 hi), 25 % held out.

Features (content only): specifics, role_given, evidence, has_text, has_committee_only, lexicon_hits, escrow, cat_harassment, cat_ragging, cat_bribe, cat_unfair_marks, cat_safety, cat_other

| class | precision | recall | f1 | support |
|---|---|---|---|---|
| genuine | 0.85 | 0.94 | 0.90 | 105 |
| unclear | 0.84 | 0.68 | 0.75 | 38 |
| fake | 0.91 | 0.81 | 0.86 | 37 |

Confusion matrix (rows = true, columns = predicted; genuine, unclear, fake):

```
  99    5    1
  10   26    2
   7    0   30
```

Training time (`LogisticRegression`): 38.4 ms on 540 training rows.

## Model coefficients (`clf.coef_`)

| feature | fake | genuine | unclear |
|---|---|---|---|
| specifics | -0.115 | +0.651 | -0.536 |
| role_given | -0.154 | -0.380 | +0.534 |
| evidence | -0.592 | +1.134 | -0.542 |
| has_text | -0.048 | -0.121 | +0.169 |
| has_committee_only | +0.166 | +0.766 | -0.933 |
| lexicon_hits | +1.440 | -0.621 | -0.819 |
| escrow | -0.541 | +0.365 | +0.176 |
| cat_harassment | -0.807 | +0.000 | +0.807 |
| cat_ragging | +0.439 | +0.401 | -0.840 |
| cat_bribe | +0.124 | +0.797 | -0.921 |
| cat_unfair_marks | +0.331 | +0.325 | -0.655 |
| cat_safety | -0.263 | -0.548 | +0.812 |
| cat_other | +0.129 | -0.964 | +0.835 |

## Fluency-pair test

| simple wording | fluent wording | priority (simple) | priority (fluent) |
|---|---|---|---|
| he touch me in lab i say no | The lecturer touched me inappropriately in the lab although I clearly refused. | 0.985 | 0.985 |
| money asked for certificate | The office clerk demanded a bribe before issuing my certificate. | 0.985 | 0.985 |
| ಹಣ ಕೇಳಿದರು | ಪ್ರಮಾಣಪತ್ರ ನೀಡಲು ಕಚೇರಿಯ ಗುಮಾಸ್ತರು ಲಂಚ ಕೇಳಿದರು. | 0.985 | 0.985 |
| पैसे मांगे | प्रमाणपत्र देने के लिए ऑफिस क्लर्क ने रिश्वत मांगी। | 0.985 | 0.985 |

PASS: The two priorities in each pair are equal; wording quality and length do not move the score.

## Limitations

- Synthetic data only: all examples are generated from team-authored templates with simulated metadata probabilities and 10 % label noise; real complaints will differ.
- Labeller bias: the rules that produced the labels reflect the team's own definition of 'genuine', 'unclear', and 'fake'.
- The score is advisory. It only orders the committee queue; it never rejects, hides or deletes a complaint.
- Text content is used only through the joke/abuse lexicon; no writing-style features are used.
