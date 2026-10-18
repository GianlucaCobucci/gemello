/* Gemello: the whole app runs in the browser. Data: data/cards.json (see build_data.py). */
"use strict";

var PAGE = 20;
var SEEDS = ["Sol Ring", "Counterspell", "Lightning Bolt", "Swords to Plowshares", "Rhystic Study", "Cultivate",
  "Path to Exile", "Arcane Signet", "Birds of Paradise", "Demonic Tutor", "Cyclonic Rift", "Brainstorm"];
var ROW = { name: 0, cost: 1, cmc: 2, img: 3, back: 4, text: 5, usd: 6, rel: 7, legal: 8, tags: 9, type: 10 };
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

/* ----------------------------------------------------------------- search data */
var TOKEN_P = /\{[^}]+\}|[a-z]+|\d+|[+\-−]\d+|[,:;.•—]/g;
var TRIGGER = /^(when|whenever|at|if|as)$/;

/* Per line: words, clause starts (a word that follows , : ; . bullet or dash, or opens the line) and
   coreStart, the first word of the effect itself after an activation cost ("{2}, {T}:") or a trigger ("When X,"). */
function normLines(row) {
  var name = row[ROW.name];
  var names = [name].concat(name.indexOf(" // ") > -1 ? name.split(" // ") : []);
  var raws = [], seqs = [], bounds = [], cores = [];
  row[ROW.text].split("\n").forEach(function (raw) {
    var line = raw.replace(/\([^)]*\)/g, "").trim();
    if (!line) return;
    names.forEach(function (n) {
      line = line.split(n).join("~").split(n.split(",")[0]).join("~");
    });
    var seq = [], bnd = [], after = true, lastColon = -1, firstComma = -1;
    (line.toLowerCase().match(TOKEN_P) || []).forEach(function (t) {
      if (/^[,:;.•—]$/.test(t)) {
        if (t === ":") lastColon = seq.length;
        if (t === "," && firstComma < 0 && seq.length) firstComma = seq.length;
        after = true;
        return;
      }
      seq.push(t); bnd.push(after ? 1 : 0); after = false;
    });
    var core = 0;
    if (lastColon > 0 && lastColon < seq.length) core = lastColon;
    else if (seq.length && TRIGGER.test(seq[0]) && firstComma > 0 && firstComma < seq.length) core = firstComma;
    if (seq.length - core < 2) core = 0;
    raws.push(raw); seqs.push(seq); bounds.push(bnd); cores.push(core);
  });
  return { raws: raws, seqs: seqs, bounds: bounds, cores: cores };
}

var KEYWORD = new RegExp("^(flash|flying|first strike|double strike|deathtouch|haste|hexproof|indestructible|lifelink|menace|reach|trample|" +
  "vigilance|defender|prowess|ward|cycling|[a-z]+cycling|kicker|multikicker|equip|flashback|enchant [a-z ]+|crew|embalm|eternalize|unearth|" +
  "escape|madness|morph|megamorph|suspend|bestow|dash|echo|fabricate|miracle|ninjutsu|overload|prototype|rebound|replicate|retrace|scavenge|" +
  "spectacle|surge|storm|cascade|convoke|delve|affinity|changeling|devoid|evolve|exalted|extort|improvise|infect|intimidate|fear|shroud|skulk|" +
  "soulbond|undying|persist|wither|split second|partner|companion|reconfigure|channel|living weapon|toxic|training|riot|myriad|unleash|decayed)\\b");
function keywordOnly(raw) {
  var t = raw.replace(/\([^)]*\)/g, "").trim().toLowerCase();
  if (!t) return true;
  return t.split(/[,;]/).every(function (p) {
    p = p.trim();
    return KEYWORD.test(p) && (p.match(TOKEN_P) || []).length <= 6;
  });
}

function tokenSet(seq) {
  var seen = {}, out = [];
  seq.forEach(function (t) { seen[t] = (seen[t] || 0) + 1; out.push(t + "#" + seen[t]); });
  return out;
}

function load() {
  if (DB) return Promise.resolve(DB);
  return fetch("data/cards.json").then(function (r) { return r.json(); }).then(function (d) {
    var db = { cards: d.cards, tags: d.tags, byName: new Map(), lines: [], seqs: [], bounds: [], cores: [], inv: new Map(), tagDf: new Map() };
    d.cards.forEach(function (row, i) {
      var n = normLines(row);
      db.lines.push(n.raws);
      db.seqs.push(n.seqs);
      db.bounds.push(n.bounds);
      db.cores.push(n.cores);
      var key = row[ROW.name].toLowerCase();
      if (!db.byName.has(key)) db.byName.set(key, i);
      if (key.indexOf(" // ") > -1) key.split(" // ").forEach(function (p) { if (!db.byName.has(p)) db.byName.set(p, i); });
      var seen = new Set();
      n.seqs.forEach(function (s) { tokenSet(s).forEach(function (t) { seen.add(t); }); });
      seen.forEach(function (t) {
        var a = db.inv.get(t);
        if (a) a.push(i); else db.inv.set(t, [i]);
      });
      row[ROW.tags].forEach(function (t) { db.tagDf.set(t, (db.tagDf.get(t) || 0) + 1); });
    });
    DB = db;
    return db;
  });
}

/* ------------------------------------------------------------------ matching */
function costProfile(cost) {
  var generic = 0, col = {};
  (cost.match(/\{[^}]+\}/g) || []).forEach(function (m) {
    var sym = m.slice(1, -1);
    if (/^\d+$/.test(sym)) generic += parseInt(sym, 10);
    else if (sym !== "X") {
      var c = sym.split("/")[0].replace(/[^WUBRGC]/g, "");
      if (c) col[c[0]] = (col[c[0]] || 0) + 1;
    }
  });
  return { generic: generic, col: col };
}
function costDistance(a, b) {
  var pa = costProfile(a), pb = costProfile(b);
  function mv(p) { return p.generic + Object.keys(p.col).reduce(function (s, k) { return s + p.col[k]; }, 0); }
  var keys = {};
  Object.keys(pa.col).concat(Object.keys(pb.col)).forEach(function (k) { keys[k] = 1; });
  var pips = Object.keys(keys).reduce(function (s, k) { return s + Math.abs((pa.col[k] || 0) - (pb.col[k] || 0)); }, 0);
  return Math.abs(mv(pa) - mv(pb)) + 0.5 * pips;
}

/* Does `phrase` start at word `at` of `seq`? A mana symbol right after it means a bigger amount
   ({C}{C} is not {C}{C}{C}). */
function matchAt(seq, at, phrase) {
  var n = phrase.length;
  if (seq.length < at + n) return false;
  for (var i = 0; i < n; i++) if (seq[at + i] !== phrase[i]) return false;
  return !(phrase[n - 1][0] === "{" && seq.length > at + n && seq[at + n][0] === "{");
}

var TAIL = /( you don t control| you do not control| an opponent controls| that player controls| this turn| until end of turn)$/;
var MIN_WORDS = 3;

/* The effect to look for: lines of real substance only, cost/trigger prefix cut off, trailing qualifiers cut off. */
function effectPhrases(qi, picked) {
  var seqs = DB.seqs[qi], raws = DB.lines[qi], cores = DB.cores[qi];
  var idx = picked.filter(function (i) { return i < seqs.length; });
  var auto = !idx.length;
  if (auto) {
    idx = seqs.map(function (_, i) { return i; }).filter(function (i) { return !keywordOnly(raws[i]); });
    if (!idx.length) idx = seqs.map(function (_, i) { return i; });
  }
  var phrases = idx.map(function (i) {
    var core = seqs[i].slice(cores[i]);
    var m = TAIL.exec(" " + core.join(" "));
    if (m) {
      var cut = m[0].trim().split(" ").length;
      if (core.length - cut >= MIN_WORDS) core = core.slice(0, core.length - cut);
    }
    return { line: i, full: seqs[i], core: core };
  });
  return { auto: auto, phrases: phrases };
}

var cache = {};
function similar(qi, picked, tagReq) {
  var key = [qi, picked.join(","), tagReq.join(",")].join("|");
  if (cache[key]) return cache[key];
  var eff = effectPhrases(qi, picked);
  var trimmed = false, list = [];
  for (;;) {
    list = run(qi, eff.phrases, tagReq);
    if (list.length) break;
    var shrunk = false;
    eff.phrases.forEach(function (p) {
      if (p.core.length > MIN_WORDS) { p.core = p.core.slice(0, -1); shrunk = true; }
    });
    if (!shrunk) break;
    trimmed = true;
  }
  return (cache[key] = { list: list, auto: eff.auto, trimmed: trimmed, phrases: eff.phrases });
}

function run(qi, phrases, tagReq) {
  var q = DB.cards[qi], res = [];
  if (!phrases.length) return res;
  var pool = null;
  phrases.forEach(function (p) {
    var toks = tokenSet(p.core).sort(function (a, b) {
      return (DB.inv.get(a) || []).length - (DB.inv.get(b) || []).length;
    });
    var ids = new Set(DB.inv.get(toks[0]) || []);
    for (var k = 1; k < toks.length && ids.size; k++) {
      var next = new Set(DB.inv.get(toks[k]) || []);
      ids.forEach(function (x) { if (!next.has(x)) ids.delete(x); });
    }
    if (pool === null) pool = ids;
    else pool.forEach(function (x) { if (!ids.has(x)) pool.delete(x); });
  });
  var qtags = q[ROW.tags];
  pool.forEach(function (ci) {
    if (ci === qi) return;
    var c = DB.cards[ci];
    if (!c[ROW.legal]) return;
    if (tagReq.length && !tagReq.every(function (t) { return c[ROW.tags].indexOf(t) > -1; })) return;
    var cs = DB.seqs[ci], bs = DB.bounds[ci], hit = [], words = 0;
    var shifted = 0;
    for (var p = 0; p < phrases.length; p++) {
      var ph = phrases[p], found = -1, used = 0;
      for (var k = 0; k < cs.length && found < 0; k++) {
        if (matchAt(cs[k], 0, ph.full)) { found = k; used = ph.full.length; }
      }
      for (var k2 = 0; k2 < cs.length && found < 0; k2++) {
        for (var s = 0; s + ph.core.length <= cs[k2].length; s++) {
          if (bs[k2][s] && matchAt(cs[k2], s, ph.core)) {
            found = k2; used = ph.core.length;
            // the searched card has no cost/trigger prefix but this one wraps the effect in one
            if (s > 0 && ph.core.length === ph.full.length) shifted = 1;
            break;
          }
        }
      }
      if (found < 0) return;
      hit.push(found); words += used;
    }
    var total = cs.reduce(function (n, l) { return n + l.length; }, 0);
    var extra = Math.max(0, total - words);
    var shared = qtags.filter(function (t) { return c[ROW.tags].indexOf(t) > -1; })
      .sort(function (a, b) { return DB.tagDf.get(a) - DB.tagDf.get(b); }).slice(0, 3);
    res.push({
      idx: ci, pct: total ? Math.round(100 * words / total) : 100, tier: extra === 0 ? 0 : 1,
      dist: costDistance(q[ROW.cost], c[ROW.cost]), extra: extra, shifted: shifted, shared: shared, line: DB.lines[ci][hit[0]]
    });
  });
  res.sort(function (a, b) {
    return a.tier - b.tier || a.shifted - b.shifted || a.dist - b.dist || a.extra - b.extra ||
      (DB.cards[a.idx][0] < DB.cards[b.idx][0] ? -1 : 1);
  });
  return res;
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
      });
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
  load(); // warm the index while the visitor reads
}

function pageSearch() {
  var params = qs(), main = $("#main");
  var q = (params.get("q") || "").trim();
  var head = $("#site-header");
  head.innerHTML = headerHTML(q);
  wireForm($(".search", head));
  main.innerHTML = '<p class="status" role="status">Carico le carte…</p>';
  load().then(function (db) {
    if (params.get("random")) {
      var pool = [];
      db.cards.forEach(function (c, i) { if (c[ROW.legal] && c[ROW.tags].length && db.seqs[i].length) pool.push(i); });
      var name = db.cards[pool[Math.floor(Math.random() * pool.length)]][0];
      history.replaceState(null, "", "search.html?q=" + encodeURIComponent(name));
      return location.reload();
    }
    var qi = db.byName.get(q.toLowerCase());
    if (qi === undefined) return notFound(db, q, main);
    renderSearch(db, qi, params, main);
  });
}

function notFound(db, q, main) {
  var hits = [];
  if (q) for (var i = 0; i < db.cards.length && hits.length < 12; i++) if (db.cards[i][0].toLowerCase().indexOf(q.toLowerCase()) > -1) hits.push(db.cards[i][0]);
  main.innerHTML = '<div class="notfound"><h1>' + (q ? "Nessuna carta chiamata " + esc(q) : "Scrivi il nome di una carta") + '</h1>' +
    (hits.length ? "<p>Intendevi: " + hits.map(function (n) { return '<a href="search.html?q=' + encodeURIComponent(n) + '">' + esc(n) + "</a>"; }).join(", ") + "</p>" : "") + "</div>";
  document.title = "Non trovata - Gemello";
}

function renderSearch(db, qi, params, main) {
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
      location.search = p.toString();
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
      location.search = p.toString();
    };
    chips.appendChild(b);
  });
  var used = found.phrases.map(function (p) {
    return "«" + p.core.map(function (t) { return t[0] === "{" ? t.toUpperCase() : t; }).join(" ") + "»";
  }).join(" + ");
  $(".results-sub", main).innerHTML = (res.length ? "Cerco l'effetto " : "Nessun gemello per l'effetto ") + manaHTML(used) +
    (found.trimmed ? ", accorciato perché nessuna carta lo contiene intero" : "") +
    (res.length ? ". Prima lo stesso effetto, poi le varianti. In ogni gruppo vince il costo più vicino al tuo." :
      ". Prova a togliere un filtro o a scegliere un'altra riga.");

  var grid = $(".grid", main), btn = $(".load-more", main), shown = 0, lastTier = -1;
  var LABEL = ["Solo questo effetto <small>costo più vicino per primo</small>",
    "Questo effetto più qualcosa in più <small>costo più vicino per primo</small>"];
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
  div.innerHTML =
    '<div class="frame"><a href="' + href + '" title="Cerca i gemelli di ' + esc(name) + '"><img class="card" alt="' + esc(name) + '" width="488" height="680" loading="lazy"></a>' +
    (back ? '<button type="button" class="flip">⇄ gira</button>' : "") + "</div>" +
    '<div class="result-name"><a href="' + href + '">' + esc(name) + '</a><span class="pct" title="' + (r.tier ? "la tua frase è il " + r.pct + "% del testo di questa carta" : "nessun testo aggiuntivo") + '">' + r.pct + "%</span></div>" +
    '<div class="cost-row">' + manaHTML(c[ROW.cost]) + '<span class="cost-diff ' + dist[1] + '">' + dist[0] + "</span>" +
    (r.tier ? '<span class="cost-diff">+' + r.extra + (r.extra > 1 ? " parole" : " parola") + "</span>" : "") + "</div>" +
    '<div class="meta">' + meta.join("") + "</div>" +
    '<div class="match-line">' + manaHTML(r.line) + "</div>" +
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
