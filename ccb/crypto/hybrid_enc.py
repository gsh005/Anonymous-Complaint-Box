"""ECIES-style encryption for "committee only" fields (spec 5.5).

ECDH on secp256k1 using our own curve.py, then HKDF-SHA256, then AES-256-GCM.
This is the only crypto/ file allowed to use the `cryptography` package (spec rule 1).

Wire format: {"eph": compressed point hex, "nonce": 12-byte hex, "ct": ciphertext||tag hex}

The browser does the same thing: ECDH with curve.py inside Pyodide and HKDF + AES-GCM
with WebCrypto (frontend/src/lib/crypto-web.ts). Both sides use the constants below.
"""
import secrets
from .curve import G, N_ORDER, Point, scalar_mult, point_to_hex, point_from_hex

HKDF_SALT = b"CCB-HYBRID-v1"
AAD = b"CCB-COMMITTEE-ONLY"


def committee_keygen() -> tuple[int, Point]:
    d = secrets.randbelow(N_ORDER - 1) + 1
    return d, scalar_mult(d, G)


def committee_key_from_seed(seed: bytes) -> int:
    """Re-derive the committee private key from a secret seed (env var on hosts without a disk)."""
    import hashlib, hmac
    if len(seed) < 32:
        raise ValueError("seed must be at least 32 bytes")
    return int.from_bytes(hmac.new(seed, b"CCB-COMMITTEE-KEY", hashlib.sha512).digest(), "big") % (N_ORDER - 1) + 1


def ecdh_secret(priv: int, pub: Point) -> bytes:
    S = scalar_mult(priv, pub)
    if S.x is None:
        raise ValueError("bad shared point")
    return S.x.to_bytes(32, "big")


def _key(ikm: bytes, eph_hex: str) -> bytes:
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=HKDF_SALT, info=bytes.fromhex(eph_hex)).derive(ikm)


def encrypt_for_committee(plaintext: bytes, committee_pub: Point) -> dict:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    e = secrets.randbelow(N_ORDER - 1) + 1
    eph = point_to_hex(scalar_mult(e, G))
    nonce = secrets.token_bytes(12)
    ct = AESGCM(_key(ecdh_secret(e, committee_pub), eph)).encrypt(nonce, plaintext, AAD)
    return {"eph": eph, "nonce": nonce.hex(), "ct": ct.hex()}


def decrypt_as_committee(blob: dict, committee_priv: int) -> bytes:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    eph = point_from_hex(blob["eph"])          # raises if not on curve / infinity
    nonce = bytes.fromhex(blob["nonce"])
    if len(nonce) != 12:
        raise ValueError("bad nonce")
    return AESGCM(_key(ecdh_secret(committee_priv, eph), blob["eph"])).decrypt(nonce, bytes.fromhex(blob["ct"]), AAD)
