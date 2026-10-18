# Gemello

Trova il gemello di ogni carta Magic: scrivi una carta e vedi quelle che fanno la stessa identica cosa, dalla più vicina come costo di mana.

Sito statico: tutta la ricerca gira nel browser, non serve un server.

## Regole di ricerca
- Il testo della carta cercata deve comparire **parola per parola all'inizio di una riga** della carta candidata. Quello che segue è libero, quello che modifica la frase no (`Counter target spell.` sì, `Counter target noncreature spell.` no).
- Due gruppi: **solo questo effetto** e **questo effetto più qualcosa in più**. In ogni gruppo si ordina per costo di mana più vicino, poi per meno testo aggiunto.
- Cliccando una riga di testo si cerca solo quella; cliccando un tag si tengono solo i gemelli con quel tag.

## Rigenerare i dati
`docs/data/cards.json` viene dai bulk di [Scryfall](https://scryfall.com/docs/api/bulk-data) (`oracle_cards`, `oracle_tags`, `default_cards`):

```bash
mkdir data   # cards.jsonl, tags.jsonl dai bulk oracle_cards e oracle_tags
python3 build_prints.py   # data/prints.json: prima stampa e prezzo più basso
python3 build_data.py     # docs/data/cards.json
```

## Provarlo in locale
```bash
cd docs && python3 -m http.server 8000
```

Carte, immagini e prezzi: Scryfall. Tag: Scryfall Tagger. Progetto non ufficiale, non prodotto né approvato da Wizards of the Coast.
