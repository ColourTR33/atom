// Ingest a produced Meeting_Note into the service Review_Queue over mutual TLS
// (closes AI-1 -> BUILD-2). The canonical Meeting_Note markdown from the local
// pipeline becomes an unapproved draft awaiting the user approval; the send /
// Kiro-write effect still only happens later through the server-side gate.

import type { CallResult } from "./client.ts";

export interface IngestResult {
  draftId: string;
  status: number;
}

export async function ingestMeetingNote(
    call: (req: unknown) => Promise<CallResult>,
    draftId: string,
    meetingNoteMarkdown: string,
    utc: number = Date.now()): Promise<IngestResult> {
  const res = await call({
    kind: "createDraft",
    draftId,
    content: meetingNoteMarkdown,
    type: "meetingNote",
    utc,
  });
  return { draftId, status: res.status };
}