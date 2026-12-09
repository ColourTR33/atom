import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeSlug, resolveCollision } from "./slug.ts";
import { forAll, int, pick, type Rng } from "./_prop.ts";

const SAFE = /^[A-Za-z0-9_-]{1,64}$/;
const RESERVED = ["con", "prn", "aux", "nul", "com1", "lpt1"];

test("slug: examples", () => {
  assert.equal(sanitizeSlug("My Client, Ltd.", "client"), "My-Client-Ltd");
  assert.equal(sanitizeSlug("../../etc/passwd", "client"), "etc-passwd");
  assert.equal(sanitizeSlug("CON", "client"), "client");
  assert.equal(sanitizeSlug("", "client"), "client");
  assert.equal(sanitizeSlug("..", "client"), "client");
  assert.equal(sanitizeSlug("   ...   ", "client"), "client");
});

const weird = "aA0_-/\\.,: ;|<>*?\"xyZ9";
const genInput = (r: Rng): string => {
  const special = ["", ".", "..", "CON", "nul", "/abs/path", "a/../b", "....", "   ", "aux", "com1"];
  if (int(r, 0, 3) === 0) return pick(r, special);
  let s = "";
  const n = int(r, 0, 80);
  for (let i = 0; i < n; i++) s += weird[int(r, 0, weird.length - 1)];
  return s;
};

test("Property 13: sanitizeSlug yields a safe component that stays inside Clients/ (500)", () => {
  forAll(500, 13, genInput, (input) => {
    const out = sanitizeSlug(input, "client");
    assert.ok(SAFE.test(out), "unsafe '" + out + "'");
    assert.ok(out !== "." && out !== "..");
    assert.ok(!out.includes("/") && !out.includes("\\"));
    assert.ok(!RESERVED.includes(out.toLowerCase()));
    assert.ok(!("Clients/" + out).split("/").includes(".."));
  });
});

test("Property 14: resolveCollision is deterministic, bounded, and unused (400)", () => {
  forAll(400, 14, (r) => {
    let base = "";
    const len = int(r, 1, 64);
    for (let i = 0; i < len; i++) base += "abcdefghij"[int(r, 0, 9)];
    const existing: string[] = [];
    if (int(r, 0, 1) === 0) existing.push(base);
    const extra = int(r, 0, 6);
    for (let i = 2; i < 2 + extra; i++) existing.push(base.slice(0, 64 - ("-" + i).length) + "-" + i);
    return { base, existing };
  }, ({ base, existing }) => {
    const set = new Set(existing);
    const out = resolveCollision(base, set);
    assert.ok(out.length <= 64, "bounded");
    assert.ok(!set.has(out), "unused");
    assert.equal(resolveCollision(base, set), out, "deterministic");
    if (!set.has(base)) assert.equal(out, base);
  });
});