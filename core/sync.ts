// Sync conflict resolution (atom-core task 3.16; Req 14.5/14.6/14.7/14.15; Properties 16, 17).

export interface Change {
  itemId: string;
  correctedTs: number;                   // corrected edit timestamp (ms)
  deviceId: string;                      // ascending code-point tiebreak
  value: unknown;
  reinstatesConfirmedDeletion?: boolean; // Req 14.7
  wouldHoldRevokedApproval?: boolean;    // Req 14.7
}

// Req 14.5/14.6: winner = latest correctedTs, tie broken by lowest deviceId.
// A selection by a strict total order, so it is independent of arrival order (Property 16).
export function resolveConflict(changes: readonly Change[]): Change | null {
  let best: Change | null = null;
  for (const c of changes) {
    if (best === null
        || c.correctedTs > best.correctedTs
        || (c.correctedTs === best.correctedTs && c.deviceId < best.deviceId)) {
      best = c;
    }
  }
  return best;
}

// Req 14.7: discard a change that would resurrect a confirmed deletion or leave a
// revoked Approval holding an Approval (Property 17).
export function isReinstatementBlocked(c: Change): boolean {
  return c.reinstatesConfirmedDeletion === true || c.wouldHoldRevokedApproval === true;
}

// Apply the winning non-blocked change for one item.
export function applyChanges(changes: readonly Change[]): Change | null {
  return resolveConflict(changes.filter((c) => !isReinstatementBlocked(c)));
}