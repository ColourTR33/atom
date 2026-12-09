// Audit_Log export + retention (atom-core; Req 12.17/12.18/12.19/12.20 - the
// pure part of task 14.4). Retention cutoff, UTC-range selection with a hard
// cap, and RFC-4180 CSV encoding reused from csv.ts. No clock reads: now is an
// input, so every function here is pure and deterministic.

import { csvEncode } from "./csv.ts";

export interface AuditRecord {
  seq: number;
  utc: number;              // epoch ms (UTC)
  itemId: string;
  type: string;             // draft | approval | send | navigatorJob | kiroWrite | sync | ai
  action: string;           // create | edit | approve | revoke | effect | summary
  versionId: string | null;
  mode: string | null;      // SaveAsDraft | FinalSubmit | null
  device: string;
}

export interface ExportOptions {
  fromMs?: number;          // inclusive lower bound (UTC)
  toMs?: number;            // inclusive upper bound (UTC)
  max?: number;             // cap; default MAX_EXPORT
}

export interface ExportSelection {
  records: AuditRecord[];   // matched, sorted ascending by (utc, seq), then capped
  matched: number;          // count matching the range before the cap
  truncated: boolean;       // matched > records.length
}

export const MAX_EXPORT = 100_000;      // Req 12.18
export const RETENTION_MONTHS = 24;     // Req 12.17

// Retention cutoff: now minus `months` calendar months (UTC). Entries with
// utc < cutoff are expired. Day-of-month clamps to the target month length.
export function retentionCutoffMs(nowMs: number, months = RETENTION_MONTHS): number {
  const d = new Date(nowMs);
  const m = d.getUTCMonth() - months;
  const ty = d.getUTCFullYear() + Math.floor(m / 12);
  const tm = ((m % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  const tday = Math.min(d.getUTCDate(), lastDay);
  return Date.UTC(ty, tm, tday, d.getUTCHours(), d.getUTCMinutes(),
    d.getUTCSeconds(), d.getUTCMilliseconds());
}

// Req 12.17: keep only entries no older than the retention window.
export function withinRetention(entries: readonly AuditRecord[], nowMs: number,
    months = RETENTION_MONTHS): AuditRecord[] {
  const cut = retentionCutoffMs(nowMs, months);
  return entries.filter((e) => e.utc >= cut);
}

// Req 12.18: select by UTC range (bounds optional), ascending by (utc, seq),
// capped at max; report how many matched and whether the cap truncated them.
export function selectForExport(entries: readonly AuditRecord[],
    opts: ExportOptions = {}): ExportSelection {
  const from = opts.fromMs ?? -Infinity;
  const to = opts.toMs ?? Infinity;
  const max = Math.max(0, opts.max ?? MAX_EXPORT);
  const matched = entries.filter((e) => e.utc >= from && e.utc <= to)
    .slice()
    .sort((a, b) => (a.utc - b.utc) || (a.seq - b.seq));
  const records = matched.slice(0, max);
  return { records, matched: matched.length, truncated: matched.length > records.length };
}

export const EXPORT_HEADER: string[] =
  ["seq", "utc_iso", "item_id", "type", "action", "version_id", "mode", "device"];

export function recordToRow(e: AuditRecord): string[] {
  return [
    String(e.seq),
    new Date(e.utc).toISOString(),
    e.itemId, e.type, e.action,
    e.versionId ?? "", e.mode ?? "", e.device,
  ];
}

// Req 12.19: RFC-4180 CSV (header + one row per selected entry) via csv.ts.
export function exportCsv(entries: readonly AuditRecord[], opts: ExportOptions = {}): string {
  const sel = selectForExport(entries, opts);
  return csvEncode([EXPORT_HEADER, ...sel.records.map(recordToRow)]);
}

// Req 12.20: a Verification_Snapshot bundle is written decrypted only after an
// explicit warning that names the unencrypted destination.
export function snapshotBundleWarning(destination: string): string {
  return "WARNING: Verification_Snapshots will be written UNENCRYPTED to " +
    destination + ". Anyone with read access to that location can read them.";
}