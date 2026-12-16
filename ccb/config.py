"""Shared constants (PROJECT_SPEC.md section 6.7). Changes need a note in the team chat."""
import os

DEMO_MODE = os.getenv("DEMO_MODE") == "1"

MIN_RING_SIZE = 3 if DEMO_MODE else 20
ENDORSEMENT_K = 3
WAITING_PERIOD_DAYS = 3
ESCROW_RELEASE_COUNT = 2      # distinct complainants against the same target
MAX_RING_SIZE = 500
MAX_BODY_BYTES = 256_000
MAX_TEXT_CHARS = 4000
RATE_LIMIT_PER_MIN = 10       # per connection, in-memory counter only

# Enumerations used by the guided form and the verifier (section 6.2)
CATEGORIES = ("harassment", "ragging", "bribe", "unfair_marks", "safety", "other")
ROLES = ("teacher", "staff", "senior", "organizer", "other")
WHEN = ("today", "this_week", "this_month")
PLACES = ("classroom", "lab", "library", "hostel", "canteen", "office", "sports_ground", "bus", "online", "other")
WITNESSES = ("yes", "no", "unknown")
LANGS = ("en", "kn", "hi")
STATUSES = ("escrowed", "pending", "actionable", "under_investigation", "closed_upheld", "closed_not_upheld")
DECISIONS = ("under_investigation", "closed_upheld", "closed_not_upheld")

# Where the servers keep their files
DATA_DIR = os.getenv("CCB_DATA_DIR") or ("/tmp/ccb-data" if os.getenv("VERCEL") else "data")   # Vercel: only /tmp is writable
