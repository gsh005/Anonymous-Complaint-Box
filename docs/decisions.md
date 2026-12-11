# Departures from PROJECT_SPEC.md
- Signing runs in a local app (ccb/web/student_app.py) on the student computer, not Pyodide.
- db, verifier and policy live in complaint_app.py. Only the college ring exists.
- round_id is monthly: <semester>-M<month>.
- lsag.sign and ring_hash take an optional ring_id.
- Attacks are tested in tests/test_all.py.
# Not built yet
hybrid_enc, guided form, en/kn/hi, speech-to-text, committee decryption,
follow-ups, self-identification, /verify and /help pages, attacks/ scripts, bench/.
