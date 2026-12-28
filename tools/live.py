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


import http.cookiejar

JAR = http.cookiejar.CookieJar()
OPEN = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(JAR))


def haal(url, json_=True):
    with OPEN.open(urllib.request.Request(url, headers=UA), timeout=20) as r:
        data = r.read().decode("utf-8", "replace")
    return json.loads(data) if json_ else data


def tijd_ams(ts):
    return datetime.fromtimestamp(ts, AMS).strftime("%Y-%m-%dT%H:%M")


# ---------- bron 1: Yahoo, alle symbolen in één verzoek (met crumb) ----------
def yahoo_batch(symbolen):
    uit = {}
    try:
        try:
            OPEN.open(urllib.request.Request("https://fc.yahoo.com", headers=UA), timeout=15)
        except Exception:  # noqa: BLE001  (geeft 404 maar zet wel een cookie)
            pass
        crumb = haal("https://query2.finance.yahoo.com/v1/test/getcrumb", json_=False).strip()
        url = "https://query2.finance.yahoo.com/v7/finance/quote?symbols=" + urllib.parse.quote(",".join(symbolen)) + "&crumb=" + urllib.parse.quote(crumb)
        for q in haal(url)["quoteResponse"]["result"]:
            prijs, t = q.get("regularMarketPrice"), q.get("regularMarketTime")
            if prijs is None or t is None:
                continue
            uit[q["symbol"]] = {"koers": prijs, "vorige": q.get("regularMarketPreviousClose"), "munt": q.get("currency", ""), "tijd": tijd_ams(t)}
    except Exception as e:  # noqa: BLE001
        print("yahoo:", e, file=sys.stderr)
    return uit


# ---------- bron 2: Stooq (gratis, zonder sleutel) ----------
def stooq(sym):
    try:
        tekst = haal("https://stooq.com/q/d/l/?s=" + urllib.parse.quote(sym) + "&i=d", json_=False)
        rijen = [r for r in csv.DictReader(io.StringIO(tekst)) if r.get("Close")]
        if not rijen:
            print("stooq", sym, "geen data:", tekst[:60].replace("\n", " "), file=sys.stderr)
            return None
        laatste, vorige = rijen[-1], (rijen[-2] if len(rijen) > 1 else None)
        return {"koers": float(laatste["Close"]), "vorige": float(vorige["Close"]) if vorige else None, "munt": "", "tijd": laatste["Date"] + "T22:00"}
    except Exception as e:  # noqa: BLE001
        print("stooq", sym, e, file=sys.stderr)
        return None


def stooq_symbolen(yahoo):
    """Kandidaten op Stooq voor een Yahoo-symbool."""
    vast = {"^GSPC": ["^spx"], "^IXIC": ["^ndq"], "^AEX": ["^aex"], "^GDAXI": ["^dax"], "^STOXX50E": ["^sx5e", "^stx50e"], "EURUSD=X": ["eurusd"]}
    if yahoo in vast:
        return vast[yahoo]
    if "." in yahoo:
        base, beurs = yahoo.split(".", 1)
        return [base.lower() + "." + {"AS": "nl", "DE": "de"}.get(beurs, beurs.lower())]
    return [yahoo.lower() + ".us"]


# ---------- bron 2b: Google Finance (pagina, zonder sleutel) ----------
import re

GVAST = {"^GSPC": [".INX:INDEXSP"], "^IXIC": [".IXIC:INDEXNASDAQ"], "^AEX": ["AEX:INDEXEURO"], "^GDAXI": ["DAX:INDEXDB"],
         "^STOXX50E": ["SX5E:INDEXSTOXX"], "EURUSD=X": ["EUR-USD"]}


def g_getal(t):
    t = re.sub(r"[^0-9.,\-]", "", t or "")
    return float(t.replace(",", "")) if t else None


def google_symbolen(yahoo):
    if yahoo in GVAST:
        return GVAST[yahoo]
    if "." in yahoo:
        base, beurs = yahoo.split(".", 1)
        return [base + ":" + {"AS": "AMS", "DE": "ETR"}.get(beurs, beurs)]
    return [yahoo + ":NASDAQ", yahoo + ":NYSE"]


def google(sym):
    try:
        html = haal("https://www.google.com/finance/quote/" + urllib.parse.quote(sym, safe=":.-") + "?hl=en", json_=False)
        m = re.search(r'data-last-price="([0-9.]+)"', html)
        if not m:
            print("google", sym, "geen koers in pagina", file=sys.stderr)
            return None
        ts = re.search(r'data-last-normal-market-timestamp="([0-9]+)"', html)
        munt = re.search(r'data-currency-code="([A-Z]{3})"', html)
        pv = re.search(r"Previous close</div>.*?<div[^>]*>([^<]+)</div>", html, re.S)
        return {"koers": float(m.group(1)), "vorige": g_getal(pv.group(1)) if pv else None, "munt": munt.group(1) if munt else "",
                "tijd": tijd_ams(int(ts.group(1))) if ts else datetime.now(AMS).strftime("%Y-%m-%dT%H:%M")}
    except Exception as e:  # noqa: BLE001
        print("google", sym, e, file=sys.stderr)
        return None


# ---------- bron 3: CoinGecko voor crypto ----------
CG = {"BTC": "bitcoin", "ETH": "ethereum", "XRP": "ripple", "SOL": "solana"}


def coingecko(munten):
    ids = [CG[m] for m in munten if m in CG]
    if not ids:
        return {}
    try:
        d = haal("https://api.coingecko.com/api/v3/simple/price?ids=" + ",".join(ids) + "&vs_currencies=eur&include_24hr_change=true&include_last_updated_at=true")
    except Exception as e:  # noqa: BLE001
        print("coingecko:", e, file=sys.stderr)
        return {}
    uit = {}
    for m in munten:
        r = d.get(CG.get(m, ""), {})
        if "eur" in r:
            ch = r.get("eur_24h_change") or 0
            uit[m + "-EUR"] = {"koers": r["eur"], "vorige": r["eur"] / (1 + ch / 100), "munt": "EUR", "tijd": tijd_ams(r.get("last_updated_at") or time.time())}
    return uit


def alle_koersen(symbolen):
    res = yahoo_batch(symbolen)
    print(f"yahoo: {len(res)}/{len(symbolen)}")
    ontbreekt = [s for s in symbolen if s not in res]
    crypto = [s.split("-")[0] for s in ontbreekt if s.endswith("-EUR")]
    res.update(coingecko(crypto))
    eurusd = res.get("EURUSD=X")
    for s in [s for s in symbolen if s not in res and not s.endswith("-EUR")]:
        for kand in google_symbolen(s):
            q = google(kand)
            if q:
                res[s] = q
                break
    print(f"na google: {len(res)}/{len(symbolen)}")
    for s in [s for s in symbolen if s not in res and not s.endswith("-EUR")]:
        for kand in stooq_symbolen(s):
            q = stooq(kand)
            if q:
                res[s] = q
                break
    eurusd = res.get("EURUSD=X")
    # euro-aandeel niet gevonden? dan de Amerikaanse notering omrekenen naar euro
    for s in [s for s in symbolen if s not in res and s.endswith(".AS")]:
        q = stooq(s.split(".")[0].lower() + ".us")
        if q and eurusd:
            fx = eurusd["koers"]
            res[s] = {"koers": q["koers"] / fx, "vorige": (q["vorige"] / fx) if q["vorige"] else None, "munt": "EUR", "tijd": q["tijd"]}
    print(f"totaal: {len(res)}/{len(symbolen)}; ontbreekt: {[s for s in symbolen if s not in res]}")
    return res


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
    pos = symbolen()
    syms = sorted(set(pos.values()) | {m[2] for m in MARKTEN})
    res = alle_koersen(syms)
    munt_van = lambda sym, q: q["munt"] or ("EUR" if sym.endswith((".AS", ".DE", "-EUR")) else "USD")
    koersen = []
    for ticker, sym in pos.items():
        q = res.get(sym)
        if q:
            koersen.append([ticker, q["koers"], q["vorige"] or "", munt_van(sym, q), q["tijd"]])
    markten = []
    for naam, regio, sym in MARKTEN:
        q = res.get(sym)
        if q:
            pct = round((q["koers"] / q["vorige"] - 1) * 100, 2) if q["vorige"] else ""
            markten.append([naam, regio, round(q["koers"], 4 if q["koers"] < 10 else 2), pct, q["tijd"][:10]])
    if len(koersen) < 3:
        sys.exit("te weinig koersen opgehaald; niets geschreven")
    out = os.path.join(ROOT, "data")
    json.dump(encrypt(csv_tekst(["ticker", "koers", "vorige_slot", "munt", "tijd"], koersen), pub), open(os.path.join(out, "koersen.enc"), "w"))
    if len(markten) >= 3:
        json.dump(encrypt(csv_tekst(["naam", "regio", "waarde", "verandering_pct", "datum"], markten), pub), open(os.path.join(out, "markten.enc"), "w"))
    print(f"{len(koersen)} koersen, {len(markten)} markten geschreven")


if __name__ == "__main__":
    main()
