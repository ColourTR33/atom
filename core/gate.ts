// Approval gate + idempotency ledger (atom-core tasks 2.1-2.4; Req 11.10/11.11/11.14,
// 6.19, 15.10; Properties 18 and 19). The single authority binding effects to exactly
// one approved Draft_Version, giving each queued action effect at most once.

export type Mode = "SaveAsDraft" | "FinalSubmit";
export type EffectKind = "send" | "navigatorJob" | "kiroWrite";
export type EffectResult = "done" | "already" | "blocked";

export interface Approval {
  draftId: string; versionId: string; mode: Mode; device: string; utc: number;
}
export interface AuditEntry {
  seq: number; itemId: string; type: string; action: string;
  versionId: string | null; mode: Mode | null; device: string; utc: number;
}

export class Gate {
  private current = new Map<string, string>();         // draftId -> current versionId
  private approval = new Map<string, Approval>();       // draftId -> active approval (at most one)
  private ledger = new Set<string>();                   // consumed idempotency keys
  private readonly discarded = new Set<string>();   // discarded draft ids (Review_Queue)
  private readonly audit: AuditEntry[] = [];
  private seq = 0;
  private vcount = 0;

  private append(itemId: string, type: string, action: string,
      versionId: string | null, mode: Mode | null, device: string, utc: number): void {
    this.audit.push({ seq: ++this.seq, itemId, type, action, versionId, mode, device, utc });
  }

  createDraft(draftId: string, _content: string, device: string, utc: number): string {
    const vid = draftId + ":v" + (++this.vcount);
    this.current.set(draftId, vid);
    this.append(draftId, "draft", "create", vid, null, device, utc);
    return vid;
  }

  currentVersion(draftId: string): string | undefined { return this.current.get(draftId); }

  // Req 11.11: any edit creates a new Draft_Version and revokes the bound Approval.
  edit(draftId: string, _newContent: string, device: string, utc: number): string {
    const vid = draftId + ":v" + (++this.vcount);
    this.current.set(draftId, vid);
    if (this.approval.has(draftId)) {
      this.approval.delete(draftId);
      this.append(draftId, "approval", "revoke", vid, null, device, utc);
    }
    this.append(draftId, "draft", "edit", vid, null, device, utc);
    return vid;
  }

  // Req 11.10: an Approval binds to exactly one draft and one (current) Draft_Version.
  approve(draftId: string, versionId: string, mode: Mode, device: string, utc: number): boolean {
    if (this.discarded.has(draftId)) return false;             // a discarded item cannot be approved
    if (this.current.get(draftId) !== versionId) return false; // cannot approve a stale version
    this.approval.set(draftId, { draftId, versionId, mode, device, utc });
    this.append(draftId, "approval", "approve", versionId, mode, device, utc);
    return true;
  }

  // Req 12.3 (Review_Queue): discard an item - revoke any Approval, mark it discarded
  // (no effect can then be authorized), and record one Audit entry.
  discard(draftId: string, device: string, utc: number): boolean {
    if (!this.current.has(draftId)) return false;
    this.approval.delete(draftId);
    this.discarded.add(draftId);
    this.append(draftId, "item", "discard", this.current.get(draftId) ?? null, null, device, utc);
    return true;
  }

  // Property 18: authorized iff an Approval is currently bound to exactly this version.
  authorizeEffect(draftId: string, versionId: string): boolean {
    const a = this.approval.get(draftId);
    return a !== undefined && a.versionId === versionId && !this.discarded.has(draftId);
  }

  // Property 19: at most one effect per idempotency key; only when authorized.
  giveEffect(key: string, draftId: string, versionId: string, kind: EffectKind,
      device: string, utc: number): EffectResult {
    if (this.ledger.has(key)) return "already";
    if (!this.authorizeEffect(draftId, versionId)) return "blocked";
    this.ledger.add(key);
    this.append(draftId, kind, "effect", versionId, this.approval.get(draftId)!.mode, device, utc);
    return "done";
  }

  auditLog(): readonly AuditEntry[] { return this.audit; }
  countEffectEntries(key: string): number { return this.ledger.has(key) ? 1 : 0; }
}