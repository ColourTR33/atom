import test from "node:test";
import assert from "node:assert/strict";
import { resolveConflict, isReinstatementBlocked, applyChanges, type Change } from "./sync.ts";
import { forAll, int, bool, type Rng } from "./_prop.ts";

function shuffle<T>(r: Rng, xs: readonly T[]): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = int(r, 0, i); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function genChanges(r: Rng): Change[] {
  const devs = shuffle(r, ["d0", "d1", "d2", "d3", "d4", "d5"]).slice(0, int(r, 1, 6));
  return devs.map((deviceId, i) => ({
    itemId: "item", correctedTs: int(r, 0, 5), deviceId, value: i,
    reinstatesConfirmedDeletion: bool(r, 0.2), wouldHoldRevokedApproval: bool(r, 0.2),
  }));
}

test("Property 16: resolveConflict is independent of arrival order (400)", () => {
  forAll(400, 16, (r) => {
    const changes = genChanges(r);
    return { changes, perms: [shuffle(r, changes), shuffle(r, changes), shuffle(r, changes)] };
  }, ({ changes, perms }) => {
    const w = resolveConflict(changes);
    for (const pm of perms) assert.deepEqual(resolveConflict(pm), w);
  });
});

test("Property 17: blocked changes are detected and never applied (400)", () => {
  forAll(400, 17, genChanges, (changes) => {
    for (const c of changes) {
      assert.equal(isReinstatementBlocked(c), c.reinstatesConfirmedDeletion === true || c.wouldHoldRevokedApproval === true);
    }
    const applied = applyChanges(changes);
    if (applied) assert.ok(!isReinstatementBlocked(applied));
  });
});