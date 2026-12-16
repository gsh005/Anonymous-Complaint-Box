"""Vercel Python function: the registration desk (/desk/* is rewritten here). A separate function,
so it runs in its own process and shares no memory or storage with the complaint server."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from ccb.server.desk_app import production_app  # noqa: E402

app = production_app()
