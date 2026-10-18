#!/usr/bin/env python3
"""Build docs/data/cards.json, the compact card index the static site searches in the browser.

Inputs (Scryfall bulk data, see README):
  data/cards.jsonl   oracle-cards
  data/tags.jsonl    oracle-tags (Scryfall Tagger)
  data/prints.json   from build_prints.py: earliest release + cheapest price per oracle id

Row layout (keep in sync with docs/app.js):
  [name, mana_cost, mana_value, image_path, back_image_path, oracle_text,
   usd, first_release_year_month, commander_legal(0/1), [tag indexes], type_line]
"""
import json
import os

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data")
OUT = os.path.join(ROOT, "docs", "data")
SKIP = {"token", "double_faced_token", "emblem", "art_series", "vanguard", "scheme", "planar"}
FRONT = "https://cards.scryfall.io/normal/front/"
BACK = "https://cards.scryfall.io/normal/back/"


def img(c):
    iu = c.get("image_uris") or (c.get("card_faces") or [{}])[0].get("image_uris") or {}
    return iu.get("normal", "")


def main():
    prints = {}
    p = os.path.join(DATA, "prints.json")
    if os.path.exists(p):
        prints = json.load(open(p))

    direct, slugs, slug_ix = {}, [], {}
    for ln in open(os.path.join(DATA, "tags.jsonl"), encoding="utf-8"):
        t = json.loads(ln)
        for g in t.get("taggings", []):
            direct.setdefault(g["oracle_id"], []).append(t["slug"])

    rows = []
    for ln in open(os.path.join(DATA, "cards.jsonl"), encoding="utf-8"):
        c = json.loads(ln)
        legal = c.get("legalities", {}).get("commander") in ("legal", "restricted")
        if c.get("layout") in SKIP or (c.get("digital") and not legal):
            continue
        front = img(c)
        if not front.startswith(FRONT):
            continue
        faces = c.get("card_faces") or []
        back = ""
        if len(faces) > 1 and not c.get("image_uris"):
            b = (faces[1].get("image_uris") or {}).get("normal", "")
            back = b[len(BACK):] if b.startswith(BACK) else ""
        text = c.get("oracle_text")
        if text is None:
            text = "\n".join(f.get("oracle_text", "") for f in faces)
        cost = c.get("mana_cost") or (faces[0].get("mana_cost", "") if faces else "")
        pr = prints.get(c["oracle_id"])
        usd = pr[1] if pr and pr[1] is not None else (float(c["prices"]["usd"]) if (c.get("prices") or {}).get("usd") else None)
        rel = (pr[0] if pr else c.get("released_at", ""))[:7]
        tix = []
        for s in direct.get(c["oracle_id"], []):
            if s not in slug_ix:
                slug_ix[s] = len(slugs)
                slugs.append(s)
            tix.append(slug_ix[s])
        rows.append([c["name"], cost, c.get("cmc", 0), front[len(FRONT):], back, text or "",
                     usd, rel, 1 if legal else 0, tix, c.get("type_line", "")])

    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "cards.json"), "w", encoding="utf-8") as f:
        json.dump({"tags": slugs, "cards": rows}, f, ensure_ascii=False, separators=(",", ":"))
    size = os.path.getsize(os.path.join(OUT, "cards.json"))
    print("%d cards, %d tags, %.1f MB" % (len(rows), len(slugs), size / 1e6))


if __name__ == "__main__":
    main()
