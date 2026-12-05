import re, json, sys
from collections import Counter
txt = open(__import__("sys").argv[1] if len(__import__("sys").argv)>1 else "guide.txt").read()
lines = txt.split("\n")
STAT = ["WIN BACK", "REORDER", "ADJUSTMENT", "VERIFY"]
FU = re.compile(r"^(WIN BACK|REORDER|ADJUSTMENT|VERIFY|Store total|-?[\d.,]+ recent|-?[\d.,]+ in 2026)$")
NUM = re.compile(r"^-?[\d.,]+$")
started = False
blocks, cur = [], None
for ln in lines:
    if "Store-by-store order history" in ln:
        started = True
    if not started or ln.startswith("EL CEJAS") or "Store / shipping address" in ln or "Locations are alphabetical" in ln:
        continue
    chunks = [c for c in re.split(r"\s{2,}", ln.strip()) if c]
    if not chunks:
        continue
    store_c, fu_c, prod = None, None, None
    # trailing numbers
    if len(chunks) >= 3 and NUM.match(chunks[-1]) and NUM.match(chunks[-2]):
        prod = (chunks[-3], float(chunks[-2].replace(",", "")), float(chunks[-1].replace(",", "")))
        chunks = chunks[:-3]
    elif len(chunks) >= 1 and re.match(r"^No net SKU", chunks[-1].split("  ")[0]):
        chunks = chunks[:-1]
    elif len(chunks) >= 1 and re.search(r"No net SKU quantities in either period 0 0$", chunks[-1]):
        chunks = chunks[:-1]
    rest = []
    for c in chunks:
        if FU.match(c):
            fu_c = c
        else:
            rest.append(c)
    if rest:
        store_c = " ".join(rest)
    if fu_c in STAT:
        cur = dict(store=[], fu=[], products=[])
        blocks.append(cur)
    if cur is None:
        continue
    if store_c:
        cur["store"].append(store_c)
    if fu_c:
        cur["fu"].append(fu_c)
    if prod:
        cur["products"].append(dict(p=prod[0], r=prod[1], y=prod[2]))

out = []
for b in blocks:
    sl = b["store"]
    status = b["fu"][0]
    rec = next(float(x.split()[0].replace(",", "")) for x in b["fu"] if x.endswith("recent"))
    yr = next(float(x.split()[0].replace(",", "")) for x in b["fu"] if x.endswith("in 2026"))
    city = sl[-1]
    ai = max(i for i, s in enumerate(sl[:-1]) if re.match(r"^\d", s))
    out.append(dict(name=" ".join(sl[:ai]), addr=" ".join(sl[ai:-1]), city=city, status=status,
                    recent=rec, y2026=yr, products=b["products"]))

print(len(out), "stores; recent", round(sum(s["recent"] for s in out), 2), "2026", round(sum(s["y2026"] for s in out), 2))
print(Counter(s["status"] for s in out))
bad = [(s["name"], s["recent"], s["y2026"], round(sum(p["r"] for p in s["products"]), 2), round(sum(p["y"] for p in s["products"]), 2))
       for s in out if abs(sum(p["y"] for p in s["products"]) - s["y2026"]) > 0.02 or abs(sum(p["r"] for p in s["products"]) - s["recent"]) > 0.02]
print("mismatch", len(bad), bad[:20])
print(Counter(s["city"] for s in out))
odd = [s for s in out if not s["name"] or not s["addr"]]
print("odd", odd[:5])
json.dump(out, open("stores_raw.json", "w"), indent=1)
