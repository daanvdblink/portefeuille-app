#!/usr/bin/env python3
"""Versleutel CSV-bestanden voor de portefeuille-app.

Gebruik: python3 tools/encrypt.py <map-met-csv> [<uitvoermap>]
Elke <naam>.csv wordt <uitvoermap>/<naam>.enc (standaard: data/ naast deze map).
Alleen de publieke sleutel (pubkey.json) is nodig; ontsleutelen kan alleen de app.
"""
import base64, json, os, sys
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
unb64 = lambda s: base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))

def pubkey():
    j = json.load(open(os.path.join(ROOT, "pubkey.json")))
    nums = ec.EllipticCurvePublicNumbers(int.from_bytes(unb64(j["x"]), "big"), int.from_bytes(unb64(j["y"]), "big"), ec.SECP256R1())
    return nums.public_key()

def encrypt(text, pub):
    eph = ec.generate_private_key(ec.SECP256R1())
    shared = eph.exchange(ec.ECDH(), pub)
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=b"\0" * 32, info=b"portefeuille-app").derive(shared)
    iv = os.urandom(12)
    ct = AESGCM(key).encrypt(iv, text.encode("utf-8"), None)
    n = eph.public_key().public_numbers()
    return {"v": 1, "epk": {"x": b64(n.x.to_bytes(32, "big")), "y": b64(n.y.to_bytes(32, "big"))}, "iv": b64(iv), "ct": b64(ct)}

def main():
    src = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, "data")
    os.makedirs(out, exist_ok=True)
    pub = pubkey()
    done = []
    for f in sorted(os.listdir(src)):
        if f.endswith(".csv"):
            text = open(os.path.join(src, f), encoding="utf-8-sig").read()
            json.dump(encrypt(text, pub), open(os.path.join(out, f[:-4] + ".enc"), "w"))
            done.append(f[:-4])
    print("versleuteld:", ", ".join(done))

if __name__ == "__main__":
    main()
