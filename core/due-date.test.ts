import test from "node:test";
import assert from "node:assert/strict";
import { resolveDueDate, selectLinkedOccurrence, type Occurrence } from "./due-date.ts";
import { forAll, int } from "./_prop.ts";

const DAY = 86_400_000;
const p = (n: number) => String(n).padStart(2, "0");
const dstr = (ms: number) => { const d = new Date(ms); return d.getUTCFullYear() + "-" + p(d.getUTCMonth() + 1) + "-" + p(d.getUTCDate()); };

test("due-date: weekday resolves to the first such day after the meeting date", () => {
  assert.deepEqual(resolveDueDate("2026-01-05", "Europe/London", { kind: "weekday", weekday: 5 }), { date: "2026-01-09", flagged: false });
  assert.deepEqual(resolveDueDate("2026-01-09", "Europe/London", { kind: "weekday", weekday: 5 }), { date: "2026-01-16", flagged: false });
  assert.deepEqual(resolveDueDate("2026-01-05", "Europe/London", { kind: "none" }), { date: null, flagged: true });
  assert.deepEqual(resolveDueDate("2026-01-05", "Europe/London", { kind: "ambiguous" }), { date: null, flagged: true });
  assert.deepEqual(resolveDueDate("2026-01-05", "Europe/London", { kind: "offsetDays", days: 3 }), { date: "2026-01-08", flagged: false });
});

test("Property 23: weekday always lands after the meeting, on that weekday, within 1-7 days (400)", () => {
  forAll(400, 23, (r) => ({ base: Date.UTC(2020, 0, 1) + int(r, 0, 3000) * DAY, wd: int(r, 0, 6) }),
    ({ base, wd }) => {
      const res = resolveDueDate(dstr(base), "UTC", { kind: "weekday", weekday: wd });
      assert.ok(res.date !== null && !res.flagged);
      const due = new Date(res.date + "T00:00:00Z").getTime();
      const delta = (due - base) / DAY;
      assert.ok(due > base, "after meeting");
      assert.ok(delta >= 1 && delta <= 7, "within 1..7 days");
      assert.equal(new Date(due).getUTCDay(), wd, "lands on the weekday");
    });
});

test("Property 24: greatest-overlap linkage, tie -> earlier start then id order (400)", () => {
  forAll(400, 24, (r) => {
    const capStart = int(r, 0, 100), capEnd = capStart + int(r, 1, 100);
    const n = int(r, 0, 6);
    const cands: Occurrence[] = Array.from({ length: n }, (_, i) => {
      const s = int(r, 0, 200); return { start: s, end: s + int(r, 1, 80), id: "e" + int(r, 0, 20) + "_" + i };
    });
    return { capStart, capEnd, cands };
  }, ({ capStart, capEnd, cands }) => {
    const withOv = cands.map((c) => ({ id: c.id, start: c.start, ov: Math.min(capEnd, c.end) - Math.max(capStart, c.start) })).filter((c) => c.ov > 0);
    let expected: string | null = null;
    if (withOv.length > 0) {
      const maxOv = Math.max(...withOv.map((c) => c.ov));
      const top = withOv.filter((c) => c.ov === maxOv).sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      expected = top[0].id;
    }
    assert.equal(selectLinkedOccurrence(capStart, capEnd, cands), expected);
  });
});