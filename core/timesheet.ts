// Timesheet math (atom-core task 3.10; Req 7.4/7.7/7.8; Properties 10, 11, 12).

// Round one Timecard_Line from its summed unrounded minutes to the nearest multiple
// of the increment (in hours), ties going up. Returns hours.
export function roundLineHours(unroundedMinutes: number, incrementHours: number): number {
  const incMin = incrementHours * 60;
  const multiples = Math.floor(unroundedMinutes / incMin + 0.5 + 1e-9); // half up
  return (multiples * incMin) / 60;
}

export function dayTotal(roundedLineHours: readonly number[]): number {
  return roundedLineHours.reduce((a, b) => a + b, 0);
}

export interface OverlapEvent { start: number; id: string; }

// Equal whole-minute split of an interval among k events; the first `rem` events in
// ascending (start, id) order get one extra minute so the shares sum to the interval.
export function splitOverlap(intervalMinutes: number, events: readonly OverlapEvent[]): number[] {
  const k = events.length;
  const shares = new Array<number>(k).fill(0);
  if (k === 0) return shares;
  const base = Math.floor(intervalMinutes / k);
  const rem = intervalMinutes - base * k;
  const order = events.map((_, i) => i).sort((x, y) =>
    events[x].start !== events[y].start
      ? events[x].start - events[y].start
      : events[x].id < events[y].id ? -1 : events[x].id > events[y].id ? 1 : 0);
  for (let r = 0; r < k; r++) shares[order[r]] = base + (r < rem ? 1 : 0);
  return shares;
}

export interface TimedEvent { start: number; end: number; id: string; } // minutes

// Attribute each covered minute to exactly one event-share by sweeping atomic intervals
// and splitting each via splitOverlap. Guarantees minute-disjoint attribution (Property 12).
export function attributeMinutes(events: readonly TimedEvent[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const e of events) if (!result.has(e.id)) result.set(e.id, 0);
  const pts = Array.from(new Set(events.flatMap((e) => [e.start, e.end]))).sort((a, b) => a - b);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = b - a;
    if (len <= 0) continue;
    const active = events.filter((e) => e.start <= a && e.end >= b);
    if (active.length === 0) continue;
    const shares = splitOverlap(len, active.map((e) => ({ start: e.start, id: e.id })));
    active.forEach((e, idx) => result.set(e.id, (result.get(e.id) ?? 0) + shares[idx]));
  }
  return result;
}