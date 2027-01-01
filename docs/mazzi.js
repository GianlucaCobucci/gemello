/* I miei mazzi. L'archivio sono i file di testo in mazzi/: qui li si legge soltanto. */
"use strict";
(function () {
  var REPO = "https://github.com/GianlucaCobucci/gemello";
  var GROUPS = [["Land", "Terre"], ["Creature", "Creature"], ["Planeswalker", "Planeswalker"], ["Battle", "Battaglie"],
    ["Instant", "Istantanei"], ["Sorcery", "Stregonerie"], ["Artifact", "Artefatti"], ["Enchantment", "Incantesimi"]];
  var ORDER = ["Comandante", "Creature", "Planeswalker", "Battaglie", "Istantanei", "Stregonerie", "Artefatti", "Incantesimi", "Terre", "Altre carte"];
  var CACHE = "mazzi_carte_1", DAY = 864e5;

  /* "Chiave: valore" in alto, poi una carta per riga. La prima carta è il comandante. */
  function parse(id, text) {
    var deck = { id: id, cards: [] };
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim(), m;
      if ((m = /^(\d+)\s+(.+)$/.exec(line))) deck.cards.push({ qty: +m[1], name: m[2] });
      else if (!deck.cards.length && (m = /^([^:]+):\s*(.+)$/.exec(line))) deck[m[1].toLowerCase()] = m[2];
    });
    deck.total = deck.cards.reduce(function (s, c) { return s + c.qty; }, 0);
    deck.nome = deck.nome || deck.cards[0].name;
    return deck;
  }
  function listText(deck) { return deck.cards.map(function (c) { return c.qty + " " + c.name; }).join("\n"); }
  function key(name) { return name.split(" // ")[0].toLowerCase(); }

  function get(path) {
    return fetch(path, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(path + " HTTP " + r.status);
      return r;
    });
  }
  function loadDecks() {
    return get("mazzi/indice.json").then(function (r) { return r.json(); }).then(function (ids) {
      return Promise.all(ids.map(function (id) {
        return get("mazzi/" + id + ".txt").then(function (r) { return r.text(); }).then(function (t) { return parse(id, t); });
      }));
    });
  }

  /* Carte possedute, da collezione.txt: { chiave: { n, name } }. Se il file è vuoto o manca, null. */
  function loadOwned() {
    return get("collezione.txt").then(function (r) { return r.text(); }).then(function (t) {
      var own = {}, any = false;
      t.split(/\r?\n/).forEach(function (raw) {
        var m = /^(\d+)\s+(.+?)\s*$/.exec(raw);
        if (!m) return;
        any = true; var k = key(m[2]);
        own[k] = { n: (own[k] ? own[k].n : 0) + +m[1], name: m[2] };
      });
      return any ? own : null;
    }).catch(function () { return null; });
  }
  /* Per ogni carta del mazzo: "si", "altro" (le copie non bastano anche per altri mazzi) o "no". Le terre base normali non si contano. */
  var BASIC = /^(plains|island|swamp|mountain|forest|wastes)$/;
  function check(deck, decks, own) {
    var sum = { have: 0, missing: [] };
    deck.cards.forEach(function (c) {
      var k = key(c.name), n = own[k] ? own[k].n : 0, others = [], need = c.qty;
      if (BASIC.test(k)) { c.own = "base"; sum.have += c.qty; return; }
      decks.forEach(function (d) {
        if (d !== deck) d.cards.forEach(function (x) { if (key(x.name) === k) { need += x.qty; others.push(d.nome.split(",")[0]); } });
      });
      c.own = n < c.qty ? "no" : n < need ? "altro" : "si"; c.others = others; c.have = n;
      sum.have += Math.min(n, c.qty);
      if (n < c.qty) sum.missing.push((c.qty - n) + " " + c.name);
    });
    return sum;
  }
  function ownHTML(c) {
    if (!c.own || c.own === "base") return "";
    if (c.own === "no") return '<span class="mz-own no">' + (c.have ? "Ne hai " + c.have + " su " + c.qty : "Ti manca") + "</span>";
    return c.own === "si" ? '<span class="mz-own si">Ce l\'hai</span>' : '<span class="mz-own altro">Condivisa con ' + esc(c.others.join(", ")) + "</span>";
  }

  /* Dati delle carte da Scryfall, tenuti un giorno nel browser. Se Scryfall non risponde, resta la lista dei nomi. */
  function loadCards(names) {
    var saved = recall(CACHE, null);
    var cards = saved && Date.now() - saved.t < DAY ? saved.cards : {};
    var todo = names.filter(function (n) { return !cards[key(n)]; }), jobs = [];
    for (var i = 0; i < todo.length; i += 75) jobs.push(todo.slice(i, i + 75));
    return jobs.reduce(function (p, part) {
      return p.then(function () {
        return fetch("https://api.scryfall.com/cards/collection", {
          method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({ identifiers: part.map(function (n) { return { name: n.split(" // ")[0] }; }) })
        });
      }).then(function (r) { if (!r.ok) throw new Error("Scryfall HTTP " + r.status); return r.json(); }).then(function (d) {
        d.data.forEach(function (c) {
          var face = c.card_faces && !c.image_uris ? c.card_faces[0] : c, img = c.image_uris || (face.image_uris || {});
          cards[key(c.name)] = { cost: c.mana_cost || face.mana_cost || "", type: c.type_line.split(" // ")[0], mv: c.cmc,
            ci: c.color_identity, img: img.small || "", art: img.art_crop || "", url: c.scryfall_uri.split("?")[0] };
        });
      });
    }, Promise.resolve()).then(function () {
      if (todo.length) store(CACHE, { t: Date.now(), cards: cards });
      return { cards: cards, ok: true };
    }, function () { return { cards: cards, ok: false }; });
  }

  function colors(info) {
    if (!info) return "";
    return "<span>" + manaHTML((info.ci.length ? info.ci : ["C"]).map(function (c) { return "{" + c + "}"; }).join("")) + "</span>";
  }
  function byName(a, b) { return a.name.localeCompare(b.name); }

  function grouped(deck, cards) {
    var out = {};
    deck.cards.forEach(function (c, i) {
      var info = cards[key(c.name)], g = "Altre carte";
      if (i === 0) g = "Comandante";
      else if (info) GROUPS.some(function (p) { if (info.type.indexOf(p[0]) > -1) { g = p[1]; return true; } return false; });
      (out[g] = out[g] || []).push({ qty: c.qty, name: c.name, info: info, own: c.own, others: c.others, have: c.have });
    });
    return ORDER.filter(function (g) { return out[g]; }).map(function (g) {
      return { title: g, cards: out[g].sort(byName), n: out[g].reduce(function (s, c) { return s + c.qty; }, 0) };
    });
  }

  /* ---------------------------------------------------------------- elenco */
  function pageIndex(main, decks, own) {
    main.innerHTML = '<section class="mz-head"><h1>I miei mazzi</h1><div class="mz-find"><label for="mz-q">' + (own ? "Cerca una carta nei mazzi e nella collezione" : "In quali mazzi ho questa carta?") + '</label>' +
      '<input id="mz-q" type="search" autocomplete="off" placeholder="Per esempio Sol Ring"></div><div id="mz-hits" aria-live="polite"></div></section><div class="mz-grid"></div>';
    var grid = $(".mz-grid", main);
    decks.forEach(function (d) {
      var a = document.createElement("a");
      a.className = "mz-tile"; a.href = "mazzi.html?m=" + encodeURIComponent(d.id);
      a.innerHTML = '<img class="mz-art" alt="" width="626" height="457"><div class="mz-tile-text"><h2>' + esc(d.nome) + '</h2><p class="mz-meta">' +
        (d.bracket ? "<b>Bracket " + esc(d.bracket) + "</b>" : "") + "<span>" + d.total + " carte</span><span>" + (d.aggiornato ? "Aggiornato: " + esc(d.aggiornato) : "") + "</span>" + (own ? '<span>Hai <b>' + check(d, decks, own).have + "</b> carte su " + d.total + "</span>" : "") + "</p></div>";
      d.tile = a; grid.appendChild(a);
    });
    loadCards(decks.map(function (d) { return d.cards[0].name; })).then(function (r) {
      decks.forEach(function (d) {
        var info = r.cards[key(d.cards[0].name)];
        if (!info) return;
        if (info.art) $("img", d.tile).src = info.art;
        $(".mz-meta", d.tile).insertAdjacentHTML("afterbegin", colors(info));
      });
    });
    $("#mz-q").addEventListener("input", function () {
      var q = this.value.trim().toLowerCase(), found = {}, box = $("#mz-hits");
      if (q.length < 2) { box.innerHTML = ""; return; }
      decks.forEach(function (d) {
        d.cards.forEach(function (c) { if (c.name.toLowerCase().indexOf(q) > -1) (found[c.name] = found[c.name] || []).push(d); });
      });
      if (own) Object.keys(own).forEach(function (k) {
        if (k.indexOf(q) > -1 && !Object.keys(found).some(function (n) { return key(n) === k; })) found[own[k].name] = [];
      });
      var names = Object.keys(found).sort();
      box.innerHTML = names.length ? '<ul class="mz-hits">' + names.slice(0, 15).map(function (n) {
        var have = own ? (own[key(n)] ? own[key(n)].n : 0) : 0;
        return "<li><b>" + esc(n) + "</b>" + (own ? '<span class="mz-own ' + (have ? "si" : "no") + '">' + (have ? "Ne hai " + have : "Non ce l'hai") + "</span> " : "") + found[n].map(function (d) { return '<a href="mazzi.html?m=' + encodeURIComponent(d.id) + '">' + esc(d.nome) + "</a>"; }).join(" · ") + "</li>";
      }).join("") + "</ul>" : '<p class="hint" style="margin-top:12px">' + (own ? "Non è né nei mazzi né nella collezione." : "Nessun mazzo contiene questa carta.") + "</p>";
    });
  }

  /* ---------------------------------------------------------- un solo mazzo */
  function pageOne(main, deck, decks, own) {
    var sum = own && check(deck, decks, own);
    document.title = deck.nome + " - I miei mazzi";
    var file = "main/docs/mazzi/" + deck.id + ".txt";
    main.innerHTML = '<a class="mz-back" href="mazzi.html">← Tutti i mazzi</a><section class="mz-deck"><img data-zoom data-zoom-w="480" alt="' + esc(deck.cards[0].name) + '" width="146" height="204">' +
      '<div class="mz-info"><h1>' + esc(deck.nome) + '</h1><p class="mz-meta">' + (deck.bracket ? "<b>Bracket " + esc(deck.bracket) + "</b>" : "") +
      (deck.aggiornato ? "<span>Aggiornato: " + esc(deck.aggiornato) + "</span>" : "") + "</p>" + (deck.piano ? "<p>" + esc(deck.piano) + "</p>" : "") +
      (deck.nota ? '<p class="mz-note">' + esc(deck.nota) + "</p>" : "") + '<p class="mz-meta" id="mz-stats"><span>' + deck.total + " carte</span></p>" + (sum ? '<p class="mz-have">Hai <b>' + sum.have + "</b> carte su " + deck.total + (sum.missing.length ? '. <button class="link-button" type="button" id="mz-miss">Copia quelle che mancano</button>' : ".") + "</p>" : "") +
      '<div class="mz-actions"><button class="mz-btn" type="button" id="mz-copy">Copia la lista</button><button class="link-button" type="button" id="mz-twins">Trova i gemelli</button>' +
      '<a href="' + REPO + "/commits/" + file + '" target="_blank" rel="noopener">Versioni precedenti</a><a href="' + REPO + "/edit/" + file + '" target="_blank" rel="noopener">Modifica a mano</a></div></div></section>' +
      '<div class="mz-view"><h2>Lista</h2><button class="link-button" type="button" id="mz-toggle"></button></div><div id="mz-list"><p class="status" role="status">Carico le carte…</p></div>';

    function copies(id, text) {
      var b = $(id), label = b && b.textContent;
      if (!b) return;
      function say(t) { b.textContent = t; setTimeout(function () { b.textContent = label; }, 2000); }
      b.onclick = function () {
        (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { say("Copiata"); }, function () { window.prompt("Copia la lista da qui:", text); });
      };
    }
    copies("#mz-copy", listText(deck));
    if (sum) copies("#mz-miss", sum.missing.join("\n"));
    $("#mz-twins").onclick = function () { store("deck_text", listText(deck)); location.href = "deck.html"; };

    loadCards(deck.cards.map(function (c) { return c.name; })).then(function (r) {
      var boss = r.cards[key(deck.cards[0].name)], img = $(".mz-deck>img", main);
      if (boss && boss.img) img.src = boss.img.replace("/small/", "/normal/"); else img.remove();
      if (boss) $(".mz-info .mz-meta", main).insertAdjacentHTML("afterbegin", colors(boss));
      var groups = grouped(deck, r.cards), lands = 0, mv = 0, spells = 0;
      groups.forEach(function (g) {
        if (g.title === "Terre") lands = g.n; else g.cards.forEach(function (c) { if (c.info) { mv += c.info.mv * c.qty; spells += c.qty; } });
      });
      if (r.ok) $("#mz-stats").innerHTML = "<span>" + deck.total + " carte</span><span>" + lands + " terre</span><span>costo medio " + (mv / spells).toFixed(1).replace(".", ",") + "</span>";

      var images = r.ok && recall("mazzi_vista", "immagini") === "immagini", box = $("#mz-list"), toggle = $("#mz-toggle");
      function draw() {
        toggle.textContent = images ? "Mostra solo i nomi" : "Mostra le immagini";
        box.className = images ? "" : "mz-lists";
        box.innerHTML = (r.ok ? "" : '<p class="deck-note">Scryfall non risponde: vedi solo i nomi.</p>') + groups.filter(function (g) { return !images || g.title !== "Comandante"; }).map(function (g) {
          return '<section class="mz-group"><h3>' + g.title + " <span>" + g.n + "</span></h3>" + (images ?
            '<div class="mz-cards">' + g.cards.map(cardHTML).join("") + "</div>" : '<ul class="mz-rows">' + g.cards.map(rowHTML).join("") + "</ul>") + "</section>";
        }).join("");
      }
      toggle.onclick = function () { images = !images; store("mazzi_vista", images ? "immagini" : "nomi"); draw(); };
      draw();
    });
  }
  function link(c) {
    var url = c.info ? c.info.url : "https://scryfall.com/search?q=" + encodeURIComponent('!"' + c.name + '"');
    return '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(c.name) + "</a>";
  }
  function cardHTML(c) {
    return '<div class="mz-card">' + (c.info && c.info.img ? '<img data-zoom src="' + esc(c.info.img) + '" alt="' + esc(c.name) + '" width="146" height="204" loading="lazy">' : "") +
      (c.qty > 1 ? '<span class="qty">' + c.qty + "×</span>" : "") + link(c) + ownHTML(c) + "</div>";
  }
  function rowHTML(c) { return '<li><span class="n">' + c.qty + "</span>" + "<span>" + link(c) + (c.own === "si" ? "" : " " + ownHTML(c)) + '</span><span class="c">' + (c.info ? manaHTML(c.info.cost) : "") + "</span></li>"; }

  document.addEventListener("DOMContentLoaded", function () {
    var head = $("#site-header"), main = $("#main"), id = qs().get("m");
    head.innerHTML = headerHTML("").replace('<nav class="nav">', '<nav class="nav"><a href="mazzi.html">I miei mazzi</a>');
    wireForm($(".search", head));
    Promise.all([loadDecks(), loadOwned()]).then(function (r) {
      var decks = r[0], own = r[1];
      var one = id && decks.filter(function (d) { return d.id === id; })[0];
      if (one) return pageOne(main, one, decks, own);
      pageIndex(main, decks, own);
      if (id) $(".mz-head", main).insertAdjacentHTML("afterbegin", '<p class="hint">Questo mazzo non c\'è. Ecco quelli salvati.</p>');
    }).catch(function () {
      main.innerHTML = '<div class="notfound"><h1>Non riesco a caricare i mazzi</h1><p>Controlla la connessione e ricarica la pagina.</p></div>';
    });
  });
})();
