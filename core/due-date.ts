// Due-date resolver + calendar-linkage selector (atom-core task 3.22; Req 6.6/6.7/6.16;
// Properties 23, 24). Pure: resolves against the meeting date, never the generation date.

export type ParsedExpr =
  | { kind: "none" }                        // no date expression
  | { kind: "ambiguous" }                   // resolves to more than one date
  | { kind: "absolute"; date: string }      // YYYY-MM-DD
  | { kind: "offsetDays"; days: number }    // offset from the meeting date
  | { kind: "weekday"; weekday: number };   // 0=Sun..6=Sat; first such day AFTER the meeting date

export interface DueDate { date: string | null; flagged: boolean; }

const DAY = 86_400_000;
const toUTC = (date: string): number => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUTC = (ms: number): string => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return d.getUTCFullYear() + "-" + p(d.getUTCMonth() + 1) + "-" + p(d.getUTCDate());
};

export function resolveDueDate(meetingDate: string, _homeTz: string, expr: ParsedExpr): DueDate {
  switch (expr.kind) {
    case "none":
    case "ambiguous":
      return { date: null, flagged: true };            // Req 6.7: unset + confirm
    case "absolute":
      return { date: expr.date, flagged: false };
    case "offsetDays":
      return { date: fromUTC(toUTC(meetingDate) + expr.days * DAY), flagged: false };
    case "weekday": {
      const bw = new Date(toUTC(meetingDate)).getUTCDay();
      let delta = (expr.weekday - bw + 7) % 7;
      if (delta === 0) delta = 7;                        // first strictly AFTER the meeting date
      return { date: fromUTC(toUTC(meetingDate) + delta * DAY), flagged: false };
    }
  }
}

export interface Occurrence { start: number; end: number; id: string; } // epoch ms

// Req 6.16: link to the occurrence of greatest overlap; tie -> earlier start, then id char order.
export function selectLinkedOccurrence(
    capStart: number, capEnd: number, candidates: readonly Occurrence[]): string | null {
  let best: { overlap: number; start: number; id: string } | null = null;
  for (const c of candidates) {
    const overlap = Math.min(capEnd, c.end) - Math.max(capStart, c.start);
    if (overlap <= 0) continue;
    const cand = { overlap, start: c.start, id: c.id };
    if (best === null
        || cand.overlap > best.overlap
        || (cand.overlap === best.overlap && cand.start < best.start)
        || (cand.overlap === best.overlap && cand.start === best.start && cand.id < best.id)) {
      best = cand;
    }
  }
  return best ? best.id : null;
}