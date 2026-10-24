/* Gemello: the whole app runs in the browser. Data: data/cards.json (see build_data.py). */
"use strict";

var PAGE = 20;
var SEEDS = ["Sol Ring", "Counterspell", "Lightning Bolt", "Swords to Plowshares", "Rhystic Study", "Cultivate",
  "Path to Exile", "Arcane Signet", "Birds of Paradise", "Demonic Tutor", "Cyclonic Rift", "Brainstorm"];
var ROW = Engine.ROW;
var FRONT = "https://cards.scryfall.io/normal/front/";
var BACK = "https://cards.scryfall.io/normal/back/";
var TOKEN = /\{[^}]+\}|[a-z]+|\d+|[+\-−]\d+/g;

var DB = null; // { cards, tags, byName, lines, seqs, inv, tagDf }

/* ---------------------------------------------------------------- helpers */
function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
function manaHTML(text, cls) {
  return esc(text).replace(/\{([^{}]+)\}/g, function (m, sym) {
    var f = sym.replace(/\//g, "");
    return '<img class="mana ' + (cls || "") + '" src="https://svgs.scryfall.io/card-symbols/' + f +
      '.svg" alt="{' + sym + '}" width="16" height="16" loading="lazy">';
  });
}
function qs() { return new URLSearchParams(location.search); }
function store(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
function recall(key, dflt) { try { return JSON.parse(localStorage.getItem(key)) || dflt; } catch (e) { return dflt; } }
function $(sel, root) { return (root || document).querySelector(sel); }

/* ------------------------------------------------------- data (engine.js does the matching) */
var loading = null;
function load() {
  if (DB) return Promise.resolve(DB);
  if (!loading) {
    loading = fetch("data/cards.json").then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (d) {
      DB = Engine.build(d);
      return DB;
    }).catch(function (e) { loading = null; throw e; });
  }
  return loading;
}
function similar(qi, picked, tagReq) { return Engine.similar(DB, qi, picked, tagReq); }

/* Bold the part of `raw` that matched (see Engine.matchSpan). */
function highlight(raw, toks, name) {
  var span = Engine.matchSpan(raw, toks, name);
  if (!span) return manaHTML(raw);
  return manaHTML(raw.slice(0, span[0])) + "<mark>" + manaHTML(raw.slice(span[0], span[1])) + "</mark>" + manaHTML(raw.slice(span[1]));
}

/* ---------------------------------------------------------------------- UI */
function ageYears(rel) {
  var p = rel.split("-"), d = new Date(+p[0], (+p[1] || 1) - 1, 1);
  return (Date.now() - d.getTime()) / (365.25 * 864e5);
}

function wireSuggest(input, box, pick) {
  var timer, seq = 0, active = -1;
  if (!box.id) box.id = "sg-" + Math.random().toString(36).slice(2, 7);
  box.className = "suggestions"; box.setAttribute("role", "listbox");
  input.setAttribute("role", "combobox"); input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false"); input.setAttribute("aria-controls", box.id);
  function hide() { box.style.display = "none"; input.setAttribute("aria-expanded", "false"); active = -1; }
  function mark() {
    box.querySelectorAll(".suggestion").forEach(function (el, i) {
      el.classList.toggle("active", i === active);
      el.setAttribute("aria-selected", i === active ? "true" : "false");
    });
  }
  input.addEventListener("input", function () {
    clearTimeout(timer);
    var q = input.value.trim().toLowerCase();
    if (q.length < 2) return hide();
    timer = setTimeout(function () {
      var mine = ++seq;
      load().then(function (db) {
        if (mine !== seq) return;
        var starts = [], inside = [];
        for (var i = 0; i < db.cards.length && starts.length < 8; i++) {
          var n = db.cards[i][0], l = n.toLowerCase();
          if (l.indexOf(q) === 0) starts.push(n); else if (inside.length < 8 && l.indexOf(q) > -1) inside.push(n);
        }
        var names = starts.concat(inside).slice(0, 8);
        box.innerHTML = ""; active = -1;
        if (!names.length) return hide();
        names.forEach(function (n) {
          var d = document.createElement("div");
          d.className = "suggestion"; d.setAttribute("role", "option"); d.textContent = n;
          d.onclick = function () { hide(); pick(n); };
          box.appendChild(d);
        });
        box.style.display = "block"; input.setAttribute("aria-expanded", "true");
      }).catch(hide);
    }, 120);
  });
  input.addEventListener("keydown", function (e) {
    if (box.style.display !== "block") return;
    var n = box.querySelectorAll(".suggestion").length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); active = e.key === "ArrowDown" ? (active + 1) % n : (active - 1 + n) % n; mark();
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault(); var name = box.querySelectorAll(".suggestion")[active].textContent; hide(); pick(name);
    } else if (e.key === "Escape") hide();
  });
  document.addEventListener("click", function (e) { if (!box.contains(e.target) && e.target !== input) hide(); });
}

function goSearch(name) { location.href = "search.html?q=" + encodeURIComponent(name); }

function wireForm(form) {
  var input = $("input", form);
  wireSuggest(input, $(".suggestions", form) || form.appendChild(document.createElement("div")), function (n) { input.value = n; goSearch(n); });
  form.addEventListener("submit", function (e) { e.preventDefault(); if (input.value.trim()) goSearch(input.value.trim()); });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target; if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
    e.preventDefault(); input.focus(); input.select();
  });
}

function headerHTML(q) {
  return '<div class="header-inner"><a class="brand" href="index.html" aria-label="Gemello, home">' +
    '<img src="logo.svg" alt="" width="34" height="34"><span>Gemello</span></a>' +
    '<form class="search" autocomplete="off"><input type="text" placeholder="Cerca una carta per nome…" aria-label="Nome della carta" value="' + esc(q || "") + '">' +
    '<button type="submit">Cerca</button><div class="suggestions"></div></form>' +
    '<nav class="nav"><a href="search.html?random=1">Carta a caso</a><a href="guide.html">Come funziona</a></nav></div>';
}

/* ------------------------------------------------------------------- pages */
function pageHome() {
  wireForm($(".hero .search"));
  var recent = recall("recent_searches", []), box = $("#try");
  var names = recent.length ? recent.slice(0, 8) : SEEDS.slice(0, 8);
  $("#try-label").textContent = recent.length ? "Cercate di recente" : "Prova con";
  names.forEach(function (n) {
    var a = document.createElement("a");
    a.className = "chip-link"; a.href = "search.html?q=" + encodeURIComponent(n); a.textContent = n; box.appendChild(a);
  });
}

function pageSearch() {
  var head = $("#site-header"), main = $("#main");
  head.innerHTML = headerHTML((qs().get("q") || "").trim());
  wireForm($(".search", head));

  // Draw the page for the current URL. `y` keeps the scroll position when only a filter changed.
  function show(y) {
    var params = qs(), q = (params.get("q") || "").trim();
    if (!DB) main.innerHTML = '<p class="status" role="status">Carico le carte…</p>';
    load().then(function (db) {
      if (params.get("random")) {
        var pool = [];
        db.cards.forEach(function (c, i) { if (c[ROW.legal] && c[ROW.tags].length && db.seqs[i].length) pool.push(i); });
        var name = db.cards[pool[Math.floor(Math.random() * pool.length)]][0];
        history.replaceState(null, "", "search.html?q=" + encodeURIComponent(name));
        return show();
      }
      var qi = db.byName.get(q.toLowerCase());
      if (qi === undefined) notFound(db, q, main);
      else renderSearch(db, qi, params, main, go);
      if (typeof y === "number") window.scrollTo(0, y);
    }, function () {
      main.innerHTML = '<div class="notfound"><h1>Non riesco a caricare le carte</h1>' +
        "<p>Controlla la connessione e riprova.</p>" +
        '<button class="load-more" type="button">Riprova</button></div>';
      $(".load-more", main).onclick = function () { show(); };
    });
  }
  // a click on a line or tag only changes the URL's filters: no page reload, the back button still works
  function go(params) {
    var y = window.scrollY;
    history.pushState(null, "", "search.html?" + params.toString());
    show(y);
  }
  window.addEventListener("popstate", function () { show(); });
  show();
}

function notFound(db, q, main) {
  var hits = [];
  if (q) for (var i = 0; i < db.cards.length && hits.length < 12; i++) if (db.cards[i][0].toLowerCase().indexOf(q.toLowerCase()) > -1) hits.push(db.cards[i][0]);
  main.innerHTML = '<div class="notfound"><h1>' + (q ? "Nessuna carta chiamata " + esc(q) : "Scrivi il nome di una carta") + '</h1>' +
    (hits.length ? "<p>Intendevi: " + hits.map(function (n) { return '<a href="search.html?q=' + encodeURIComponent(n) + '">' + esc(n) + "</a>"; }).join(", ") + "</p>" : "") + "</div>";
  document.title = "Non trovata - Gemello";
}

function renderSearch(db, qi, params, main, go) {
  var c = db.cards[qi], name = c[ROW.name];
  document.title = "Gemelli di " + name + " - Gemello";
  var picked = (params.get("lines") || "").split(",").filter(function (x) { return /^\d+$/.test(x); }).map(Number);
  var tagReq = (params.get("tags") || "").split(",").filter(function (x) { return /^\d+$/.test(x); }).map(Number);
  var found = similar(qi, picked, tagReq), res = found.list;
  var anchor = { usd: c[ROW.usd], age: ageYears(c[ROW.rel]) };

  var recent = recall("recent_searches", []).filter(function (n) { return n !== name; });
  recent.unshift(name); store("recent_searches", recent.slice(0, 8));

  var tags = c[ROW.tags].slice().sort(function (a, b) { return db.tagDf.get(a) - db.tagDf.get(b); }).slice(0, 8);
  var figures = [];
  if (anchor.usd != null) figures.push('<span title="la stampa cartacea più economica, da Scryfall">$' + anchor.usd.toFixed(2) + "</span>");
  figures.push('<span title="da quanti anni esiste (prima stampa)">' + anchor.age.toFixed(1) + " anni</span>");

  main.innerHTML =
    '<section class="searched"><div class="frame"><img alt="' + esc(name) + '" width="488" height="680"></div>' +
    '<div class="info"><h1>' + esc(name) + ' <span>' + manaHTML(c[ROW.cost], "lg") + '</span></h1>' +
    '<p class="type-line">' + esc(cardType(c)) + '</p><p class="figures">' + figures.join("") + "</p>" +
    '<div class="oracle"></div><div class="chips"></div><p class="hint">La riga in ambra è l\'effetto che cerco. Clicca una riga per sceglierla tu.</p></div></section>' +
    '<h2 class="results-title">' + res.length + " gemelli di " + esc(name) + '</h2>' +
    '<p class="results-sub"></p>' +
    '<div class="grid"></div><button class="load-more" type="button">Mostra altre 20</button>';

  var img = $(".searched img", main); img.src = FRONT + c[ROW.img];
  var oracle = $(".oracle", main);
  db.lines[qi].forEach(function (raw, i) {
    var d = document.createElement("div");
    d.className = "oracle-line"; d.setAttribute("role", "button"); d.tabIndex = 0;
    d.setAttribute("aria-pressed", picked.indexOf(i) > -1 ? "true" : "false");
    if (found.auto && found.phrases.some(function (p) { return p.line === i; })) d.className += " auto";
    d.innerHTML = manaHTML(raw);
    function toggle() {
      var p = qs(), list = p.get("lines") ? p.get("lines").split(",") : [], k = list.indexOf(String(i));
      if (k < 0) list.push(i); else list.splice(k, 1);
      if (list.length) p.set("lines", list.join(",")); else p.delete("lines");
      go(p);
    }
    d.onclick = toggle;
    d.onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } };
    oracle.appendChild(d);
  });
  var chips = $(".chips", main);
  tags.forEach(function (t) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "tag-chip"; b.textContent = db.tags[t];
    b.title = "Mostra solo i gemelli con questo tag";
    b.setAttribute("aria-pressed", tagReq.indexOf(t) > -1 ? "true" : "false");
    b.onclick = function () {
      var p = qs(), list = p.get("tags") ? p.get("tags").split(",") : [], k = list.indexOf(String(t));
      if (k < 0) list.push(t); else list.splice(k, 1);
      if (list.length) p.set("tags", list.join(",")); else p.delete("tags");
      go(p);
    };
    chips.appendChild(b);
  });
  var used = found.phrases.map(function (p) {
    return "«" + p.core.map(function (t) { return t[0] === "{" ? t.toUpperCase() : t; }).join(" ") + "»";
  }).join(" + ");
  $(".results-sub", main).innerHTML = (res.length ? "Cerco l'effetto " : "Nessun gemello per l'effetto ") + manaHTML(used) +
    (found.fallback ? " (nessuna carta ha tutte le righe di questa: ho scelto quella più specifica che ha gemelli)" : "") +
    (found.trimmed ? ", accorciato perché nessuna carta lo contiene intero" : "") +
    (res.length ? ". Prima lo stesso effetto, poi le varianti. In ogni gruppo vince il costo più vicino al tuo." :
      ". Prova a togliere un filtro o a scegliere un'altra riga.");

  var grid = $(".grid", main), btn = $(".load-more", main), shown = 0, lastTier = -1;
  var LABEL = ["Solo questo effetto <small>costo più vicino per primo</small>",
    "Questo effetto più qualcosa in più <small>costo più vicino per primo</small>",
    "Stesso effetto con un numero diverso <small>numero più vicino per primo</small>"];
  function more() {
    res.slice(shown, shown + PAGE).forEach(function (r) {
      if (r.tier !== lastTier) {
        var dv = document.createElement("div"); dv.className = "divider"; dv.innerHTML = LABEL[r.tier]; grid.appendChild(dv); lastTier = r.tier;
      }
      grid.appendChild(resultCard(db, r, name, anchor));
    });
    shown = Math.min(res.length, shown + PAGE);
    if (shown >= res.length) btn.remove();
  }
  btn.onclick = more; more();
}

function cardType(c) { return c[ROW.type] || ""; }

function resultCard(db, r, qname, anchor) {
  var c = db.cards[r.idx], name = c[ROW.name];
  var div = document.createElement("div");
  div.className = "result t" + r.tier;
  var back = c[ROW.back] ? BACK + c[ROW.back] : "";
  var href = "search.html?q=" + encodeURIComponent(name);
  var dist = r.dist === 0 ? ["stesso costo", "same"] : (r.dist <= 1 ? ["costo quasi uguale", ""] : ["costo diverso", ""]);
  var meta = [];
  if (c[ROW.usd] != null) {
    var cheaper = anchor.usd != null && c[ROW.usd] < anchor.usd * 0.85, dearer = anchor.usd != null && c[ROW.usd] > anchor.usd * 1.15;
    meta.push('<span title="' + (cheaper ? "più economica di " : dearer ? "più cara di " : "prezzo simile a ") + esc(qname) + '">$' + c[ROW.usd].toFixed(2) + (cheaper ? " ↓" : dearer ? " ↑" : "") + "</span>");
  }
  meta.push("<span>" + ageYears(c[ROW.rel]).toFixed(1) + " anni</span>");
  meta.push('<a href="https://scryfall.com/search?q=' + encodeURIComponent('!"' + name + '"') + '" target="_blank" rel="noopener">Scryfall ↗</a>');
  if (r.cond) meta.push('<span class="cond" title="Dopo il tuo effetto la carta aggiunge una condizione che può indebolirlo">⚠ ' + esc(r.cond) + "</span>");
  var issue = "https://github.com/GianlucaCobucci/gemello/issues/new?title=" +
    encodeURIComponent("Risultato sbagliato: " + qname + " → " + name) + "&body=" +
    encodeURIComponent("Carta cercata: " + qname + "\nRisultato: " + name + "\nGruppo: " + r.tier + "\n\nPerché non è un gemello:\n");
  meta.push('<a href="' + issue + '" target="_blank" rel="noopener" title="Apre una segnalazione su GitHub">Segnala</a>');
  div.innerHTML =
    '<div class="frame"><a href="' + href + '" title="Cerca i gemelli di ' + esc(name) + '"><img class="card" alt="' + esc(name) + '" width="488" height="680" loading="lazy"></a>' +
    (back ? '<button type="button" class="flip">⇄ gira</button>' : "") + "</div>" +
    '<div class="result-name"><a href="' + href + '">' + esc(name) + '</a><span class="pct" title="' + (r.tier === 2 ? "stesso effetto, ma con un numero diverso dal tuo" : r.tier ? "la tua frase è il " + r.pct + "% del testo di questa carta" : "nessun testo aggiuntivo") + '">' + r.pct + "%</span></div>" +
    '<div class="cost-row">' + manaHTML(c[ROW.cost]) + '<span class="cost-diff ' + dist[1] + '">' + dist[0] + "</span>" +
    (r.tier ? '<span class="cost-diff">+' + r.extra + (r.extra > 1 ? " parole" : " parola") + "</span>" : "") + "</div>" +
    '<div class="meta">' + meta.join("") + "</div>" +
    '<div class="match-line">' + highlight(r.line, r.hl, name) + "</div>" +
    (r.shared.length ? '<div class="shared">' + r.shared.map(function (t) { return esc(db.tags[t]); }).join(", ") + "</div>" : "");
  var img = $("img.card", div); img.src = FRONT + c[ROW.img];
  if (back) {
    var showing = false, flip = $(".flip", div);
    flip.onclick = function () { showing = !showing; img.src = (showing ? BACK : FRONT) + (showing ? c[ROW.back] : c[ROW.img]); };
  }
  return div;
}

/* ------------------------------------------------------------------- boot */
document.addEventListener("DOMContentLoaded", function () {
  var page = document.body.dataset.page;
  if (page === "home") pageHome();
  else if (page === "search") pageSearch();
  else if (page === "guide") {
    var head = $("#site-header"); head.innerHTML = headerHTML("");
    wireForm($(".search", head));
  }
});
