import test from "node:test";
import assert from "node:assert/strict";
import { mergeActions, type ActionEntry } from "./action-tracker.ts";
import { forAll, int, bool, type Rng } from "./_prop.ts";

const pool = ["a", "b", "c", "d", "e", "f", "g", "h"];
const pickIds = (r: Rng, n: number): string[] => {
  const s = new Set<string>();
  while (s.size < n) s.add(pool[int(r, 0, pool.length - 1)]);
  return [...s];
};
const gen = (r: Rng) => ({
  onDisk: pickIds(r, int(r, 0, 5)).map((id) => ({ id, done: bool(r), text: "t" + int(r, 0, 9) } as ActionEntry)),
  incoming: pickIds(r, int(r, 0, 6)).map((id) => ({ id, text: "n" + int(r, 0, 9) })),
  knownIds: pickIds(r, int(r, 0, 6)),
});

test("Property 20: merge preserves edits/deletions, appends only new ids (500)", () => {
  forAll(500, 20, gen, ({ onDisk, incoming, knownIds }) => {
    const res = mergeActions(onDisk, incoming, knownIds);
    onDisk.forEach((e, i) => assert.deepEqual(res.entries[i], e));         // preserved, in order
    const onDiskIds = new Set(onDisk.map((e) => e.id));
    const known = new Set(knownIds);
    const appended = res.entries.slice(onDisk.length);
    for (const e of appended) {
      assert.ok(!onDiskIds.has(e.id));
      assert.ok(!known.has(e.id), "re-added deleted/known id " + e.id);
      assert.equal(e.done, false);
    }
    const newInc = [...new Set(incoming.map((i) => i.id))].filter((id) => !onDiskIds.has(id) && !known.has(id));
    for (const id of newInc) assert.ok(res.entries.some((e) => e.id === id), "missing new " + id);
    const ids = res.entries.map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length, "no duplicates");
  });
});