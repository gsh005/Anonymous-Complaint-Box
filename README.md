# Anonymous Campus Complaint Box

    pip install -r requirements.txt
    python run.py            # opens http://127.0.0.1:5002
    python -m pytest

1. Register three students: USN001, USN002, USN003 (password `demo`). Use "Sign out" between them.
2. File a complaint, unlock another key, endorse it.
3. Committee and backend data: http://127.0.0.1:5000/committee (any user name, password `committee`).

Nithya: implement `score()` in `ccb/ml/model.py`.
