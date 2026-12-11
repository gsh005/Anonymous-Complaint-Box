# Rule 5: no access log, so no IPs, user agents or request times are written anywhere.
accesslog = None
errorlog = "-"
loglevel = "warning"
workers = 1          # SQLite + in-process lock: keep a single worker process
threads = 8
