import test from "node:test";
import assert from "node:assert/strict";
import { scheduleNudges, inQuietWindow, throttleUsedThisHour } from "./nudge-schedule.ts";
import type { SchedNudge, ScheduleInput } from "./nudge-schedule.ts";
import { nudgeRankCmp } from "./nudge-rank.ts";
import type { NudgeAttrs } from "./nudge-rank.ts";
import { forAll, int, pick, bool } from "./_prop.ts";
import type { Rng } from "./_prop.ts";

const NOW = 1_000_000;

function genAttrs(r: Rng, id: string): NudgeAttrs {
  return {
    urgent: bool(r, 0.25),
    highPriority: bool(r, 0.3),
    vip: bool(r, 0.3),
    senderMark: pick(r, ["high", "none", "low"] as const),
    deadline: bool(r, 0.5) ? int(r, 1, 1000) : null,
    directQuestion: bool(r, 0.5),
    referenceTime: int(r, 0, 1000),
    id,
  };
}
function genNudge(r: Rng, i: number): SchedNudge {
  const snoozed = bool(r, 0.3);
  return { attrs: genAttrs(r, "n" + i), snoozedUntil: snoozed ? NOW + int(r, -4, 4) * 1000 : null };
}
function genInput(r: Rng): ScheduleInput {
  const count = int(r, 0, 8);
  const nudges: SchedNudge[] = [];
  for (let i = 0; i < count; i++) nudges.push(genNudge(r, i));
  return {
    now: NOW,
    hourlyMax: int(r, 1, 20),
    deliveredThisHour: int(r, 0, 10),
    inQuietHours: bool(r, 0.3),
    focusActive: bool(r, 0.3),
    nudges,
  };
}
const eligible = (n: SchedNudge): boolean => n.snoozedUntil === null || NOW >= n.snoozedUntil;

test("nudge-schedule: urgent bypasses quiet hours, non-urgent withheld", () => {
  const res = scheduleNudges({
    now: NOW, hourlyMax: 1, deliveredThisHour: 0, inQuietHours: true, focusActive: false,
    nudges: [
      { attrs: { urgent: true, highPriority: false, vip: false, senderMark: "none", deadline: null, directQuestion: false, referenceTime: 5, id: "u" }, snoozedUntil: null },
      { attrs: { urgent: false, highPriority: true, vip: false, senderMark: "none", deadline: null, directQuestion: false, referenceTime: 1, id: "a" }, snoozedUntil: null },
    ],
  });
  assert.deepEqual(res.delivered, ["u"]);
  const byId = new Map(res.decisions.map((d) => [d.id, d]));
  assert.equal(byId.get("a")!.reason, "quiet-hours");
});

test("Property: non-snoozed urgent nudges always deliver (200 cases)", () => {
  forAll(200, 11, genInput, (inp) => {
    const byId = new Map(scheduleNudges(inp).decisions.map((d) => [d.id, d]));
    for (const n of inp.nudges)
      if (n.attrs.urgent && eligible(n)) assert.equal(byId.get(n.attrs.id)!.deliver, true);
  });
});

test("Property: no non-urgent delivery under quiet hours or focus (200 cases)", () => {
  forAll(200, 22, genInput, (inp) => {
    if (!inp.inQuietHours && !inp.focusActive) return;
    const byId = new Map(scheduleNudges(inp).decisions.map((d) => [d.id, d]));
    for (const n of inp.nudges)
      if (!n.attrs.urgent && eligible(n)) assert.equal(byId.get(n.attrs.id)!.deliver, false);
  });
});

test("Property: snoozed nudges never deliver (200 cases)", () => {
  forAll(200, 33, genInput, (inp) => {
    const byId = new Map(scheduleNudges(inp).decisions.map((d) => [d.id, d]));
    for (const n of inp.nudges)
      if (!eligible(n)) {
        assert.equal(byId.get(n.attrs.id)!.deliver, false);
        assert.equal(byId.get(n.attrs.id)!.reason, "snoozed");
      }
  });
});

test("Property: non-urgent deliveries respect the hourly cap (200 cases)", () => {
  forAll(200, 44, genInput, (inp) => {
    const byId = new Map(scheduleNudges(inp).decisions.map((d) => [d.id, d]));
    const sent = inp.nudges.filter((n) => !n.attrs.urgent && byId.get(n.attrs.id)!.deliver).length;
    assert.ok(sent <= Math.max(0, inp.hourlyMax - inp.deliveredThisHour));
  });
});

test("Property: deliveries are in descending Nudge_Rank (200 cases)", () => {
  forAll(200, 55, genInput, (inp) => {
    const res = scheduleNudges(inp);
    const attrs = new Map(inp.nudges.map((n) => [n.attrs.id, n.attrs]));
    for (let i = 1; i < res.delivered.length; i++)
      assert.ok(nudgeRankCmp(attrs.get(res.delivered[i - 1])!, attrs.get(res.delivered[i])!) <= 0);
  });
});

test("Property: greedy fill of open slots when deliverable (200 cases)", () => {
  forAll(200, 66, (r) => ({ ...genInput(r), inQuietHours: false, focusActive: false }), (inp) => {
    const byId = new Map(scheduleNudges(inp).decisions.map((d) => [d.id, d]));
    const open = inp.nudges.filter((n) => !n.attrs.urgent && eligible(n));
    const sent = open.filter((n) => byId.get(n.attrs.id)!.deliver).length;
    assert.equal(sent, Math.min(open.length, Math.max(0, inp.hourlyMax - inp.deliveredThisHour)));
  });
});

test("Property: deterministic, one decision per nudge in input order (200 cases)", () => {
  forAll(200, 77, genInput, (inp) => {
    const a = scheduleNudges(inp);
    assert.deepEqual(a, scheduleNudges(inp));
    assert.equal(a.decisions.length, inp.nudges.length);
    for (let i = 0; i < inp.nudges.length; i++) assert.equal(a.decisions[i].id, inp.nudges[i].attrs.id);
  });
});

test("inQuietWindow: non-wrapping, wrapping, and empty windows", () => {
  assert.equal(inQuietWindow(600, 540, 1020), true);
  assert.equal(inQuietWindow(1020, 540, 1020), false);
  assert.equal(inQuietWindow(540, 540, 1020), true);
  assert.equal(inQuietWindow(60, 1320, 420), true);
  assert.equal(inQuietWindow(720, 1320, 420), false);
  assert.equal(inQuietWindow(1320, 1320, 420), true);
  assert.equal(inQuietWindow(420, 1320, 420), false);
  assert.equal(inQuietWindow(100, 300, 300), false);
});

test("Property: inQuietWindow matches an explicit membership test (300 cases)", () => {
  forAll(300, 88, (r) => ({ m: int(r, 0, 1439), s: int(r, 0, 1439), e: int(r, 0, 1439) }), ({ m, s, e }) => {
    const want = s === e ? false : s < e ? m >= s && m < e : m >= s || m < e;
    assert.equal(inQuietWindow(m, s, e), want);
  });
});

test("throttleUsedThisHour: distinct ids within the current clock hour", () => {
  const now = 3 * 3600000 + 10 * 60000;
  const d = [
    { id: "a", atMs: 3 * 3600000 + 1 * 60000 },
    { id: "a", atMs: 3 * 3600000 + 5 * 60000 },
    { id: "b", atMs: 3 * 3600000 + 9 * 60000 },
    { id: "c", atMs: 2 * 3600000 + 59 * 60000 },
  ];
  assert.equal(throttleUsedThisHour(d, now, 0), 2);
});

test("throttleUsedThisHour: tz offset shifts the hour bucket", () => {
  const now = 30 * 60000;
  assert.equal(throttleUsedThisHour([{ id: "x", atMs: 30 * 60000 }], now, 60), 1);
  assert.equal(throttleUsedThisHour([{ id: "y", atMs: -30 * 60000 }], now, 60), 0);
});