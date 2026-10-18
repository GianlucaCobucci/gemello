"""Stream Scryfall default_cards -> data/prints.json {oracle_id: [first_release, min_usd, min_eur]}.
Mirrors the site's definition: earliest printing for age, cheapest paper printing for price."""
import gzip, json, sys, urllib.request
H = {"User-Agent": "gemello/0.1", "Accept": "application/json"}
bulk = json.load(urllib.request.urlopen(urllib.request.Request("https://api.scryfall.com/bulk-data", headers=H)))
url = next(x["jsonl_download_uri"] for x in bulk["data"] if x["type"] == "default_cards")
print(url, flush=True)
out = {}
req = urllib.request.Request(url, headers={**H, "Accept": "*/*"})
with gzip.open(urllib.request.urlopen(req), "rt", encoding="utf-8") as f:
    for ln in f:
        c = json.loads(ln)
        oid = c.get("oracle_id") or (c.get("card_faces") or [{}])[0].get("oracle_id")
        if not oid or c.get("digital") or c.get("oversized") or c.get("border_color") == "gold":
            continue
        r = out.setdefault(oid, [c["released_at"], None, None])
        r[0] = min(r[0], c["released_at"])
        for i, k in ((1, "usd"), (1, "usd_foil"), (1, "usd_etched"), (2, "eur"), (2, "eur_foil"), (2, "eur_etched")):
            v = (c.get("prices") or {}).get(k)
            if v:
                v = float(v)
                r[i] = v if r[i] is None else min(r[i], v)
json.dump(out, open("data/prints.json", "w"))
print(len(out), "cards", flush=True)
