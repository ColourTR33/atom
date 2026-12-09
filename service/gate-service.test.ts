import test from "node:test";
import assert from "node:assert/strict";
import { GateService } from "./gate-service.ts";
import type { EffectKind } from "../core/gate.ts";
import { forAll, int, pick, bool } from "../core/_prop.ts";
import type { Rng } from "../core/_prop.ts";

const DEV = "device-X";
const DRAFTS = ["d0", "d1", "d2"];
const KEYS = ["k0", "k1", "k2", "k3"];
const EFFECTS: EffectKind[] = ["send", "navigatorJob", "kiroWrite"];

test("scenario: approve binds one version; edit revokes; a key fires at most once", () => {
  const s = new GateService();
  const c = s.handle({ kind: "createDraft", draftId: "d", content: "a", utc: 1 }, DEV);
  assert.ok(c.ok && c.kind === "createDraft");
  const v1 = c.ok && c.kind === "createDraft" ? c.versionId : "";

  const blocked = s.handle({ kind: "requestEffect", key: "k", draftId: "d", versionId: v1, effect: "send", utc: 2 }, DEV);
  assert.ok(blocked.ok && blocked.kind === "requestEffect" && blocked.result === "blocked");
  assert.equal(s.sink.length, 0);

  s.handle({ kind: "approve", draftId: "d", versionId: v1, mode: "FinalSubmit", utc: 3 }, DEV);
  const done = s.handle({ kind: "requestEffect", key: "k", draftId: "d", versionId: v1, effect: "send", utc: 4 }, DEV);
  assert.ok(done.ok && done.kind === "requestEffect" && done.result === "done");
  const again = s.handle({ kind: "requestEffect", key: "k", draftId: "d", versionId: v1, effect: "send", utc: 5 }, DEV);
  assert.ok(again.ok && again.kind === "requestEffect" && again.result === "already");
  assert.equal(s.sink.length, 1);

  const e = s.handle({ kind: "edit", draftId: "d", content: "b", utc: 6 }, DEV);
  const v2 = e.ok && e.kind === "edit" ? e.versionId : "";
  assert.notEqual(v2, v1);
  const blocked2 = s.handle({ kind: "requestEffect", key: "k2", draftId: "d", versionId: v1, effect: "send", utc: 7 }, DEV);
  assert.ok(blocked2.ok && blocked2.kind === "requestEffect" && blocked2.result === "blocked");
  assert.equal(s.sink.length, 1);
});

interface Op { op: string; d: string; key: string; effect: EffectKind; stale: boolean; verIdx: number; }

test("Property 18/19 through the service: bind-to-one-version, at-most-once (150 cases)", () => {
  forAll(150, 1801, (r: Rng): Op[] => {
    const steps = int(r, 5, 40);
    const ops: Op[] = [];
    for (let i = 0; i < steps; i++) {
      ops.push({
        op: pick(r, ["create", "edit", "approve", "effect", "effect"]),
        d: pick(r, DRAFTS),
        key: pick(r, KEYS),
        effect: pick(r, EFFECTS),
        stale: bool(r, 0.3),
        verIdx: int(r, 0, 5),
      });
    }
    return ops;
  }, (ops: Op[]) => {
    const s = new GateService();
    const created = new Set<string>();
    const current = new Map<string, string>();
    const approved = new Map<string, string>();
    const vers = new Map<string, string[]>();
    const consumed = new Set<string>();
    let sink = 0;

    const addVer = (d: string, v: string) => {
      current.set(d, v);
      const list = vers.get(d) ?? [];
      list.push(v);
      vers.set(d, list);
    };

    for (const o of ops) {
      if (o.op === "create") {
        if (created.has(o.d)) continue;
        const res = s.handle({ kind: "createDraft", draftId: o.d, content: "c", utc: 1 }, DEV);
        assert.ok(res.ok && res.kind === "createDraft");
        if (res.ok && res.kind === "createDraft") addVer(o.d, res.versionId);
        created.add(o.d);
        approved.delete(o.d);
      } else if (o.op === "edit") {
        if (!created.has(o.d)) continue;
        const res = s.handle({ kind: "edit", draftId: o.d, content: "c", utc: 1 }, DEV);
        assert.ok(res.ok && res.kind === "edit");
        if (res.ok && res.kind === "edit") addVer(o.d, res.versionId);
        approved.delete(o.d);
      } else if (o.op === "approve") {
        if (!created.has(o.d)) continue;
        const v = current.get(o.d)!;
        const res = s.handle({ kind: "approve", draftId: o.d, versionId: v, mode: "FinalSubmit", utc: 1 }, DEV);
        assert.ok(res.ok);
        approved.set(o.d, v);
      } else {
        if (!created.has(o.d)) continue;
        const list = vers.get(o.d)!;
        const v = o.stale ? list[o.verIdx % list.length] : current.get(o.d)!;
        const res = s.handle({ kind: "requestEffect", key: o.key, draftId: o.d, versionId: v, effect: o.effect, utc: 1 }, DEV);
        assert.ok(res.ok && res.kind === "requestEffect");
        const result = res.ok && res.kind === "requestEffect" ? res.result : "";
        const authorized = approved.get(o.d) === v;
        if (consumed.has(o.key)) {
          assert.equal(result, "already");
        } else if (authorized) {
          assert.equal(result, "done");
          consumed.add(o.key);
          sink += 1;
        } else {
          assert.equal(result, "blocked");
        }
        assert.equal(s.sink.length, sink);
      }
    }
    const effects = s.auditLog().filter((e) => e.action === "effect");
    assert.equal(effects.length, sink);
  });
});