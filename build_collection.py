"""Aggiorna docs/collezione.txt dai CSV delle app di scansione.

    python3 build_collection.py manabox.csv all-folders.csv
    python3 build_collection.py --solo-nuove mazzo.csv

Riconosce da solo ManaBox e Dragon Shield. Ogni app ha la sua sezione: un CSV nuovo sostituisce
solo la sezione della sua app, le altre restano. Con --solo-nuove (le scansioni dei mazzi) aggiunge
soltanto le carte che non ci sono ancora, confrontando i nomi. Nel file finiscono solo quantità e nome.
"""
import csv, re, sys
from collections import Counter
from pathlib import Path

OUT = Path(__file__).parent / "docs" / "collezione.txt"
HEAD = "# Le carte che possiedo: quantità e nome inglese, una per riga. Generato da build_collection.py."


def read(path):
    lines = Path(path).read_text(encoding="utf-8-sig").splitlines()
    if lines[0].strip('"').startswith("sep="):
        lines = lines[1:]
    rows = list(csv.DictReader(lines))
    cards = Counter()
    if "ManaBox ID" in rows[0]:
        for r in rows:
            cards[r["Name"]] += int(r["Quantity"])
        return "ManaBox", cards
    if "Folder Name" in rows[0]:
        legends = {"Leggende ITA": Counter(), "": Counter()}
        for r in rows:
            n = int(r["Quantity"])
            # Le Legends italiane sono nell'album "Leggende ITA" e di nuovo nel Volume 1: sono le stesse carte, contale una volta.
            if r["Set Code"] == "LEGI":
                legends["Leggende ITA" if r["Folder Name"] == "Leggende ITA" else ""][r["Card Name"]] += n
            else:
                cards[r["Card Name"]] += n
        return "Dragon Shield", cards + (legends["Leggende ITA"] | legends[""])
    sys.exit(f"{path}: non è un CSV di ManaBox o Dragon Shield")


def key(name):
    return name.split(" // ")[0].lower()


def main(args):
    only_new = "--solo-nuove" in args
    paths = [a for a in args if a != "--solo-nuove"]
    parts, name = {}, None
    for line in OUT.read_text(encoding="utf-8").splitlines() if OUT.exists() else []:
        if line.startswith("## "):
            name = line[3:]; parts[name] = Counter()
        elif name and (m := re.match(r"(\d+) (.+)", line)):
            parts[name][m[2]] += int(m[1])
    for p in paths:
        name, cards = read(p)
        if only_new:
            have = {key(c) for part in parts.values() for c in part}
            new = {c: n for c, n in cards.items() if key(c) not in have}
            parts.setdefault("Altre carte", Counter()).update(new)
            print(f"{Path(p).name}: {len(cards)} nomi, {len(cards) - len(new)} già presenti, {len(new)} aggiunti: {', '.join(sorted(new))}")
        else:
            parts[name] = cards
    text = [HEAD]
    for name in sorted(parts):
        text += ["", f"## {name}"] + [f"{parts[name][c]} {c}" for c in sorted(parts[name], key=str.lower)]
        print(f"{name}: {sum(parts[name].values())} carte, {len(parts[name])} nomi")
    OUT.write_text("\n".join(text) + "\n", encoding="utf-8")
    total = sum(parts.values(), Counter())
    print(f"totale: {sum(total.values())} carte, {len(total)} nomi")


main(sys.argv[1:])
