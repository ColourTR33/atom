import test from "node:test";
import assert from "node:assert/strict";
import { nudgeRankCmp, type NudgeAttrs, type SenderMark } from "./nudge-rank.ts";
import { forAll, int, pick, bool, type Rng } from "./_prop.ts";

const marks: SenderMark[] = ["high", "none", "low"];
const gen = (r: Rng): NudgeAttrs => ({
  urgent: bool(r, 0.3), highPriority: bool(r, 0.3), vip: bool(r, 0.3),
  senderMark: pick(r, marks), deadline: bool(r, 0.5) ? int(r, 0, 4) : null,
  directQuestion: bool(r, 0.5), referenceTime: int(r, 0, 4), id: "n" + int(r, 0, 60),
});
const sign = (x: number) => (x < 0 ? -1 : x > 0 ? 1 : 0);

test("Property 9: antisymmetry — cmp(a,b) === -cmp(b,a) (400)", () => {
  forAll(400, 9, (r) => [gen(r), gen(r)] as const,
    ([a, b]) => assert.equal(sign(nudgeRankCmp(a, b)), -sign(nudgeRankCmp(b, a))));
});
test("Property 9: cmp from attributes only; equal iff same id-and-attrs (400)", () => {
  forAll(400, 91, (r) => gen(r), (a) => {
    assert.equal(nudgeRankCmp(a, a), 0);
    assert.equal(nudgeRankCmp(a, { ...a }), 0);
  });
});
test("Property 9: transitivity (400 triples)", () => {
  forAll(400, 92, (r) => [gen(r), gen(r), gen(r)] as const, ([a, b, c]) => {
    const ab = sign(nudgeRankCmp(a, b)), bc = sign(nudgeRankCmp(b, c)), ac = sign(nudgeRankCmp(a, c));
    if (ab <= 0 && bc <= 0) assert.ok(ac <= 0);
    if (ab >= 0 && bc >= 0) assert.ok(ac >= 0);
  });
});
test("Property 9: totality — distinct ids never tie (400)", () => {
  forAll(400, 93, (r) => [gen(r), gen(r)] as const, ([a, b]) => {
    if (a.id !== b.id) assert.notEqual(nudgeRankCmp(a, b), 0);
  });
});