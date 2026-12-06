"""Turn stores_raw.json into the app's clean store database (data/stores.js)."""
import json, re, hashlib
from collections import Counter

raw = json.load(open("stores_raw.json"))

TERR = {
    "Stockton": "Stockton Metro", "French Camp": "Stockton Metro", "Linden": "Stockton Metro",
    "Lodi": "North County", "Acampo": "North County", "Woodbridge": "North County", "Lockeford": "North County",
    "Clements": "North County", "Victor": "North County", "Thornton": "North County",
    "Manteca": "South County", "Lathrop": "South County", "Ripon": "South County", "Escalon": "South County",
    "Tracy": "Tracy / West",
}
FLAG_PATTERNS = [
    ("onhold", r"On Hold"), ("prepay", r"Prepay"), ("temp", r"\(Temp"), ("se", r"\(SE\)"),
    ("na", r"\(NA\)"), ("escrow", r"Escrow"), ("collections", r"Collections"),
]

def clean_addr(a):
    """Geocoder-friendly street (unit numbers removed, obvious abbreviations expanded).
    The original address is always kept and shown; this only feeds the geocoder."""
    s = a
    s = re.sub(r"\b(Ste|Suite|Ut|Unit|Bldg)\b\.?\s*[\w&-]+(\s*&\s*\w+)?", "", s, flags=re.I)
    s = re.sub(r"\s#\s*\w+", "", s)
    s = re.sub(r"#\d+$", "", s)
    s = re.sub(r"\s-Suite.*$", "", s)
    s = re.sub(r"\bWy\b", "Way", s)
    s = re.sub(r"\bGrantline\b", "Grant Line", s, flags=re.I)
    s = re.sub(r"\bSate Rte\b", "State Route", s)
    s = re.sub(r"\bLower Sac\b", "Lower Sacramento", s)
    s = re.sub(r"\bPreshing\b", "Pershing", s)
    s = re.sub(r"\s+(Ste|Suite)\s*$", "", s, flags=re.I)
    s = re.sub(r"\s{2,}", " ", s).strip(" ,")
    return s

def tier(s):
    y, r = s["y2026"], s["recent"]
    if y <= 0:
        return "opp"
    if y >= 25 or r >= 10:
        return "high"
    if y >= 8 or r >= 3:
        return "med"
    return "low"

out = []
seen = Counter()
for s in raw:
    prods = [p for p in s["products"] if not p["p"].startswith("No net SKU")]
    flags = [k for k, pat in FLAG_PATTERNS if re.search(pat, s["name"])]
    issues = []
    if s["status"] == "ADJUSTMENT":
        issues.append("adjustment")
    if s["y2026"] <= 0:
        issues.append("noPositive")
    if any(p["y"] < 0 or p["r"] < 0 for p in prods):
        issues.append("returns")
    if not prods:
        issues.append("noSku")
    if s["recent"] < 0:
        issues.append("negRecent")
    base = re.sub(r"[^a-z0-9]+", "-", (s["name"] + " " + s["addr"]).lower()).strip("-")
    sid = hashlib.sha1(base.encode()).hexdigest()[:10]
    seen[sid] += 1
    assert seen[sid] == 1
    rec = {
        "id": sid,
        "n": s["name"],
        "a": s["addr"],
        "g": clean_addr(s["addr"]),
        "c": s["city"],
        "t": TERR[s["city"]],
        "st": {"REORDER": "reorder", "WIN BACK": "winback", "ADJUSTMENT": "adjustment", "VERIFY": "verify"}[s["status"]],
        "r": round(s["recent"], 2),
        "y": round(s["y2026"], 2),
        "e": round(s["y2026"] - s["recent"], 2),
        "p": [[p["p"], round(p["r"], 2), round(p["y"], 2)] for p in prods],
        "pr": tier(s),
        "f": flags,
        "i": issues,
    }
    out.append(rec)

print(Counter(o["pr"] for o in out))
print(Counter(o["t"] for o in out))
print("flags", Counter(f for o in out for f in o["f"]))
print("issues", Counter(f for o in out for f in o["i"]))
# addresses confirmed by the team (Dec 2026); win over the PDF text
ADDRESS_FIX = {
    "1119755018": "21050 N 99 Frontage Rd",
    "6f19fb7474": "24323 CA-99",
    "2e99951874": "215 N Ham Ln",
    "26d6595427": "2300 W Alpine Ave",
    "268f5f3cb1": "1001 H St",
    "749eda290a": "4501 Ingram Creek Rd"
}
for o in out:
    if o["id"] in ADDRESS_FIX:
        o["a"] = o["g"] = ADDRESS_FIX[o["id"]]
changed = [(o["a"], o["g"]) for o in out if o["a"] != o["g"]]
print(len(changed), changed[:40])

meta = {
    "source": "El Cejas San Joaquin County Sales Team Field Guide (Donaghy store order history, 2026 through reporting week 47). Source workbook: 2026 El Cejas Data.xlsx",
    "recentWeeks": [35, 47], "yearWeeks": [1, 47], "buyerWindow": "Aug 21 - Nov 19",
    "totals": {"locations": len(out), "y2026": 4449.04, "recent": 1314.75, "winback": sum(o["st"] == "winback" for o in out)},
}
js = "/* Generated from the El Cejas sales guide PDF. Do not edit by hand: re-run src/build_data.py. */\n"
js += "window.RUTA_META=" + json.dumps(meta, ensure_ascii=False) + ";\n"
js += "window.RUTA_STORES=" + json.dumps(out, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c") + ";\n"
import os
os.makedirs("../data", exist_ok=True)
open("../data/stores.js", "w").write(js)
json.dump(out, open("../data/stores.json", "w"), ensure_ascii=False, indent=1)
print(len(js), "bytes")
