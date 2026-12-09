// Durable walking skeleton (task 2.4 persistence + task 13.4 at-most-once across
// restarts). Wraps GateService with an append-only Journal: each mutating
// request is applied in memory and, on success that changed state, appended to
// the journal. On construction the journal is replayed so the gate, the
// idempotency ledger, the Review_Queue, the mock sink, and the WORM Audit_Log
// are rebuilt exactly. Because the ledger is reconstructed, a re-sent effect
// returns "already" even after a restart.

import { GateService } from "./gate-service.ts";
import type { ServiceRequest, ServiceResponse, EffectRecord, QueueItem } from "./gate-service.ts";
import type { AuditEntry } from "../core/gate.ts";
import { Journal } from "./journal.ts";

interface JournalEntry {
  req: ServiceRequest;
  deviceId: string;
}

const MUTATING = new Set(["createDraft", "edit", "approve", "discard", "requestEffect"]);

export class PersistentGateService {
  private readonly svc = new GateService();
  private readonly journal: Journal;
  private replaying = false;

  constructor(journalPath: string) {
    this.journal = new Journal(journalPath);
    this.replaying = true;
    try {
      for (const raw of this.journal.readAll()) {
        const e = raw as JournalEntry;
        this.svc.handle(e.req, e.deviceId);
      }
    } finally {
      this.replaying = false;
    }
  }

  handle(req: ServiceRequest, deviceId: string): ServiceResponse {
    const res = this.svc.handle(req, deviceId);
    if (!this.replaying && this.changedState(req, res)) {
      this.journal.append({ req, deviceId } as JournalEntry);
    }
    return res;
  }

  // Persist only requests that actually changed state, so replay is faithful.
  private changedState(req: ServiceRequest, res: ServiceResponse): boolean {
    if (!res.ok || !MUTATING.has(req.kind)) return false;
    // requestEffect mutates only on a first-time "done"; already/blocked do not.
    if (req.kind === "requestEffect") {
      return res.kind === "requestEffect" && res.result === "done";
    }
    return true; // create / edit / approve / discard that returned ok
  }

  get sink(): readonly EffectRecord[] {
    return this.svc.sink;
  }
  auditLog(): readonly AuditEntry[] {
    return this.svc.auditLog();
  }
  queue(): QueueItem[] {
    return this.svc.queue();
  }
}