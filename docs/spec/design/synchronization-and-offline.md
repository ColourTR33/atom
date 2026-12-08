## Synchronization and Offline

### Sync model

The Sync_Engine replicates Review_Queue items, Meeting_Notes, Nudge state, Project_Mappings, Resource_Bookings, and settings across clients (Req 14.1); companions receive only the reduced state of Req 14.2 (Nudge headers/positions, capture/navigator/quiet/AI statuses, companion settings) and never Review_Queue, Meeting_Note, or Transcript content. Propagation targets: ≤15 s client-to-client, ≤5 s to a locally paired companion (Req 14.3/14.4).

Conflict resolution is last-writer-wins on the **corrected edit timestamp** (device clock corrected by its offset from the service clock at the last sync cycle), tie-broken by lowest device id (Req 14.5/14.6), computed by `atom-core::resolve_conflict`. Reinstatement of a confirmed deletion or a revoked Approval is always discarded regardless of timestamp (Req 14.7). Superseded/discarded versions are retained 30 days (or until confirmed deletion) and surfaced as sync-conflict Review_Queue items listing the differing fields (Req 14.8/14.9). Convergence holds once every participating device completes a sync cycle after the last conflicting change, independent of arrival order (Req 14.15).

```mermaid
sequenceDiagram
  participant D1 as Device A
  participant D2 as Device B
  participant S as Atom_Service
  D1->>S: change(item, ts_A_corrected)
  D2->>S: change(item, ts_B_corrected)   // concurrent
  S->>S: resolve_conflict -> winner = max(ts, tiebreak id)
  S->>S: reinstatement blocked? discard if deletion/approval-revoke
  S-->>D1: converged value + sync-conflict item (if superseded)
  S-->>D2: converged value + sync-conflict item (if superseded)
```

### Offline and at-most-once

Offline, a client keeps the last-synced queue/notes/nudges viewable and editable, records audio to encrypted storage above the 500 MB floor, accepts receipts, and queues approvals — all persisted across restarts (Req 15.1–15.8). On reconnect it uploads and processes queued items in creation order within 30 s (Req 15.9). Every queued action carries a stable `IdempotencyKey`; `atom-core::give_effect` dedupes re-sends so each produces at most one Approval/send/Navigator_Job/Kiro write/Audit entry (Req 15.10/15.13). A queued action whose target was changed more recently on another device becomes a sync-conflict item instead of applying (Req 15.12). The companion buffers standalone audio in flash and uploads chunk-by-chunk on reconnect, erasing each only after the service confirms storage (Req 15.7/15.11).

The companion's BLE-bridge selection when it has no direct connection follows the fixed order — desktops before mobile, then lowest device id — taking a route within 30 s and failing over within 60 s, else rendering `Offline` (Req 1.9/1.19).

