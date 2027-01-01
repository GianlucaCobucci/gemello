"""Aggiunge a docs/collezione.txt le carte dei CSV delle app di scansione.

    python3 build_collection.py file.csv [altri.csv]

Riconosce da solo ManaBox e Dragon Shield. Ogni carta compare una volta sola, qualunque sia il numero
di copie o di edizioni: conta solo se c'è o no. Le carte già presenti non vengono toccate.
Le carte segnate come proxy in ManaBox non si aggiungono: non sono possedute.
"""
import csv, sys
from pathlib import Path

OUT = Path(__file__).parent / "docs" / "collezione.txt"
HEAD = "# Le carte che possiedo: nome inglese, una per riga, senza doppioni. Aggiornato da build_collection.py."


def key(name):
    return name.split(" // ")[0].lower()


def read(path):
    lines = Path(path).read_text(encoding="utf-8-sig").splitlines()
    if lines[0].strip('"').startswith("sep="):
        lines = lines[1:]
    rows = list(csv.DictReader(lines))
    col = next((c for c in ("Card Name", "Name") if c in rows[0]), None)
    if not col:
        sys.exit(f"{path}: non è un CSV di ManaBox o Dragon Shield")
    return [r[col].strip() for r in rows if r.get("Proxy") != "true"]


def main(paths):
    old = OUT.read_text(encoding="utf-8").splitlines() if OUT.exists() else []
    cards = {key(n): n for n in old if n and not n.startswith("#")}
    for p in paths:
        names = {key(n): n for n in read(p)}
        new = {k: n for k, n in names.items() if k not in cards}
        cards.update(new)
        print(f"{Path(p).name}: {len(names)} carte diverse, {len(names) - len(new)} già presenti, {len(new)} aggiunte")
        if len(new) < 300:
            print("  " + " | ".join(sorted(new.values())))
    OUT.write_text("\n".join([HEAD, *(cards[k] for k in sorted(cards))]) + "\n", encoding="utf-8")
    print(f"totale: {len(cards)} carte diverse")


main(sys.argv[1:])
