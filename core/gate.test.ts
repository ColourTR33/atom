import test from "node:test";
import assert from "node:assert/strict";
import { Gate } from "./gate.ts";
import { forAll, int, pick, type Rng } from "./_prop.ts";

test("gate: approve authorizes; edit revokes; stale approve rejected", () => {
  const g = new Gate();
  const v1 = g.createDraft("d1", "hi", "devA", 1);
  assert.equal(g.authorizeEffect("d1", v1), false);
  assert.equal(g.approve("d1", v1, "FinalSubmit", "devA", 2), true);
  assert.equal(g.authorizeEffect("d1", v1), true);
  const v2 = g.edit("d1", "hi2", "devA", 3);
  assert.equal(g.authorizeEffect("d1", v1), false);
  assert.equal(g.authorizeEffect("d1", v2), false);
  assert.equal(g.approve("d1", v1, "FinalSubmit", "devA", 4), false);
});

// Property 18: effect authorized iff an Approval is bound to exactly that Draft_Version.
test("Property 18: approval gate binds effects to one Draft_Version (250 runs)", () => {
  forAll(250, 18, (r) => r, (r: Rng) => {
    const g = new Gate();
    const drafts = ["d1", "d2"];
    const curVer: Record<string, string> = {};
    const approvedVer: Record<string, string | null> = {};
    for (const d of drafts) { curVer[d] = g.createDraft(d, "c", "dev", 0); approvedVer[d] = null; }
    const ops = int(r, 10, 40);
    for (let t = 1; t <= ops; t++) {
      const d = pick(r, drafts);
      const op = int(r, 0, 3);
      if (op === 0) { curVer[d] = g.edit(d, "c" + t, "dev", t); approvedVer[d] = null; }
      else if (op === 1) { assert.equal(g.approve(d, curVer[d], "SaveAsDraft", "dev", t), true); approvedVer[d] = curVer[d]; }
      else if (op === 2) {
        const ver = pick(r, [curVer[d], "d1:v999", approvedVer[d] ?? "none"]);
        assert.equal(g.approve(d, ver, "SaveAsDraft", "dev", t), ver === curVer[d]);
        if (ver === curVer[d]) approvedVer[d] = curVer[d];
      } else {
        const ver = pick(r, [curVer[d], "d1:v999", approvedVer[d] ?? "none"]);
        assert.equal(g.authorizeEffect(d, ver), approvedVer[d] !== null && approvedVer[d] === ver);
        const res = g.giveEffect("k" + t, d, ver, "send", "dev", t);
        assert.equal(res === "done", approvedVer[d] !== null && approvedVer[d] === ver);
      }
    }
  });
});

// Property 19: a queued action gives effect at most once.
test("Property 19: at-most-once effect of queued actions (250 runs)", () => {
  forAll(250, 19, (r) => r, (r: Rng) => {
    const g = new Gate();
    const v = g.createDraft("d", "c", "dev", 0);
    g.approve("d", v, "FinalSubmit", "dev", 1);
    const keys = ["k1", "k2", "k3"];
    const done: Record<string, number> = { k1: 0, k2: 0, k3: 0 };
    const ops = int(r, 5, 30);
    for (let i = 0; i < ops; i++) {
      const key = pick(r, keys);
      if (g.giveEffect(key, "d", v, "send", "dev", 10 + i) === "done") done[key]++;
    }
    for (const k of keys) assert.ok(done[k] <= 1);
    const effectEntries = g.auditLog().filter((e) => e.action === "effect").length;
    assert.equal(effectEntries, keys.filter((k) => done[k] === 1).length);
  });
});

test("gate: discard revokes approval, blocks effects, records one Audit entry", () => {
  const g = new Gate();
  const v = g.createDraft("d", "hi", "devA", 1);
  assert.equal(g.approve("d", v, "FinalSubmit", "devA", 2), true);
  assert.equal(g.authorizeEffect("d", v), true);
  assert.equal(g.discard("d", "devA", 3), true);
  assert.equal(g.authorizeEffect("d", v), false);
  assert.equal(g.giveEffect("k", "d", v, "send", "devA", 4), "blocked");
  assert.equal(g.approve("d", v, "FinalSubmit", "devA", 5), false);
  assert.equal(g.discard("missing", "devA", 6), false);
  assert.equal(g.auditLog().filter((e) => e.action === "discard").length, 1);
});
