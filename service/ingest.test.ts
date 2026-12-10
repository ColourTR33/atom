import test from "node:test";
import assert from "node:assert/strict";
import { makeTestPki, opensslAvailable } from "./certs.ts";
import { startService } from "./mtls.ts";
import { makeClient } from "./client.ts";
import { ingestMeetingNote } from "./ingest.ts";

const skip = opensslAvailable() ? false : "openssl not available";

const SAMPLE_NOTE = [
  "---",
  'client_slug: ""',
  'projector_code: ""',
  "meeting_date: 2024-05-01",
  'calendar_event_id: ""',
  "---",
  "<!--atom:summary-->",
  "Budget review scheduled for Tuesday.",
  '<!--atom:partial v="0"-->',
  "<!--atom:free-->",
].join("\n");

test("ingest: a produced Meeting_Note lands in the Review_Queue awaiting approval", { skip }, async () => {
  const pki = makeTestPki();
  const svc = await startService({ key: pki.server.key, cert: pki.server.cert, ca: pki.caCert });
  try {
    const call = makeClient({
      host: "127.0.0.1", port: svc.port, ca: pki.caCert,
      key: pki.devA.key, cert: pki.devA.cert,
    });

    const r = await ingestMeetingNote(call, "note-2024-05-01", SAMPLE_NOTE, 1);
    assert.equal(r.status, 200);

    const list = await call({ kind: "list" });
    const item = list.body.items.find((i: { draftId: string }) => i.draftId === "note-2024-05-01");
    assert.ok(item, "note should be queued");
    assert.equal(item.type, "meetingNote");
    assert.equal(item.approved, false);
    assert.equal(item.discarded, false);
    assert.equal(svc.service.sink.length, 0); // nothing sent until the user approves
  } finally {
    await svc.close();
    pki.cleanup();
  }
});