"""Pre-locate every store so the map is instant for the whole team.

Runs inside the GitHub Action (it has internet). Writes data/geo.js.
1) US Census Geocoder batch (one request for all addresses, free, no key)
2) OpenStreetMap Nominatim for anything Census missed (1 request/second, per its policy)
3) Photon (OSM) as a last try
Addresses that still can't be found are written as "failed" so the app lists them for a manual pin.
Nothing is guessed: only results inside San Joaquin County with street or house precision are kept.
"""
import csv, io, json, os, re, sys, time, urllib.parse, urllib.request, uuid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STORES = json.load(open(os.path.join(ROOT, "data", "stores.json")))
OUT = os.path.join(ROOT, "data", "geo.js")
BBOX = (37.05, 38.80, -121.75, -120.35)  # s, n, w, e: San Joaquin, Stanislaus, Sacramento
UA = "Ruta360-geocoder/1.0 (El Cejas sales app; GitHub Action)"

def inbox(lat, lng):
    return BBOX[0] < lat < BBOX[1] and BBOX[2] < lng < BBOX[3]

def load_existing():
    if not os.path.exists(OUT):
        return {}
    m = re.search(r"window\.RUTA_GEO\s*=\s*(\{.*\});", open(OUT).read(), re.S)
    return json.loads(m.group(1)) if m else {}

def census_batch(rows):
    boundary = uuid.uuid4().hex
    buf = io.StringIO()
    w = csv.writer(buf)
    for r in rows:
        w.writerow([r["id"], r["g"] or r["a"], r["c"], "CA", ""])
    body = (
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"benchmark\"\r\n\r\nPublic_AR_Current\r\n"
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"addressFile\"; filename=\"a.csv\"\r\nContent-Type: text/csv\r\n\r\n"
        + buf.getvalue() + f"\r\n--{boundary}--\r\n"
    ).encode()
    req = urllib.request.Request("https://geocoding.geo.census.gov/geocoder/locations/addressbatch", data=body,
                                 headers={"Content-Type": f"multipart/form-data; boundary={boundary}", "User-Agent": UA})
    txt = urllib.request.urlopen(req, timeout=300).read().decode("utf-8", "replace")
    out = {}
    for row in csv.reader(io.StringIO(txt)):
        if len(row) >= 6 and row[2] == "Match" and row[5]:
            lng, lat = map(float, row[5].split(","))
            if inbox(lat, lng):
                out[row[0]] = {"lat": round(lat, 6), "lng": round(lng, 6), "q": "exact" if row[3] == "Exact" else "street", "src": "census"}
    return out

def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "en"})
    return json.loads(urllib.request.urlopen(req, timeout=30).read())

def nominatim(s):
    q = urllib.parse.urlencode({"format": "jsonv2", "limit": 1, "countrycodes": "us", "street": s["g"] or s["a"], "city": s["c"], "state": "California"})
    try:
        j = get_json("https://nominatim.openstreetmap.org/search?" + q)
    except Exception:
        return None
    if j:
        h = j[0]; lat, lng, rank = float(h["lat"]), float(h["lon"]), int(h.get("place_rank", 0))
        if inbox(lat, lng) and rank >= 26:
            return {"lat": round(lat, 6), "lng": round(lng, 6), "q": "exact" if rank >= 30 else "street", "src": "nominatim"}
    return None

def name_search(s, geo):
    """Last try: other spellings of the address, then the store's name in its city, kept only if near that city's other stores."""
    pts = [geo[x["id"]] for x in STORES if x["c"] == s["c"] and x["id"] in geo and geo[x["id"]].get("q") != "failed"]
    near = (sum(p["lat"] for p in pts) / len(pts), sum(p["lng"] for p in pts) / len(pts)) if pts else None
    a = s["g"] or s["a"]
    num = (re.match(r"\d+", a) or [""])[0] if re.match(r"\d+", a) else ""
    qs = [f"{a}, {s['c']}, California"]
    if re.search(r"\b(CA|Hwy|Highway|SR|State Route)[- ]?99\b", a, re.I):
        qs += [f"{num} N Highway 99, {s['c']}, California", f"{num} State Route 99, {s['c']}, California"]
    nm = re.sub(r"\(.*?\)|#\s*\d+|/.*$|,?\s*(Inc|LLC|Corp)\.?$", "", s["n"], flags=re.I).strip()
    qs += [f"{nm}, {s['c']}, California"]
    for i, q in enumerate(qs):
        u = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode({"format": "jsonv2", "limit": 5, "countrycodes": "us", "q": q,
            "viewbox": f"{BBOX[2]},{BBOX[1]},{BBOX[3]},{BBOX[0]}", "bounded": 1})
        try:
            j = get_json(u)
        except Exception:
            j = []
        time.sleep(1.1)
        for h in j or []:
            lat, lng, rank = float(h["lat"]), float(h["lon"]), int(h.get("place_rank", 0))
            if not inbox(lat, lng) or rank < 26:
                continue
            if near:
                dlat, dlng = (lat - near[0]) * 111, (lng - near[1]) * 88
                if (dlat * dlat + dlng * dlng) ** 0.5 > (12 if i == len(qs) - 1 else 25):
                    continue
            return {"lat": round(lat, 6), "lng": round(lng, 6), "q": "exact" if rank >= 30 or i == len(qs) - 1 else "street",
                    "src": "name-search" if i == len(qs) - 1 else "nominatim-free"}
    return None

def photon(s):
    q = urllib.parse.urlencode({"q": f'{s["g"] or s["a"]}, {s["c"]}, CA', "limit": 1, "bbox": f"{BBOX[2]},{BBOX[0]},{BBOX[3]},{BBOX[1]}"})
    try:
        j = get_json("https://photon.komoot.io/api/?" + q)
    except Exception:
        return None
    f = (j.get("features") or [None])[0]
    if f:
        lng, lat = f["geometry"]["coordinates"]; ty = f["properties"].get("type")
        if inbox(lat, lng) and ty in ("house", "street"):
            return {"lat": round(lat, 6), "lng": round(lng, 6), "q": "exact" if ty == "house" else "street", "src": "photon"}
    return None

def main():
    # keep earlier finds, but look a store up again if its address changed since (each result remembers the address it used)
    addr = {s["id"]: (s.get("g") or s.get("a") or "") + ", " + s.get("c", "") for s in STORES}
    redo = set()   # add store ids here to force a fresh lookup of an old automatic pin
    geo = {k: v for k, v in load_existing().items()
           if v.get("q") != "failed" and v.get("addr", addr.get(k)) == addr.get(k) and not (k in redo and "addr" not in v)}
    todo = [s for s in STORES if s["id"] not in geo]
    print(f"{len(STORES)} stores, {len(todo)} to locate")
    if todo:
        try:
            got = census_batch(todo)
            geo.update(got)
            print(f"Census matched {len(got)}")
        except Exception as e:
            print("Census batch failed:", e)
    todo = [s for s in STORES if s["id"] not in geo]
    for i, s in enumerate(todo):
        r = nominatim(s)
        time.sleep(1.1)
        if not r:
            r = photon(s)
            time.sleep(0.4)
        if not r:
            r = name_search(s, geo)
        geo[s["id"]] = r or {"q": "failed", "src": "none"}
        print(f"  {i + 1}/{len(todo)} {s['n']}: {geo[s['id']].get('src')}")
    # exact pins confirmed by the team
    for k, (lat, lng) in {"6f19fb7474": [38.2063419, -121.2645416], "26d6595427": [37.9712191, -121.3331343]}.items():
        geo[k] = {"lat": lat, "lng": lng, "q": "exact", "src": "confirmed"}
    for k, v in geo.items():
        if k in addr:
            v["addr"] = addr[k]
    ok = sum(1 for v in geo.values() if v.get("q") != "failed")
    print(f"Located {ok} of {len(STORES)}")
    with open(OUT, "w") as f:
        f.write("/* Store locations, created by scripts/geocode.py in the GitHub Action. */\n")
        f.write("window.RUTA_GEO=" + json.dumps(geo, separators=(",", ":")) + ";\n")

if __name__ == "__main__":
    main()
