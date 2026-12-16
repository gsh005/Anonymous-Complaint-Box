"""Vercel Python function: the complaint server (all /api, /py, /committee/api, /models requests are
rewritten here by vercel.json; Flask still sees the original path)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from ccb.server.complaint_app import production_app  # noqa: E402

app = production_app()
