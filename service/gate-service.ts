// Stateless Atom_Service core (tasks 2.2-2.4). Transport-agnostic: one handle()
// per request, with the verified Device_Certificate CN passed in as deviceId.
// The server-side approval gate (core/gate.ts) is the ONLY producer of effect
// authorizations; the mock sink and the WORM Audit_Log are driven only by it.

import { Gate } from "../core/gate.ts";
import type { Mode, EffectKind, EffectResult, AuditEntry } from "../core/gate.ts";
import { WormLog } from "./audit-log.ts";

export type ServiceRequest =
  | { kind: "createDraft"; draftId: string; content: string; utc: number }
  | { kind: "edit"; draftId: string; content: string; utc: number }
  | { kind: "approve"; draftId: string; versionId: string; mode: Mode; utc: number }
  | { kind: "requestEffect"; key: string; draftId: string; versionId: string; effect: EffectKind; utc: number }
  | { kind: "audit" };

export interface EffectRecord {
  key: string;
  draftId: string;
  versionId: string;
  effect: EffectKind;
  device: string;
  utc: number;
}

export type ServiceResponse =
  | { ok: true; kind: "createDraft"; versionId: string }
  | { ok: true; kind: "edit"; versionId: string }
  | { ok: true; kind: "approve" }
  | { ok: true; kind: "requestEffect"; result: EffectResult }
  | { ok: true; kind: "audit"; entries: readonly AuditEntry[] }
  | { ok: false; error: string };

export class GateService {
  private readonly gate = new Gate();
  private readonly worm = new WormLog<AuditEntry>();
  private readonly effects: EffectRecord[] = []; // mock effect sink, reached only via the gate
  private lastSeq = 0;

  // Mirror every new gate Audit entry into the durable WORM log, in order.
  private syncAudit(): void {
    for (const e of this.gate.auditLog()) {
      if (e.seq > this.lastSeq) {
        this.worm.append(e);
        this.lastSeq = e.seq;
      }
    }
  }

  get sink(): readonly EffectRecord[] {
    return this.effects.slice();
  }
  auditLog(): readonly AuditEntry[] {
    return this.worm.all() as readonly AuditEntry[];
  }

  handle(req: ServiceRequest, deviceId: string): ServiceResponse {
    try {
      switch (req.kind) {
        case "createDraft": {
          const versionId = this.gate.createDraft(req.draftId, req.content, deviceId, req.utc);
          this.syncAudit();
          return { ok: true, kind: "createDraft", versionId };
        }
        case "edit": {
          const versionId = this.gate.edit(req.draftId, req.content, deviceId, req.utc);
          this.syncAudit();
          return { ok: true, kind: "edit", versionId };
        }
        case "approve": {
          const ok = this.gate.approve(req.draftId, req.versionId, req.mode, deviceId, req.utc);
          this.syncAudit();
          return ok
            ? { ok: true, kind: "approve" }
            : { ok: false, error: "cannot approve a stale or unknown Draft_Version" };
        }
        case "requestEffect": {
          const result = this.gate.giveEffect(
            req.key, req.draftId, req.versionId, req.effect, deviceId, req.utc);
          if (result === "done") {
            this.effects.push({
              key: req.key, draftId: req.draftId, versionId: req.versionId,
              effect: req.effect, device: deviceId, utc: req.utc,
            });
          }
          this.syncAudit();
          return { ok: true, kind: "requestEffect", result };
        }
        case "audit":
          return { ok: true, kind: "audit", entries: this.auditLog() };
      }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
}