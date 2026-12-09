// Action-tracker merge (atom-core task 3.18; Req 21.31/21.32; Property 20).
// Preserve every on-disk checkbox/text edit, never re-add a user-deleted id,
// and append only genuinely new action ids by stable identifier.

export interface ActionEntry { id: string; done: boolean; text: string; }
export interface MergeResult { entries: ActionEntry[]; knownIds: string[]; }

export function mergeActions(
    onDisk: readonly ActionEntry[],
    incoming: readonly { id: string; text: string }[],
    knownIds: readonly string[]): MergeResult {
  const onDiskIds = new Set(onDisk.map((e) => e.id));
  const known = new Set(knownIds);
  const entries = onDisk.map((e) => ({ ...e }));   // preserve on-disk edits exactly, in order
  const seen = new Set<string>();
  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    if (onDiskIds.has(item.id)) continue;          // already present: keep the on-disk version
    if (known.has(item.id)) continue;              // previously materialised then user-deleted
    entries.push({ id: item.id, done: false, text: item.text }); // genuinely new
  }
  const nextKnown = new Set<string>([...known, ...onDiskIds, ...incoming.map((i) => i.id)]);
  return { entries, knownIds: [...nextKnown] };
}