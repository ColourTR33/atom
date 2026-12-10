// Bridge: pipeline note JSON -> canonical Meeting_Note markdown via the
// atom-core Note_Serializer (reuses the exact deterministic format + Properties
// 1-5 the service and the shells rely on). Usage: node serialize_note.ts <json>

import { readFileSync } from "node:fs";
import { serializeNote } from "../core/note-serializer.ts";
import type { MeetingNote } from "../core/note-serializer.ts";

interface RawDecision { text: string; ts?: string | number; }
interface RawAction { text: string; ts?: string | number; owner?: string; due?: string | null; confirm?: boolean; }

const path = process.argv[2];
if (!path) {
  process.stderr.write("usage: node serialize_note.ts <note.json>\n");
  process.exit(2);
}

const data = JSON.parse(readFileSync(path, "utf8"));
const meta = data.meta ?? {};
const note = data.note ?? {};

const mn: MeetingNote = {
  clientSlug: meta.clientSlug ?? "",
  projectorCode: meta.projectorCode ?? "",
  meetingDate: meta.meetingDate ?? new Date().toISOString().slice(0, 10),
  calendarEventId: meta.calendarEventId ?? "",
  summary: note.summary ?? "",
  partial: note.partial === true,
  decisions: (note.decisions ?? []).map((d: RawDecision) => ({ text: d.text, ts: String(d.ts ?? "") })),
  actions: (note.actions ?? []).map((a: RawAction) => ({
    text: a.text,
    ts: String(a.ts ?? ""),
    owner: a.owner ?? "",
    due: a.due ?? null,
    confirm: a.confirm !== false,
  })),
  freeText: note.freeText ?? "",
};

process.stdout.write(serializeNote(mn));