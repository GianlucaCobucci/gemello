/* Gemello search engine. Pure functions over the card index, no DOM: runs in the browser and in Node (tests/). */
(function (root) {
  "use strict";

  var ROW = { name: 0, cost: 1, cmc: 2, img: 3, back: 4, text: 5, usd: 6, rel: 7, legal: 8, tags: 9, type: 10 };
  var TOKEN_P = /~|\{[^}]+\}|[a-z]+|\d+|[+\-−]\d+|[,:;.•—]/g;
  var TRIGGER = /^(when|whenever|at|if|as)$/;
  // Oracle refers to the card itself either by name or as "this <type>": both become "~"
  var SELF_TYPES = "creature|artifact|enchantment|land|permanent|card|spell|planeswalker|vehicle|equipment|aura|saga|battle|token|class|case|siege";
  var SELF = new RegExp("\\bthis (" + SELF_TYPES + ")\\b", "gi");

  /* ------------------------------------------------------------ tokenising */
  function isNum(t) { return /^([+\-−]?\d+|\{\d+\}|\{x\}|one|two|three|four|five|six|seven|eight|nine|ten)$/.test(t); }
  function mask(t) { return isNum(t) ? "#" : t; }
  var WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  function value(t) { return WORDS[t] !== undefined ? WORDS[t] : (t === "{x}" ? 0 : Math.abs(parseInt(t.replace(/[^\d\-]/g, ""), 10) || 0)); }
  // how far apart the numbers of two same-shaped word runs are
  function numberGap(a, b) {
    var gap = 0;
    for (var i = 0; i < a.length && i < b.length; i++) if (isNum(a[i]) && isNum(b[i])) gap += Math.abs(value(a[i]) - value(b[i]));
    return gap;
  }

  /* Per line: words, clause starts (a word that follows , : ; . bullet or dash, or opens the line) and
     core, the first word of the effect itself after an activation cost ("{2}, {T}:") or a trigger ("When X,"). */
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
      line = line.replace(SELF, "~");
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
      if (seq.length - core < 3) core = 0;   // a 2-word remainder ("sacrifice ~") is too generic to stand without its trigger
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

  /* ------------------------------------------------------------ highlighting */
  function reEsc(t) { return t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  /* Where in `raw` the words `toks` (a candidate's own, lowercased) sit: [start, end] or null.
     Punctuation between words is loose, and "~" stands for the card's name or "this <type>". */
  function matchSpan(raw, toks, name) {
    if (!toks || !toks.length) return null;
    var names = [name, name.split(",")[0]].concat(name.indexOf(" // ") > -1 ? name.split(" // ") : []);
    var self = "(?:" + names.map(reEsc).join("|") + "|this (?:" + SELF_TYPES + "))";
    var parts = toks.map(function (t) { return t === "~" ? self : reEsc(t); });
    var m;
    try { m = new RegExp((/^[a-z]/.test(toks[0]) ? "\\b" : "") + parts.join("[^A-Za-z0-9{}~]*"), "i").exec(raw); } catch (e) { return null; }
    return m ? [m.index, m.index + m[0].length] : null;
  }

  /* ----------------------------------------------------------------- index */
  function build(d) {
    var db = { cards: d.cards, tags: d.tags, byName: new Map(), lines: [], seqs: [], mseqs: [], bounds: [], cores: [],
      inv: new Map(), tagDf: new Map(), cache: {} };
    d.cards.forEach(function (row, i) {
      var n = normLines(row);
      db.lines.push(n.raws);
      db.seqs.push(n.seqs);
      db.mseqs.push(n.seqs.map(function (s) { return s.map(mask); }));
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
    return db;
  }

  /* ------------------------------------------------------------------ cost */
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

  /* -------------------------------------------------------------- matching */
  /* Does `phrase` start at word `at` of `seq`? A mana symbol right after it means a bigger amount
     ({C}{C} is not {C}{C}{C}). `shape` are the unmasked words, used for that check. */
  function matchAt(seq, at, phrase, shape, shapeSeq) {
    var n = phrase.length;
    if (seq.length < at + n) return false;
    for (var i = 0; i < n; i++) if (seq[at + i] !== phrase[i]) return false;
    var last = (shape || phrase)[n - 1], next = (shapeSeq || seq)[at + n];
    return !(last[0] === "{" && next !== undefined && next[0] === "{");
  }

  var TAIL = /( you don t control| you do not control| an opponent controls| that player controls| this turn| until end of turn)$/;
  var MIN_WORDS = 3;
  // words that weaken or restrict an effect when they follow it
  var COND = { unless: 1, if: 1, except: 1, instead: 1, only: 1, cannot: 1, without: 1 };

  function conditionIn(tail) {
    for (var i = 0; i < tail.length; i++) {
      if (COND[tail[i]]) return tail[i];
      if (tail[i] === "can" && tail[i + 1] === "t") return "can't";
    }
    return "";
  }

  /* The effect to look for: lines of real substance only, cost/trigger prefix cut off, trailing qualifiers cut off. */
  function effectPhrases(db, qi, picked) {
    var seqs = db.seqs[qi], raws = db.lines[qi], cores = db.cores[qi];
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

  function similar(db, qi, picked, tagReq) {
    picked = picked || []; tagReq = tagReq || [];
    var key = [qi, picked.join(","), tagReq.join(",")].join("|");
    if (db.cache[key]) return db.cache[key];
    var eff = effectPhrases(db, qi, picked);
    var list = run(db, qi, eff.phrases, tagReq), fallback = false, trimmed = false;

    // nothing has every line: search the single line that has twins and the fewest of them (the most specific)
    if (!list.length && eff.auto && eff.phrases.length > 1) {
      var best = null;
      eff.phrases.forEach(function (p) {
        var l = run(db, qi, [p], tagReq);
        if (l.length && (!best || l.length < best.list.length)) best = { phrase: p, list: l };
      });
      if (best) { eff.phrases = [best.phrase]; list = best.list; fallback = true; }
    }

    // still nothing: shorten the effect one word at a time
    while (!list.length) {
      var shrunk = false;
      eff.phrases.forEach(function (p) {
        if (p.core.length > MIN_WORDS) { p.core = p.core.slice(0, -1); shrunk = true; }
      });
      if (!shrunk) break;
      trimmed = true;
      list = run(db, qi, eff.phrases, tagReq);
    }
    return (db.cache[key] = { list: list, auto: eff.auto, trimmed: trimmed, fallback: fallback, phrases: eff.phrases });
  }

  /* tiers: 0 only this effect, 1 this effect plus something, 2 same effect with a different number */
  function run(db, qi, phrases, tagReq) {
    var q = db.cards[qi], res = [];
    if (!phrases.length) return res;
    var numeric = phrases.some(function (p) { return p.core.some(isNum); });

    var pool = null;
    phrases.forEach(function (p) {
      // with numbers in play, candidates are found through the words that must match exactly
      var base = numeric ? p.core.filter(function (t) { return !isNum(t); }) : p.core;
      if (!base.length) base = p.core;
      var toks = tokenSet(base).sort(function (a, b) {
        return (db.inv.get(a) || []).length - (db.inv.get(b) || []).length;
      });
      var ids = new Set(db.inv.get(toks[0]) || []);
      for (var k = 1; k < toks.length && ids.size; k++) {
        var next = new Set(db.inv.get(toks[k]) || []);
        ids.forEach(function (x) { if (!next.has(x)) ids.delete(x); });
      }
      if (pool === null) pool = ids;
      else pool.forEach(function (x) { if (!ids.has(x)) pool.delete(x); });
    });

    var qtags = q[ROW.tags];
    pool.forEach(function (ci) {
      if (ci === qi) return;
      var c = db.cards[ci];
      if (!c[ROW.legal]) return;
      if (tagReq.length && !tagReq.every(function (t) { return c[ROW.tags].indexOf(t) > -1; })) return;
      var cs = db.seqs[ci], ms = db.mseqs[ci], bs = db.bounds[ci];
      var hit = [], words = 0, shifted = 0, numOnly = 0, numGap = 0, span = null, cond = "";

      for (var p = 0; p < phrases.length; p++) {
        var ph = phrases[p], found = -1, at = 0, used = 0, viaMask = 0;
        for (var k = 0; k < cs.length && found < 0; k++) {
          if (matchAt(cs[k], 0, ph.full)) { found = k; at = 0; used = ph.full.length; }
        }
        for (var k2 = 0; k2 < cs.length && found < 0; k2++) {
          for (var s = 0; s + ph.core.length <= cs[k2].length; s++) {
            if (bs[k2][s] && matchAt(cs[k2], s, ph.core)) {
              found = k2; at = s; used = ph.core.length;
              // the searched card has no cost/trigger prefix but this one wraps the effect in one
              if (s > 0 && ph.core.length === ph.full.length) shifted = 1;
              break;
            }
          }
        }
        if (found < 0 && numeric) {
          var mfull = ph.full.map(mask), mcore = ph.core.map(mask);
          for (var k3 = 0; k3 < cs.length && found < 0; k3++) {
            if (matchAt(ms[k3], 0, mfull, ph.full, cs[k3])) { found = k3; at = 0; used = ph.full.length; viaMask = 1; numGap += numberGap(ph.full, cs[k3]); }
          }
          for (var k4 = 0; k4 < cs.length && found < 0; k4++) {
            for (var s2 = 0; s2 + mcore.length <= cs[k4].length; s2++) {
              if (bs[k4][s2] && matchAt(ms[k4], s2, mcore, ph.core, cs[k4])) {
                found = k4; at = s2; used = mcore.length; viaMask = 1;
                numGap += numberGap(ph.core, cs[k4].slice(s2, s2 + used));
                if (s2 > 0 && mcore.length === mfull.length) shifted = 1;
                break;
              }
            }
          }
        }
        if (found < 0) return;
        if (viaMask) numOnly = 1;
        hit.push(found); words += used;
        if (!span) {
          span = { line: found, at: at, n: used };
          cond = conditionIn(cs[found].slice(at + used));
        }
      }

      var total = cs.reduce(function (n, l) { return n + l.length; }, 0);
      var extra = Math.max(0, total - words);
      var shared = qtags.filter(function (t) { return c[ROW.tags].indexOf(t) > -1; })
        .sort(function (a, b) { return db.tagDf.get(a) - db.tagDf.get(b); }).slice(0, 3);
      res.push({
        idx: ci, pct: total ? Math.round(100 * words / total) : 100,
        tier: numOnly ? 2 : (extra === 0 ? 0 : 1),
        dist: costDistance(q[ROW.cost], c[ROW.cost]), extra: extra, shifted: shifted, cond: cond, numGap: numGap,
        shared: shared, line: db.lines[ci][span.line], hl: cs[span.line].slice(span.at, span.at + span.n)
      });
    });

    res.sort(function (a, b) {
      return a.tier - b.tier || (a.tier === 2 ? a.numGap - b.numGap : 0) || a.shifted - b.shifted || (a.cond ? 1 : 0) - (b.cond ? 1 : 0) ||
        a.dist - b.dist || a.extra - b.extra || (db.cards[a.idx][0] < db.cards[b.idx][0] ? -1 : 1);
    });
    return res;
  }

  /* ------------------------------------------------------------- deck lists */
  var HEADER = /^(commander|companion|mainboard|main deck|main|deck|sideboard|side|maybeboard|maybe|considering|tokens?)\s*(\(\d+\))?\s*:?$/i;
  var MAIN = { mainboard: 1, "main deck": 1, main: 1, deck: 1 };

  function straight(t) { return t.replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"'); }

  /* Moxfield plain text: "1 Sol Ring", "1x Sol Ring", "4 Bolt (2XM) 129 *F*", headers like "SIDEBOARD:". */
  function parseDeckList(text) {
    var out = [], section = "";
    String(text || "").split(/\r?\n/).forEach(function (raw) {
      var line = straight(raw).trim();
      if (!line) return;
      var h = HEADER.exec(line);
      if (h) { var k = h[1].toLowerCase(); section = MAIN[k] ? "" : k; return; }
      var m = /^(\d+)\s*x?\s+(.+)$/i.exec(line);
      var qty = m ? parseInt(m[1], 10) : 1, name = m ? m[2] : line;
      for (var i = 0; i < 3; i++) {
        name = name.replace(/\s*\^[^^]*\^\s*$/, "").replace(/\s+\*[A-Za-z]+\*\s*$/, "").replace(/\s+#\S+\s*$/, "")
          .replace(/\s+\([A-Za-z0-9]{2,6}\)(?:\s+[A-Za-z0-9★\-]+)?\s*$/, "");
      }
      name = name.trim();
      if (name) out.push({ qty: qty, name: name, section: section });
    });
    return out;
  }

  /* index of a card by name: any case, curly quotes, or just one half of a double-faced card */
  function findCard(db, name) {
    var key = straight(String(name)).toLowerCase().replace(/\s+/g, " ").trim();
    var i = db.byName.get(key);
    if (i === undefined && key.indexOf(" // ") > -1) i = db.byName.get(key.split(" // ")[0]);
    return i;
  }

  /* what sits next to one deck card: the first n results of searching that card on its own */
  function deckRow(db, entry, n) {
    var idx = findCard(db, entry.name);
    if (idx === undefined) return { entry: entry, idx: -1, twins: [], total: 0, found: null };
    var found = similar(db, idx, [], []);
    return { entry: entry, idx: idx, twins: found.list.slice(0, n), total: found.list.length, found: found };
  }

  var api = { ROW: ROW, build: build, similar: similar, matchSpan: matchSpan, parseDeckList: parseDeckList, findCard: findCard, deckRow: deckRow, normLines: normLines, keywordOnly: keywordOnly, costDistance: costDistance, isNum: isNum };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Engine = api;
})(typeof window !== "undefined" ? window : this);
