import hashlib
from .encoding import canonical_json
GENESIS="00"*32
def entry_hash(prev_hash,entry):
    return hashlib.sha256(bytes.fromhex(prev_hash)+canonical_json({k:v for k,v in entry.items() if k!="hash"})).hexdigest()
def verify_chain(entries):
    prev=GENESIS
    for i,e in enumerate(entries):
        if e.get("seq")!=i or e.get("hash")!=entry_hash(prev,e): return False,i
        prev=e["hash"]
    return True,None
