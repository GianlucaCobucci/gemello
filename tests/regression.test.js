/* Regression cases taken from real corrections. Run: node tests/regression.test.js */
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const Engine = require("../docs/engine.js");

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "../docs/data/cards.json"), "utf8"));
const db = Engine.build(data);
const R = Engine.ROW;

function search(name, picked) {
  const qi = db.byName.get(name.toLowerCase());
  assert.notStrictEqual(qi, undefined, "card not in data: " + name);
  const found = Engine.similar(db, qi, picked || [], []);
  const rows = found.list.map((r) => ({ name: db.cards[r.idx][R.name], tier: r.tier, cond: r.cond, shifted: r.shifted, r }));
  const get = (n) => rows.find((x) => x.name === n);
  const pos = (n) => rows.findIndex((x) => x.name === n);
  return { found, rows, get, pos };
}

let failed = 0;
function test(title, fn) {
  try { fn(); console.log("ok   " + title); }
  catch (e) { failed++; console.log("FAIL " + title + "\n     " + e.message); }
}

test("Nimble Obstructionist finds its twins (key effect inside a trigger, 'you don't control' tail)", () => {
  const s = search("Nimble Obstructionist");
  assert.ok(s.rows.length >= 6, "only " + s.rows.length + " results");
  assert.strictEqual(s.rows[0].name, "Stifle");
  assert.strictEqual(s.get("Stifle").tier, 0);
  assert.ok(s.get("Trickbind"), "Trickbind missing");
  assert.ok(s.found.auto && !s.found.trimmed);
});

test("Nimble Obstructionist ignores its keyword-only lines", () => {
  const phrases = search("Nimble Obstructionist").found.phrases;
  assert.strictEqual(phrases.length, 1);
  assert.strictEqual(phrases[0].core.join(" "), "counter target activated or triggered ability");
});

test("Counterspell: Cancel alone first, additions allowed, changed wording excluded", () => {
  const s = search("Counterspell");
  assert.strictEqual(s.rows[0].name, "Cancel");
  assert.strictEqual(s.get("Cancel").tier, 0);
  for (const n of ["Essence Scatter", "Negate", "Remove Soul", "Dovin's Veto"]) assert.ok(!s.get(n), n + " must not match");
  assert.ok(s.get("Mana Leak") && s.get("Wild Unraveling"));
});

test("Counterspell: unconditional bonuses before 'unless' weakenings", () => {
  const s = search("Counterspell");
  assert.strictEqual(s.get("Mana Leak").cond, "unless");
  assert.ok(s.pos("Wild Unraveling") < s.pos("Mana Leak"), "condition card ranked above a clean one");
});

test("Counterspell: effect wrapped in a creature ability comes after clean spells", () => {
  const s = search("Counterspell");
  assert.ok(s.get("Mistfolk"), "Mistfolk should still be offered");
  assert.ok(s.pos("Mistfolk") > s.pos("Deprive"), "Mistfolk ranked above a plain counterspell");
});

test("Sol Ring: {C}{C} is not {C} or {C}{C}{C}", () => {
  const s = search("Sol Ring");
  assert.ok(s.get("Sisay's Ring") && s.get("Palladium Myr"));
  for (const n of ["Wastes", "Mana Vault", "Thran Dynamo", "Grim Monolith"]) assert.ok(!s.get(n), n + " must not match");
  assert.strictEqual(s.get("Sisay's Ring").tier, 0);
});

test("Lightning Bolt: same effect first, other damage amounts in their own group", () => {
  const s = search("Lightning Bolt");
  assert.strictEqual(s.get("Lightning Strike").tier, 0);
  assert.ok(s.get("Chain Lightning").tier === 1);
  assert.ok(s.get("Shock"), "Shock (2 damage) should be offered as a number variant");
  assert.strictEqual(s.get("Shock").tier, 2);
});

test("Mana Leak: Quench is the same effect with a different number", () => {
  const s = search("Mana Leak");
  assert.ok(s.get("Quench"), "Quench missing");
  assert.strictEqual(s.get("Quench").tier, 2);
});

test("self references: 'this artifact' and the card name read the same", () => {
  const a = Engine.normLines([ "Foo Bar", "", 0, "", "", "Sacrifice this artifact: Draw a card.", null, "", 1, [], "" ]);
  const b = Engine.normLines([ "Foo Bar", "", 0, "", "", "Sacrifice Foo Bar: Draw a card.", null, "", 1, [], "" ]);
  assert.deepStrictEqual(a.seqs, b.seqs);
});

test("keyword-only detection", () => {
  assert.ok(Engine.keywordOnly("Flash"));
  assert.ok(Engine.keywordOnly("Cycling {2}{U} ({2}{U}, Discard this card: Draw a card.)"));
  assert.ok(!Engine.keywordOnly("Counter target spell."));
});

// ---- self reference ("~") and highlighting
const rowOf = (name, text) => [name, "", 0, "", "", text, null, "", 1, [], ""];

test("the card's own name is a word of its own ('~'), not dropped", () => {
  const a = Engine.normLines(rowOf("Golden Egg", "When this artifact enters, draw a card."));
  const b = Engine.normLines(rowOf("Golden Egg", "When Golden Egg enters, draw a card."));
  assert.ok(a.seqs[0].includes("~"), "tokens: " + a.seqs[0].join(" "));
  assert.deepStrictEqual(a.seqs, b.seqs);
});

test("highlight finds a line again when it says 'this artifact'", () => {
  const raw = "When this artifact enters, draw a card.";
  const toks = Engine.normLines(rowOf("Golden Egg", raw)).seqs[0];
  const span = Engine.matchSpan(raw, toks, "Golden Egg");
  assert.ok(span, "no span for: " + toks.join(" "));
  assert.strictEqual(raw.slice(span[0], span[1]), raw.slice(0, -1));
});

// seeded sample of legal cards that have text, so the numbers below are repeatable
function sample(n) {
  let seed = 42;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const pool = [];
  db.cards.forEach((c, i) => { if (c[R.legal] && db.seqs[i].length) pool.push(i); });
  const out = [];
  while (out.length < n) out.push(pool[Math.floor(rnd() * pool.length)]);
  return out;
}
const SAMPLE = sample(300);

test("highlight: at least 99% of shown results can be highlighted", () => {
  let total = 0, failed = 0;
  SAMPLE.slice(0, 150).forEach((qi) => {
    Engine.similar(db, qi, [], []).list.slice(0, 20).forEach((r) => {
      total++;
      if (!Engine.matchSpan(r.line, r.hl, db.cards[r.idx][R.name])) failed++;
    });
  });
  assert.ok(failed / total <= 0.01, failed + " of " + total + " highlights failed");
});

// ---- cards with several lines
test("Icy Prison: no card has all three lines, so the most specific single line is searched", () => {
  const s = search("Icy Prison");
  assert.ok(s.rows.length > 0, "no results at all");
  assert.strictEqual(s.found.fallback, true);
  assert.strictEqual(s.found.phrases.length, 1);
});

test("a card whose lines all match together does not fall back", () => {
  assert.ok(!search("Nimble Obstructionist").found.fallback);
  assert.ok(!search("Counterspell").found.fallback);
});

test("fewer than 10% of cards are left without any twin", () => {
  const empty = SAMPLE.filter((qi) => !Engine.similar(db, qi, [], []).list.length).length;
  assert.ok(empty / SAMPLE.length < 0.10, empty + " of " + SAMPLE.length + " cards have no twin");
});

test("a two-word remainder after a trigger is too generic: keep the trigger (Covetous Dragon)", () => {
  const s = search("Covetous Dragon");
  s.found.phrases.forEach((p) => assert.ok(p.core.length >= 3, "searching only: " + p.core.join(" ")));
  assert.ok(s.rows.length < 300, s.rows.length + " results is far too broad");
});

console.log(failed ? "\n" + failed + " test(s) failed" : "\nall tests passed");
process.exit(failed ? 1 : 0);
