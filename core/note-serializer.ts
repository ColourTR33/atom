// Note_Serializer (atom-core task 3.2; Req 6.9-6.15; Properties 1-5).
// Canonical frontmatter (4 keys, fixed order, projector_code quoted) + a body of
// fixed sections delimited by unique machine markers. parse is the exact inverse of
// serialize; body text under each marker is held verbatim, unmapped text -> free_text.

export interface Decision { text: string; ts: string; }
export interface ActionItem { text: string; ts: string; owner: string; due: string | null; confirm: boolean; }
export interface MeetingNote {
  clientSlug: string; projectorCode: string; meetingDate: string; calendarEventId: string;
  summary: string; partial: boolean;
  decisions: Decision[]; actions: ActionItem[]; freeText: string;
}

export class SerializerError extends Error {
  readonly line: number;
  constructor(line: number, message: string) {
    super(message); this.name = "SerializerError"; this.line = line;
  }
}

const q = (s: string): string => '"' + s + '"'; // frontmatter/attr values are simple scalars

export function serializeNote(n: MeetingNote): string {
  const out: string[] = [
    "---",
    "client_slug: " + q(n.clientSlug),
    "projector_code: " + q(n.projectorCode),
    "meeting_date: " + n.meetingDate,
    "calendar_event_id: " + q(n.calendarEventId),
    "---",
    "<!--atom:summary-->",
    n.summary,
    '<!--atom:partial v="' + (n.partial ? 1 : 0) + '"-->',
  ];
  for (const d of n.decisions) out.push('<!--atom:decision ts="' + d.ts + '"-->', d.text);
  for (const a of n.actions) {
    out.push('<!--atom:action ts="' + a.ts + '" owner="' + a.owner + '" due="' + (a.due ?? "")
      + '" hasdue="' + (a.due === null ? 0 : 1) + '" confirm="' + (a.confirm ? 1 : 0) + '"-->', a.text);
  }
  out.push("<!--atom:free-->", n.freeText);
  return out.join("\n");
}

type Marker =
  | { kind: "summary" | "free" }
  | { kind: "partial"; v: boolean }
  | { kind: "decision"; ts: string }
  | { kind: "action"; ts: string; owner: string; due: string; hasdue: boolean; confirm: boolean };

function matchMarker(line: string): Marker | null {
  if (line === "<!--atom:summary-->") return { kind: "summary" };
  if (line === "<!--atom:free-->") return { kind: "free" };
  let m: RegExpExecArray | null;
  if ((m = /^<!--atom:partial v="([01])"-->$/.exec(line))) return { kind: "partial", v: m[1] === "1" };
  if ((m = /^<!--atom:decision ts="([^"]*)"-->$/.exec(line))) return { kind: "decision", ts: m[1] };
  if ((m = /^<!--atom:action ts="([^"]*)" owner="([^"]*)" due="([^"]*)" hasdue="([01])" confirm="([01])"-->$/.exec(line))) {
    return { kind: "action", ts: m[1], owner: m[2], due: m[3], hasdue: m[4] === "1", confirm: m[5] === "1" };
  }
  return null;
}

function parseFrontmatter(lines: string[]): Pick<MeetingNote, "clientSlug" | "projectorCode" | "meetingDate" | "calendarEventId"> {
  if (lines[0] !== "---") throw new SerializerError(1, 'expected frontmatter delimiter "---"');
  const cs = /^client_slug: "([^"]*)"$/.exec(lines[1] ?? "");
  if (!cs) throw new SerializerError(2, "expected client_slug as a quoted string");
  const pc = /^projector_code: "([^"]*)"$/.exec(lines[2] ?? "");
  if (!pc) throw new SerializerError(3, "expected projector_code as a quoted string");
  const md = /^meeting_date: (\d{4}-\d{2}-\d{2})$/.exec(lines[3] ?? "");
  if (!md) throw new SerializerError(4, "expected meeting_date as an unquoted YYYY-MM-DD date");
  const ce = /^calendar_event_id: "([^"]*)"$/.exec(lines[4] ?? "");
  if (!ce) throw new SerializerError(5, "expected calendar_event_id as a quoted string");
  if (lines[5] !== "---") throw new SerializerError(6, 'expected frontmatter delimiter "---"');
  return { clientSlug: cs[1], projectorCode: pc[1], meetingDate: md[1], calendarEventId: ce[1] };
}

export function parseNote(md: string, _file = "note.md"): MeetingNote {
  const lines = md.split("\n");
  const fm = parseFrontmatter(lines);
  let summary = "", partial = false;
  const decisions: Decision[] = [];
  const actions: ActionItem[] = [];
  const freeParts: string[] = [];
  let curKind: string = "pre";
  let curMarker: Marker | null = null;
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join("\n");
    if (curKind === "summary") summary = text;
    else if (curKind === "decision" && curMarker && curMarker.kind === "decision") decisions.push({ ts: curMarker.ts, text });
    else if (curKind === "action" && curMarker && curMarker.kind === "action") {
      actions.push({ ts: curMarker.ts, owner: curMarker.owner, due: curMarker.hasdue ? curMarker.due : null, confirm: curMarker.confirm, text });
    } else if (text !== "") freeParts.push(text); // pre / free / stray -> free_text verbatim
    buf = [];
  };
  for (const line of lines.slice(6)) {
    const mk = matchMarker(line);
    if (mk) {
      flush();
      curKind = mk.kind;
      curMarker = mk;
      if (mk.kind === "partial") partial = mk.v;
    } else {
      buf.push(line);
    }
  }
  flush();
  return { ...fm, summary, partial, decisions, actions, freeText: freeParts.join("\n") };
}