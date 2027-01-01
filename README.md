# Gemello

Trova il gemello di ogni carta Magic: scrivi una carta e vedi quelle che fanno la stessa identica cosa, dalla più vicina come costo di mana.

Sito statico: tutta la ricerca gira nel browser, non serve un server.

## Regole di ricerca
- Il tool individua l'**effetto importante** della carta: ignora le righe di sole keyword (Flash, Flying, Cycling…), toglie il prefisso di costo o trigger (`{2}{U}, Discard:` / `When you cycle this card,`) e le code qualificative (`you don't control`, `this turn`). Se nessuna carta ha tutte le righe, cerca la riga più specifica che ha dei gemelli; se ancora niente, lo accorcia di una parola alla volta (minimo 3). In entrambi i casi la pagina lo dice.
- La carta candidata deve contenere quell'effetto **parola per parola**, all'inizio di una riga o di una proposizione (dopo `,` `:` `.`). Quello che segue è libero, quello che modifica la frase no (`Counter target spell.` sì, `Counter target noncreature spell.` no).
- Tre gruppi: **solo questo effetto**, **questo effetto più qualcosa in più** (con etichetta ⚠ se segue una condizione come `unless`, `if`, `only`, e in quel caso viene dopo le aggiunte semplici) e **stesso effetto con un numero diverso** (danni, costi, carte; vengono prima i numeri più vicini). In ogni gruppo si ordina per costo di mana più vicino, poi per meno testo aggiunto.
- "This creature", "this artifact" e il nome della carta contano come la stessa cosa.
- La parte di testo che combacia è evidenziata nei risultati. Il link **Segnala** apre una issue GitHub già compilata.
- La riga evidenziata in ambra è quella cercata. Cliccando un'altra riga si sceglie a mano; cliccando un tag si tengono solo i gemelli con quel tag.

## Mazzo
`docs/deck.html`: si incolla una lista in testo (Moxfield: `1 Sol Ring`, `1x Sol Ring`, `1 Sol Ring (CMM) 301`, `*F*`, carte doppie `A // B`, intestazioni `SIDEBOARD:` / `Commander`). Ogni riga mostra la carta e i primi 5 risultati della ricerca singola. Il testo resta nel `localStorage` del browser. Parser e righe sono in `docs/engine.js` (`parseDeckList`, `findCard`, `deckRow`) e coperti dai test.

## I miei mazzi
`docs/mazzi.html` mostra i mazzi Commander salvati in `docs/mazzi/`. L'archivio è fatto di file di testo, uno per mazzo: in alto `Nome:`, `Bracket:`, `Aggiornato:`, `Piano:` (e `Nota:` se serve), poi una riga vuota e la lista, con il comandante come prima carta. `docs/mazzi/indice.json` dice quali mazzi mostrare e in che ordine.

Per aggiornare un mazzo si cambia il suo file `.txt` (lista e riga `Aggiornato:`), si controlla con `node tests/mazzi.test.js` e si pubblica su `main`. Le versioni precedenti restano nella cronologia di GitHub.

`docs/collezione.txt` elenca le carte possedute (solo quantità e nome inglese). Si genera dai CSV delle app di scansione, ManaBox e Dragon Shield: `python3 build_collection.py file.csv`. Per le scansioni dei mazzi si usa `python3 build_collection.py --solo-nuove file.csv`, che aggiunge solo le carte non ancora presenti. Ogni mazzo dice soltanto quali carte ci sono e quali no, mai dove si trovano. Le terre base normali si danno per possedute.

## Test
`docs/engine.js` è il motore di ricerca (nessuna dipendenza dal browser). I casi corretti a mano (Nimble Obstructionist, Counterspell, Sol Ring, Lightning Bolt, Mana Leak) sono in `tests/regression.test.js`:

```bash
node tests/regression.test.js
```

Ogni correzione nuova va aggiunta lì, così non si rompe quella precedente.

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
