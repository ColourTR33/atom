import test from "node:test";
import assert from "node:assert/strict";
import {
  retentionCutoffMs, withinRetention, selectForExport, exportCsv,
  recordToRow, snapshotBundleWarning, EXPORT_HEADER,
} from "./audit-export.ts";
import type { AuditRecord } from "./audit-export.ts";
import { csvParse } from "./csv.ts";
import { forAll, int, pick, bool, randString } from "./_prop.ts";
import type { Rng } from "./_prop.ts";

const BASE = 1_600_000_000_000;

function genRecord(r: Rng, i: number): AuditRecord {
  return {
    seq: i,
    utc: BASE + int(r, 0, 100_000_000),
    itemId: randString(r, 8),
    type: randString(r, 6),
    action: randString(r, 6),
    versionId: bool(r, 0.3) ? null : randString(r, 6),
    mode: bool(r, 0.5) ? null : pick(r, ["SaveAsDraft", "FinalSubmit"]),
    device: randString(r, 8),
  };
}

test("retentionCutoffMs: 24 months back, with day clamping", () => {
  assert.equal(retentionCutoffMs(Date.UTC(2024, 2, 15, 12, 0, 0)), Date.UTC(2022, 2, 15, 12, 0, 0));
  assert.equal(retentionCutoffMs(Date.UTC(2024, 1, 29), 12), Date.UTC(2023, 1, 28));
});

test("withinRetention: the cutoff boundary is inclusive", () => {
  const now = Date.UTC(2024, 5, 1);
  const cut = retentionCutoffMs(now);
  const recs: AuditRecord[] = [
    { seq: 1, utc: cut, itemId: "a", type: "x", action: "y", versionId: null, mode: null, device: "d" },
    { seq: 2, utc: cut - 1, itemId: "b", type: "x", action: "y", versionId: null, mode: null, device: "d" },
  ];
  assert.deepEqual(withinRetention(recs, now).map((e) => e.seq), [1]);
});

test("selectForExport: range filter, cap, and truncation flag", () => {
  const recs: AuditRecord[] = [10, 20, 30, 40].map((t, i) => ({
    seq: i, utc: t, itemId: "i" + i, type: "t", action: "a", versionId: null, mode: null, device: "d",
  }));
  const sel = selectForExport(recs, { fromMs: 15, toMs: 35, max: 1 });
  assert.equal(sel.matched, 2);
  assert.equal(sel.records.length, 1);
  assert.equal(sel.records[0].utc, 20);
  assert.equal(sel.truncated, true);
});

test("Property: selectForExport filters, sorts ascending, and caps (200 cases)", () => {
  forAll(200, 25, (r) => {
    const n = int(r, 0, 12);
    const recs: AuditRecord[] = [];
    for (let i = 0; i < n; i++) recs.push(genRecord(r, i));
    const lo = BASE + int(r, 0, 100_000_000);
    const hi = BASE + int(r, 0, 100_000_000);
    return { recs, from: Math.min(lo, hi), to: Math.max(lo, hi), max: int(r, 0, 8) };
  }, ({ recs, from, to, max }) => {
    const sel = selectForExport(recs, { fromMs: from, toMs: to, max });
    assert.ok(sel.records.length <= max);
    for (const e of sel.records) assert.ok(e.utc >= from && e.utc <= to);
    for (let i = 1; i < sel.records.length; i++) {
      const a = sel.records[i - 1], b = sel.records[i];
      assert.ok(a.utc < b.utc || (a.utc === b.utc && a.seq <= b.seq));
    }
    const matched = recs.filter((e) => e.utc >= from && e.utc <= to).length;
    assert.equal(sel.matched, matched);
    assert.equal(sel.truncated, matched > sel.records.length);
  });
});

test("Property: exportCsv round-trips through csvParse (200 cases)", () => {
  forAll(200, 14, (r) => {
    const n = int(r, 0, 6);
    const recs: AuditRecord[] = [];
    for (let i = 0; i < n; i++) recs.push(genRecord(r, i));
    return recs;
  }, (recs) => {
    const sel = selectForExport(recs, {});
    const expected = [EXPORT_HEADER, ...sel.records.map(recordToRow)];
    assert.deepEqual(csvParse(exportCsv(recs, {})), expected);
  });
});

test("exportCsv: header present and null fields render empty", () => {
  const recs: AuditRecord[] = [{
    seq: 1, utc: Date.UTC(2024, 0, 2, 3, 4, 5), itemId: "it,1", type: "send",
    action: "effect", versionId: null, mode: "FinalSubmit", device: "dev",
  }];
  const parsed = csvParse(exportCsv(recs, {}));
  assert.deepEqual(parsed[0], EXPORT_HEADER);
  assert.deepEqual(parsed[1], ["1", "2024-01-02T03:04:05.000Z", "it,1", "send", "effect", "", "FinalSubmit", "dev"]);
});

test("snapshotBundleWarning: names the destination and flags it unencrypted", () => {
  const w = snapshotBundleWarning("D:/exports/snap");
  assert.ok(w.includes("D:/exports/snap"));
  assert.ok(w.includes("UNENCRYPTED"));
});