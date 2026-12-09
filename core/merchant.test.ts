import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMerchant, merchantsMatch, levenshtein } from "./merchant.ts";
import { forAll, int, type Rng } from "./_prop.ts";

test("merchant: examples", () => {
  assert.equal(normalizeMerchant("Apple Inc."), "apple");
  assert.equal(normalizeMerchant("  THE  CAFE,  Ltd "), "the cafe");
  assert.ok(merchantsMatch("Starbucks", "Starbucks"));
  assert.ok(!merchantsMatch("Tesco", "Sainsburys"));
});

const genName = (r: Rng): string => {
  const words = int(r, 1, 3);
  const out: string[] = [];
  for (let i = 0; i < words; i++) {
    const n = int(r, 1, 6);
    let w = "";
    for (let j = 0; j < n; j++) w += "abcdefg"[int(r, 0, 6)];
    out.push(w);
  }
  return out.join(" ");
};

test("Property 15: normalize is idempotent (300)", () => {
  forAll(300, 15, genName, (x) => {
    const once = normalizeMerchant(x);
    assert.equal(normalizeMerchant(once), once);
  });
});
test("Property 15: invariant to case, spacing, punctuation, legal suffix (300)", () => {
  const sfx = ["ltd", "inc", "llc", "co", "plc", "gmbh"];
  forAll(300, 151, (r) => ({ x: genName(r), s: sfx[int(r, 0, sfx.length - 1)] }), ({ x, s }) => {
    const base = normalizeMerchant(x);
    assert.equal(normalizeMerchant(x.toUpperCase()), base, "case");
    assert.equal(normalizeMerchant(x.replace(/ /g, "    ")), base, "spacing");
    assert.equal(normalizeMerchant(x.split("").join(".")), base, "punctuation");
    assert.equal(normalizeMerchant(x + " " + s), base, "legal suffix");
  });
});
test("Property 15: match iff normalized edit distance <= 2 (300)", () => {
  forAll(300, 152, (r) => ({ a: genName(r), b: genName(r) }), ({ a, b }) => {
    assert.equal(merchantsMatch(a, b), levenshtein(normalizeMerchant(a), normalizeMerchant(b)) <= 2);
    assert.ok(merchantsMatch(a, a));
  });
});