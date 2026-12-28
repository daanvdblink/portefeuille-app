#!/usr/bin/env python3
"""Haalt actuele koersen op bij Yahoo Finance en schrijft ze versleuteld naar data/.

Welke aandelen nodig zijn, leest het script uit de versleutelde posities (data/posities.enc),
met de sleutel uit het GitHub-geheim PORTEFEUILLE_KEY. Zo staat nergens leesbaar in de
repository welke aandelen erin zitten.
Schrijft data/koersen.enc (ticker, koers, vorige_slot, munt, tijd) en data/markten.enc.
"""
import csv, io, json, os, sys, time, urllib.request, urllib.parse
from datetime import datetime, timezone, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from encrypt import encrypt, pubkey  # noqa: E402

ROOT = os.path.dirname(HERE)
UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"}
AMS = timezone(timedelta(hours=1))  # tijden in de app worden in Nederlandse tijd getoond


def quote(symbol):
    url = "https://query1.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(symbol) + "?range=5d&interval=1d"
    for poging in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
                meta = json.load(r)["chart"]["result"][0]["meta"]
            prijs = meta.get("regularMarketPrice")
            vorige = meta.get("chartPreviousClose") or meta.get("previousClose")
            t = meta.get("regularMarketTime")
            if prijs is None or t is None:
                return None
            return {"koers": prijs, "vorige": vorige, "munt": meta.get("currency", ""),
                    "tijd": datetime.fromtimestamp(t, AMS).strftime("%Y-%m-%dT%H:%M")}
        except Exception as e:  # noqa: BLE001
            print("fout", symbol, e, file=sys.stderr)
            time.sleep(2)
    return None


MARKTEN = [
    ["AEX", "Nederland", "^AEX"],
    ["S&P 500", "Verenigde Staten", "^GSPC"],
    ["Nasdaq Composite", "Verenigde Staten", "^IXIC"],
    ["Euro Stoxx 50", "Eurozone", "^STOXX50E"],
    ["DAX", "Duitsland", "^GDAXI"],
    ["EUR/USD", "Valuta", "EURUSD=X"],
    ["Bitcoin (EUR)", "Crypto", "BTC-EUR"],
]


def ontsleutel(box, sleutel):
    import base64
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    unb = lambda t: base64.urlsafe_b64decode(t + "=" * (-len(t) % 4))
    d, x, y = sleutel.strip().split(".")
    priv = ec.EllipticCurvePrivateNumbers(int.from_bytes(unb(d), "big"), ec.EllipticCurvePublicNumbers(int.from_bytes(unb(x), "big"), int.from_bytes(unb(y), "big"), ec.SECP256R1())).private_key()
    epk = ec.EllipticCurvePublicNumbers(int.from_bytes(unb(box["epk"]["x"]), "big"), int.from_bytes(unb(box["epk"]["y"]), "big"), ec.SECP256R1()).public_key()
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=b"\0" * 32, info=b"portefeuille-app").derive(priv.exchange(ec.ECDH(), epk))
    return AESGCM(key).decrypt(unb(box["iv"]), unb(box["ct"]), None).decode("utf-8")


def symbolen():
    """Yahoo-symbool per positie: dollarposities zoals ze zijn, euro-aandelen op Amsterdam, euro-ETF's op Xetra, crypto in euro."""
    sleutel = os.environ.get("PORTEFEUILLE_KEY", "")
    if not sleutel:
        sys.exit("geheim PORTEFEUILLE_KEY ontbreekt")
    rijen = list(csv.DictReader(io.StringIO(ontsleutel(json.load(open(os.path.join(ROOT, "data", "posities.enc"))), sleutel))))
    uit = {"EURUSD": "EURUSD=X"}
    for r in rijen:
        t, munt, cat = r.get("ticker", ""), (r.get("munt") or "").upper(), (r.get("categorie") or "").lower()
        if not t or t == "CASH":
            continue
        if cat == "crypto":
            uit[t] = t + "-EUR"
        elif munt == "USD":
            uit[t] = t
        elif "etf" in cat:
            uit[t] = t + ".DE"
        else:
            uit[t] = t + ".AS"
    return uit


def csv_tekst(kop, rijen):
    buf = io.StringIO()
    w = csv.writer(buf, quoting=csv.QUOTE_ALL)
    w.writerow(kop)
    w.writerows(rijen)
    return buf.getvalue()


def main():
    pub = pubkey()
    cache = {}
    get = lambda s: cache.setdefault(s, quote(s))
    koersen = []
    for ticker, sym in symbolen().items():
        q = get(sym)
        if q:
            koersen.append([ticker, q["koers"], q["vorige"] or "", q["munt"], q["tijd"]])
    markten = []
    for naam, regio, sym in MARKTEN:
        q = get(sym)
        if q:
            pct = round((q["koers"] / q["vorige"] - 1) * 100, 2) if q["vorige"] else ""
            markten.append([naam, regio, round(q["koers"], 4 if q["koers"] < 10 else 2), pct, q["tijd"][:10]])
    if len(koersen) < 3:
        sys.exit("te weinig koersen opgehaald; niets geschreven")
    out = os.path.join(ROOT, "data")
    json.dump(encrypt(csv_tekst(["ticker", "koers", "vorige_slot", "munt", "tijd"], koersen), pub), open(os.path.join(out, "koersen.enc"), "w"))
    if len(markten) >= 3:
        json.dump(encrypt(csv_tekst(["naam", "regio", "waarde", "verandering_pct", "datum"], markten), pub), open(os.path.join(out, "markten.enc"), "w"))
    print(f"{len(koersen)} koersen, {len(markten)} markten")


if __name__ == "__main__":
    main()
