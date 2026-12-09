import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PersistentGateService } from "./persistent-service.ts";
import { forAll, int, pick, bool } from "../core/_prop.ts";
import type { Rng } from "../core/_prop.ts";

const DEV = "device-X";
function tmpJournal(): string {
  return join(mkdtempSync(join(tmpdir(), "atom-journal-")), "journal.jsonl");
}

test("persistence: state survives a restart rebuilt from the journal", () => {
  const path = tmpJournal();
  let s = new PersistentGateService(path);
  const c = s.handle({ kind: "createDraft", draftId: "d1", content: "a", utc: 1, type: "reply" }, DEV);
  const vid = c.ok && c.kind === "createDraft" ? c.versionId : "";
  s.handle({ kind: "approve", draftId: "d1", versionId: vid, mode: "FinalSubmit", utc: 2 }, DEV);
  const eff = s.handle({ kind: "requestEffect", key: "k1", draftId: "d1", versionId: vid, effect: "send", utc: 3 }, DEV);
  assert.ok(eff.ok && eff.kind === "requestEffect" && eff.result === "done");
  assert.equal(s.sink.length, 1);
  const auditBefore = s.auditLog().length;
  const queueBefore = s.queue();

  s = new PersistentGateService(path); // restart from the same journal
  assert.equal(s.sink.length, 1);
  assert.equal(s.auditLog().length, auditBefore);
  assert.deepEqual(s.queue(), queueBefore);

  const resend = s.handle({ kind: "requestEffect", key: "k1", draftId: "d1", versionId: vid, effect: "send", utc: 4 }, DEV);
  assert.ok(resend.ok && resend.kind === "requestEffect" && resend.result === "already");
  assert.equal(s.sink.length, 1);
  rmSync(path, { force: true });
});

test("Review_Queue: discard blocks effects and shows in the list", () => {
  const path = tmpJournal();
  const s = new PersistentGateService(path);
  const c = s.handle({ kind: "createDraft", draftId: "d1", content: "a", utc: 1 }, DEV);
  const vid = c.ok && c.kind === "createDraft" ? c.versionId : "";
  s.handle({ kind: "approve", draftId: "d1", versionId: vid, mode: "FinalSubmit", utc: 2 }, DEV);
  s.handle({ kind: "discard", draftId: "d1", utc: 3 }, DEV);
  const eff = s.handle({ kind: "requestEffect", key: "k", draftId: "d1", versionId: vid, effect: "send", utc: 4 }, DEV);
  assert.ok(eff.ok && eff.kind === "requestEffect" && eff.result === "blocked");
  assert.equal(s.sink.length, 0);
  const item = s.queue().find((q) => q.draftId === "d1");
  assert.ok(item && item.discarded === true && item.approved === false);
  rmSync(path, { force: true });
});

interface Step { op: string; key: string; resend: boolean; }

test("Property 19 hardened: at-most-once across restarts and re-sends (120 cases)", () => {
  forAll(120, 1913, (r: Rng): Step[] => {
    const steps = int(r, 6, 30);
    const plan: Step[] = [];
    for (let i = 0; i < steps; i++) {
      plan.push({ op: pick(r, ["create", "approve", "effect", "effect", "restart"]), key: pick(r, ["k0", "k1", "k2"]), resend: bool(r, 0.4) });
    }
    return plan;
  }, (plan: Step[]) => {
    const path = tmpJournal();
    try {
      let s = new PersistentGateService(path);
      let created = false;
      let approved = false;
      let vid = "";
      const consumed = new Set<string>();
      let sink = 0;
      for (const step of plan) {
        if (step.op === "restart") {
          s = new PersistentGateService(path);
          assert.equal(s.sink.length, sink);
          continue;
        }
        if (step.op === "create") {
          if (created) continue;
          const c = s.handle({ kind: "createDraft", draftId: "d", content: "a", utc: 1 }, DEV);
          vid = c.ok && c.kind === "createDraft" ? c.versionId : "";
          created = true;
          approved = false;
        } else if (step.op === "approve") {
          if (!created) continue;
          s.handle({ kind: "approve", draftId: "d", versionId: vid, mode: "FinalSubmit", utc: 1 }, DEV);
          approved = true;
        } else {
          if (!created) continue;
          const sends = step.resend ? 2 : 1;
          for (let j = 0; j < sends; j++) {
            const res = s.handle({ kind: "requestEffect", key: step.key, draftId: "d", versionId: vid, effect: "send", utc: 1 }, DEV);
            const result = res.ok && res.kind === "requestEffect" ? res.result : "err";
            if (consumed.has(step.key)) {
              assert.equal(result, "already");
            } else if (approved) {
              assert.equal(result, "done");
              consumed.add(step.key);
              sink += 1;
            } else {
              assert.equal(result, "blocked");
            }
            assert.equal(s.sink.length, sink);
          }
        }
      }
      const effects = s.auditLog().filter((e) => e.action === "effect").length;
      assert.equal(effects, sink);
      assert.equal(consumed.size, sink);
    } finally {
      rmSync(path, { force: true });
    }
  });
});