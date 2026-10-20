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

console.log(failed ? "\n" + failed + " test(s) failed" : "\nall tests passed");
process.exit(failed ? 1 : 0);
