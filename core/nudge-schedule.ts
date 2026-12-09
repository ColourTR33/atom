// Nudge delivery scheduling (atom-core; Req 13.3/13.4/13.5/13.6/13.7/13.9 - the
// pure, deterministic part of tasks 11.3/11.4). Given the open Nudges and the
// current conditions, decide which to deliver now and why the rest are withheld.
// Ordering reuses nudge-rank. No live data and no clock reads: time and all
// conditions are inputs, so the whole engine is a pure function.

import { type NudgeAttrs, nudgeRankCmp } from "./nudge-rank.ts";

export type WithholdReason = "snoozed" | "quiet-hours" | "focus" | "throttled";

export interface SchedNudge {
  attrs: NudgeAttrs;             // rank keys incl. `urgent` and the unique `id`
  snoozedUntil: number | null;   // epoch ms; re-raised once now >= this
}

export interface ScheduleInput {
  now: number;
  hourlyMax: number;             // Req 13.7: 1..20 (default 6)
  deliveredThisHour: number;     // distinct non-urgent Nudges already sent this clock hour
  inQuietHours: boolean;         // Req 13.4
  focusActive: boolean;          // Req 13.5 focus / screen-share suppression
  nudges: readonly SchedNudge[];
}

export interface Decision {
  id: string;
  deliver: boolean;
  reason: WithholdReason | null; // null iff deliver === true
}

export interface ScheduleResult {
  decisions: Decision[];  // one per input Nudge, in input order
  delivered: string[];    // delivered ids in descending Nudge_Rank (Req 13.3)
}

// Req 13.6: a non-snoozed Urgent_Nudge bypasses Quiet_Hours, focus suppression,
// and the hourly throttle. Snooze is the user's own deferral, so it still holds.
export function scheduleNudges(input: ScheduleInput): ScheduleResult {
  const { now, hourlyMax, deliveredThisHour, inQuietHours, focusActive, nudges } = input;
  const slots = Math.max(0, hourlyMax - deliveredThisHour);

  const decided = new Map<string, Decision>();
  const candidates: SchedNudge[] = []; // non-urgent, deliverable, awaiting a slot

  for (const n of nudges) {
    const id = n.attrs.id;
    if (n.snoozedUntil !== null && now < n.snoozedUntil) {
      decided.set(id, { id, deliver: false, reason: "snoozed" });
    } else if (n.attrs.urgent) {
      decided.set(id, { id, deliver: true, reason: null });
    } else if (inQuietHours) {
      decided.set(id, { id, deliver: false, reason: "quiet-hours" });
    } else if (focusActive) {
      decided.set(id, { id, deliver: false, reason: "focus" });
    } else {
      candidates.push(n);
    }
  }

  // Fill the remaining hourly slots with the highest-ranked candidates.
  const ranked = [...candidates].sort((a, b) => nudgeRankCmp(a.attrs, b.attrs));
  ranked.forEach((n, i) => {
    const id = n.attrs.id;
    decided.set(id, i < slots
      ? { id, deliver: true, reason: null }
      : { id, deliver: false, reason: "throttled" });
  });

  const decisions = nudges.map((n) => decided.get(n.attrs.id)!);
  const delivered = nudges
    .filter((n) => decided.get(n.attrs.id)!.deliver)
    .map((n) => n.attrs)
    .sort(nudgeRankCmp)
    .map((a) => a.id);

  return { decisions, delivered };
}

// Quiet_Hours or any wrapping daily window. minuteOfDay, start, end in [0,1440).
// An empty window (start === end) is never active; otherwise start is inclusive
// and end exclusive, wrapping past midnight when start > end.
export function inQuietWindow(minuteOfDay: number, startMin: number, endMin: number): boolean {
  if (startMin === endMin) return false;
  return startMin < endMin
    ? minuteOfDay >= startMin && minuteOfDay < endMin
    : minuteOfDay >= startMin || minuteOfDay < endMin;
}

// Req 13.7: count each non-urgent Nudge once per clock hour. Given the (id, time)
// of past deliveries, how many DISTINCT Nudges fell in now's local clock hour.
export function throttleUsedThisHour(
    deliveries: readonly { id: string; atMs: number }[],
    nowMs: number, tzOffsetMin: number): number {
  const bucket = (ms: number) => Math.floor((ms + tzOffsetMin * 60000) / 3600000);
  const h = bucket(nowMs);
  const ids = new Set<string>();
  for (const d of deliveries) if (bucket(d.atMs) === h) ids.add(d.id);
  return ids.size;
}