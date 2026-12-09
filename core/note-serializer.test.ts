import test from "node:test";
import assert from "node:assert/strict";
import { serializeNote, parseNote, SerializerError, type MeetingNote } from "./note-serializer.ts";
import { forAll, int, pick, bool, type Rng } from "./_prop.ts";

// Body text that may hold markdown/YAML chars and line breaks but never a marker line.
function genText(r: Rng, allowEmpty = true): string {
  const toks = ["decision:", "- item", "# head", "**b**", "`code`", "value: 1", "line", "x", "a b c", "0001234"];
  const n = int(r, allowEmpty ? 0 : 1, 4);
  const parts = Array.from({ length: n }, () => pick(r, toks));
  return parts.map((p, i) => (i > 0 ? (bool(r, 0.4) ? "\n" : " ") : "") + p).join("");
}
const rstr = (r: Rng, chars: string, lo: number, hi: number) => {
  const n = int(r, lo, hi); let s = ""; for (let i = 0; i < n; i++) s += chars[int(r, 0, chars.length - 1)]; return s;
};
const dateStr = (r: Rng) => {
  const pad = (x: number) => String(x).padStart(2, "0");
  return int(r, 2020, 2030) + "-" + pad(int(r, 1, 12)) + "-" + pad(int(r, 1, 28));
};
const genNote = (r: Rng): MeetingNote => ({
  clientSlug: bool(r, 0.2) ? "" : rstr(r, "abcABC0-_", 1, 10),
  projectorCode: bool(r, 0.2) ? "" : rstr(r, "0123456789", 1, 8),
  meetingDate: dateStr(r),
  calendarEventId: bool(r, 0.3) ? "" : rstr(r, "abc0-_@.", 1, 12),
  summary: genText(r),
  partial: bool(r),
  decisions: Array.from({ length: int(r, 0, 3) }, () => ({ text: genText(r, false), ts: int(r, 0, 3600) + "." + int(r, 0, 9) })),
  actions: Array.from({ length: int(r, 0, 3) }, () => ({ text: genText(r, false), ts: int(r, 0, 3600) + "." + int(r, 0, 9), owner: rstr(r, "abcABC _", 1, 8), due: bool(r) ? dateStr(r) : null, confirm: bool(r) })),
  freeText: genText(r),
});

test("Property 1: frontmatter is the 4 keys in order; projector_code quoted, date unquoted (300)", () => {
  forAll(300, 1, genNote, (n) => {
    const l = serializeNote(n).split("\n");
    assert.equal(l[0], "---");
    assert.equal(l[1], 'client_slug: "' + n.clientSlug + '"');
    assert.equal(l[2], 'projector_code: "' + n.projectorCode + '"');
    assert.equal(l[3], "meeting_date: " + n.meetingDate);
    assert.equal(l[4], 'calendar_event_id: "' + n.calendarEventId + '"');
    assert.equal(l[5], "---");
  });
});

test("Property 2: parse(serialize(note)) === note incl projector_code leading zeros (400)", () => {
  forAll(400, 2, genNote, (n) => {
    const round = parseNote(serializeNote(n));
    assert.deepEqual(round, n);
    assert.equal(round.projectorCode, n.projectorCode);
  });
});

test("Property 3: serialize(parse(serialize(note))) is byte-identical to serialize(note) (400)", () => {
  forAll(400, 3, genNote, (n) => {
    const s1 = serializeNote(n);
    assert.equal(serializeNote(parseNote(s1)), s1);
  });
});

test("Property 4: body edits preserved verbatim in free_text; serialize/parse fixpoint (300)", () => {
  forAll(300, 4, genNote, (n) => {
    const edited = serializeNote(n).replace("---\n<!--atom:summary-->", "---\nUSER-EDIT para\nsecond line\n<!--atom:summary-->");
    const parsed = parseNote(edited);
    assert.ok(parsed.freeText.includes("USER-EDIT para"));
    const s = serializeNote(parsed);
    assert.equal(serializeNote(parseNote(s)), s);
    assert.deepEqual(parseNote(s), parsed);
  });
});

test("Property 5: non-conforming frontmatter rejected with the 1-based line", () => {
  const body = "<!--atom:summary-->\n\n<!--atom:partial v=\"0\"-->\n<!--atom:free-->\n";
  const cases: { text: string; line: number }[] = [
    { text: "client_slug: \"x\"\n", line: 1 },
    { text: "---\nprojector_code: \"1\"\n", line: 2 },
    { text: "---\nclient_slug: \"x\"\nprojector_code: 00001234\n", line: 3 },
    { text: "---\nclient_slug: \"x\"\nprojector_code: \"1\"\nmeeting_date: \"2026-01-05\"\n", line: 4 },
    { text: "---\nclient_slug: \"x\"\nprojector_code: \"1\"\nmeeting_date: 2026-01-05\ncalendar_event_id: 5\n", line: 5 },
    { text: "---\nclient_slug: \"x\"\nprojector_code: \"1\"\nmeeting_date: 2026-01-05\ncalendar_event_id: \"e\"\nextra: 1\n", line: 6 },
  ];
  for (const { text, line } of cases) {
    assert.throws(() => parseNote(text + body), (e: unknown) => e instanceof SerializerError && e.line === line, "expected line " + line);
  }
});