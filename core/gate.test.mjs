import { test } from "node:test";
import assert from "node:assert/strict";
import { AuditLog, ReviewQueue } from "./gate.mjs";

function fresh() {
  const audit = new AuditLog();
  let sink = 0;
  const q = new ReviewQueue(audit, () => { sink++; });
  return { audit, q, sinks: () => sink };
}

// ---- example tests (the invariant, read as plain scenarios) ----

test("no effect without an approval", () => {
  const { q, audit, sinks } = fresh();
  const id = q.createItem("reply", "hello");
  const r = q.performEffect(id, q.currentVersion(id));
  assert.equal(r.status, "blocked");
  assert.equal(sinks(), 0);
  assert.equal(audit.where("effect").length, 0);
});

test("approve the current version, then exactly one effect fires", () => {
  const { q, sinks, audit } = fresh();
  const id = q.createItem("reply", "hello");
  q.approve(id, q.currentVersion(id));
  assert.equal(q.performEffect(id, q.currentVersion(id)).status, "performed");
  assert.equal(sinks(), 1);
  assert.equal(audit.where("effect").length, 1);
});

test("an edit revokes the approval (Req 11.11 / 12.7)", () => {
  const { q, sinks } = fresh();
  const id = q.createItem("reply", "hello");
  const v1 = q.currentVersion(id);
  q.approve(id, v1);
  q.edit(id, "hello, revised");
  // the old version is no longer approved, and neither is the new one
  assert.equal(q.performEffect(id, v1).status, "blocked");
  assert.equal(q.performEffect(id, q.currentVersion(id)).status, "blocked");
  assert.equal(sinks(), 0);
});

test("approving v2 does not authorise v1, and vice versa", () => {
  const { q } = fresh();
  const id = q.createItem("reply", "a");
  const v1 = q.currentVersion(id);
  const v2 = q.edit(id, "b");
  q.approve(id, v2);
  assert.equal(q.performEffect(id, v1).status, "blocked");
  assert.equal(q.performEffect(id, v2).status, "performed");
});

test("a replayed effect fires at most once (Property 19)", () => {
  const { q, sinks, audit } = fresh();
  const id = q.createItem("timesheet", { hours: 7.5 });
  q.approve(id, q.currentVersion(id));
  const v = q.currentVersion(id);
  const results = [q.performEffect(id, v), q.performEffect(id, v), q.performEffect(id, v)];
  assert.deepEqual(results.map((r) => r.status), ["performed", "duplicate", "duplicate"]);
  assert.equal(sinks(), 1);
  assert.equal(audit.where("effect").length, 1);
});

test("discard revokes any approval", () => {
  const { q, sinks } = fresh();
  const id = q.createItem("expense", 42);
  const v = q.currentVersion(id);
  q.approve(id, v);
  q.discard(id);
  assert.equal(q.performEffect(id, v).status, "blocked");
  assert.equal(sinks(), 0);
});

test("the audit log is append-only and its entries are frozen (Req 12.16)", () => {
  const { q, audit } = fresh();
  const id = q.createItem("reply", "x");
  const before = audit.length;
  q.approve(id, q.currentVersion(id));
  assert.equal(audit.length, before + 1);
  assert.throws(() => { audit.entries[0].op = "tamper"; });
});

// ---- property-based tests (seeded random op sequences) ----

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Run one random sequence of operations against the gate, checking the
// binding invariant after every step, and return the audit + sink count.
function randomRun(seed) {
  const rnd = mulberry32(seed);
  const audit = new AuditLog();
  let sink = 0;
  const q = new ReviewQueue(audit, () => { sink++; });
  const items = [];
  const steps = 6 + Math.floor(rnd() * 44);
  for (let s = 0; s < steps; s++) {
    if (items.length === 0 || rnd() < 0.18) {
      const id = q.createItem("draft", { s });
      items.push({ id, versions: [q.currentVersion(id)] });
    } else {
      const it = items[Math.floor(rnd() * items.length)];
      const pick = rnd();
      if (pick < 0.25) it.versions.push(q.edit(it.id, { s }));
      else if (pick < 0.5) { try { q.approve(it.id, q.currentVersion(it.id)); } catch { /* stale */ } }
      else if (pick < 0.82) q.performEffect(it.id, it.versions[Math.floor(rnd() * it.versions.length)]);
      else if (rnd() < 0.25) q.discard(it.id);
      else q.performEffect(it.id, q.currentVersion(it.id));
      // Binding invariant: a live approval is always bound to the current version.
      const ap = q.approvalFor(it.id);
      if (ap) assert.equal(ap.versionId, q.currentVersion(it.id));
    }
  }
  return { audit, sink };
}

test("Property 18: every effect traces to an approval bound to that exact version, un-revoked", () => {
  for (let seed = 1; seed <= 600; seed++) {
    const { audit } = randomRun(seed);
    const entries = audit.entries;
    const approveBy = new Map(audit.where("approve").map((a) => [a.approvalId, a]));
    for (const e of audit.where("effect")) {
      const a = approveBy.get(e.approvalId);
      assert.ok(a, `effect ${e.approvalId} has no approval (seed ${seed})`);
      assert.equal(a.itemId, e.itemId);
      assert.equal(a.versionId, e.versionId);
      // No edit/discard on this item between the approval and the effect.
      for (const mid of entries) {
        if (mid.seq > a.seq && mid.seq < e.seq && mid.itemId === e.itemId
            && (mid.op === "edit" || mid.op === "discard")) {
          assert.fail(`effect fired after a revoking ${mid.op} (seed ${seed})`);
        }
      }
    }
  }
});

test("Property 19: each approval produces at most one effect, matching the sink", () => {
  for (let seed = 1; seed <= 600; seed++) {
    const { audit, sink } = randomRun(seed);
    const effects = audit.where("effect");
    const ids = new Set(effects.map((e) => e.approvalId));
    assert.equal(ids.size, effects.length, `duplicate effect for an approval (seed ${seed})`);
    assert.equal(sink, effects.length, `sink count != effect entries (seed ${seed})`);
  }
});

test("the audit sequence numbers are dense and strictly increasing", () => {
  const { audit } = randomRun(12345);
  audit.entries.forEach((e, i) => assert.equal(e.seq, i));
});