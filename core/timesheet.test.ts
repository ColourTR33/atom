import test from "node:test";
import assert from "node:assert/strict";
import { roundLineHours, dayTotal, splitOverlap, attributeMinutes, type TimedEvent } from "./timesheet.ts";
import { forAll, int, pick, type Rng } from "./_prop.ts";

const incs = [0.25, 0.5, 0.75, 1.0];

test("timesheet: ties round up", () => {
  assert.equal(roundLineHours(22.5, 0.25), 0.5);
  assert.equal(roundLineHours(7.5, 0.25), 0.25);
  assert.equal(roundLineHours(0, 0.25), 0);
  assert.equal(roundLineHours(37, 0.25), 0.5);
});

test("Property 10: rounds to a multiple within half an increment; day total = sum (300)", () => {
  forAll(300, 10, (r) => ({
    inc: pick(r, incs),
    lines: Array.from({ length: int(r, 1, 6) }, () => int(r, 0, 600) + pick(r, [0, 0.5])),
  }), ({ inc, lines }) => {
    const incMin = inc * 60;
    const rounded = lines.map((m) => roundLineHours(m, inc));
    rounded.forEach((h, i) => {
      assert.ok(Math.abs(h / inc - Math.round(h / inc)) < 1e-6, "multiple of increment");
      assert.ok(Math.abs(h * 60 - lines[i]) <= incMin / 2 + 1e-6, "within half increment");
    });
    assert.ok(Math.abs(dayTotal(rounded) - rounded.reduce((a, b) => a + b, 0)) < 1e-9);
  });
});

test("Property 11: overlap split sums to interval; shares differ by <= 1 (300)", () => {
  forAll(300, 11, (r) => ({
    interval: int(r, 0, 500),
    events: Array.from({ length: int(r, 1, 6) }, (_, i) => ({ start: int(r, 0, 100), id: "e" + i })),
  }), ({ interval, events }) => {
    const shares = splitOverlap(interval, events);
    assert.equal(shares.reduce((a, b) => a + b, 0), interval);
    assert.ok(shares.every((s) => s >= 0));
    assert.ok(Math.max(...shares) - Math.min(...shares) <= 1);
  });
});

const unionLength = (events: TimedEvent[]): number => {
  const iv = events.map((e) => [e.start, e.end] as const).filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  let total = 0, curS = Infinity, curE = -Infinity;
  for (const [s, e] of iv) {
    if (s > curE) { if (curE > curS) total += curE - curS; curS = s; curE = e; }
    else curE = Math.max(curE, e);
  }
  if (curE > curS) total += curE - curS;
  return total;
};

test("Property 12: attributed calendar minutes are disjoint (sum = union coverage) (300)", () => {
  forAll(300, 12, (r) => Array.from({ length: int(r, 0, 6) }, (_, i) => {
    const s = int(r, 0, 50), d = int(r, 0, 30);
    return { start: s, end: s + d, id: "e" + i } as TimedEvent;
  }), (events) => {
    const sum = [...attributeMinutes(events).values()].reduce((a, b) => a + b, 0);
    assert.equal(sum, unionLength(events));
  });
});