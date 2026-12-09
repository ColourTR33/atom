// Atom approval gate - Phase 1 walking skeleton (tasks.md task 2).
//
// Proves the product's central invariant: nothing is sent, entered into an
// external system, or written to the Kiro_Workspace without an Approval bound
// to exactly one Draft_Version, and any edit of that content revokes the
// Approval (Requirements 11.10, 11.11, 11.14, 12.7). The Audit_Log is
// append-only (Requirement 12.16). Effects fire at most once (Requirement
// 15.10 / design Property 19).
//
// Pure, in-memory, no I/O - so it runs anywhere and is property-tested in
// gate.test.mjs. Language is JavaScript for now; the logic and the tests port
// to whichever language atom-core finally uses (KTD-1 is still open).

let COUNTER = 0;
const uid = (p) => `${p}-${++COUNTER}`;

// Append-only record of every state change and effect. No update or delete
// method exists by design; entries are frozen (Requirement 12.16).
export class AuditLog {
  #entries = [];
  append(entry) {
    const e = Object.freeze({ seq: this.#entries.length, ...entry });
    this.#entries.push(e);
    return e;
  }
  get length() { return this.#entries.length; }
  get entries() { return this.#entries.slice(); }
  where(op) { return this.#entries.filter((e) => e.op === op); }
}

// The unified Review_Queue and the server-side approval gate. Every effect
// path goes through performEffect, which is the single choke point.
export class ReviewQueue {
  #items = new Map();      // itemId -> { itemId, type, versions[], currentVersionId, discarded }
  #approvals = new Map();  // itemId -> { versionId, approvalId }  (at most one live approval per item)
  #effected = new Set();   // approvalId -> has already produced an effect (at-most-once)
  #audit;
  #sink;                   // mock outbound effect: (item, version) => void

  constructor(audit, sink) {
    this.#audit = audit;
    this.#sink = sink ?? (() => {});
  }

  // A new draft enters the queue with no Approval against it (Req 11.2).
  createItem(type, content) {
    const itemId = uid("item");
    const version = { versionId: uid("v"), content };
    this.#items.set(itemId, {
      itemId, type, versions: [version], currentVersionId: version.versionId, discarded: false,
    });
    this.#audit.append({ op: "create", itemId, versionId: version.versionId, itemType: type });
    return itemId;
  }

  // Editing creates a new Draft_Version and revokes any bound Approval
  // (Req 11.5, 11.11). The old version can never again be the effect target.
  edit(itemId, content) {
    const item = this.#require(itemId);
    const version = { versionId: uid("v"), content };
    item.versions.push(version);
    item.currentVersionId = version.versionId;
    const revoked = this.#approvals.delete(itemId);
    this.#audit.append({ op: "edit", itemId, versionId: version.versionId, revokedApproval: revoked });
    return version.versionId;
  }

  // An Approval binds to exactly one item and one Draft_Version, and only the
  // current version (what the user is looking at) may be approved (Req 11.10).
  approve(itemId, versionId) {
    const item = this.#require(itemId);
    if (item.discarded) throw new Error("cannot approve a discarded item");
    if (versionId !== item.currentVersionId) throw new Error("can only approve the current Draft_Version");
    const approvalId = uid("appr");
    this.#approvals.set(itemId, { versionId, approvalId });
    this.#audit.append({ op: "approve", itemId, versionId, approvalId });
    return approvalId;
  }

  discard(itemId) {
    const item = this.#require(itemId);
    item.discarded = true;
    this.#approvals.delete(itemId);
    this.#audit.append({ op: "discard", itemId });
  }

  // THE ONLY PATH TO AN EFFECT. Returns performed | duplicate | blocked.
  // An effect fires only when a live Approval is bound to exactly this
  // (itemId, versionId), the version is current, the item is not discarded,
  // and that Approval has not already fired (Property 18, Property 19).
  performEffect(itemId, versionId) {
    const item = this.#items.get(itemId);
    if (!item || item.discarded) return this.#block(itemId, versionId, "no-live-item");
    const appr = this.#approvals.get(itemId);
    if (!appr) return this.#block(itemId, versionId, "no-approval");
    if (appr.versionId !== versionId) return this.#block(itemId, versionId, "approval-not-bound-to-version");
    if (versionId !== item.currentVersionId) return this.#block(itemId, versionId, "stale-version");
    if (this.#effected.has(appr.approvalId)) return { status: "duplicate", approvalId: appr.approvalId };
    this.#effected.add(appr.approvalId);
    const version = item.versions.find((v) => v.versionId === versionId);
    this.#sink(item, version);
    this.#audit.append({ op: "effect", itemId, versionId, approvalId: appr.approvalId });
    return { status: "performed", approvalId: appr.approvalId };
  }

  // read-only views for tests / callers
  currentVersion(itemId) { return this.#items.get(itemId)?.currentVersionId; }
  approvalFor(itemId) { return this.#approvals.get(itemId); }

  #block(itemId, versionId, reason) {
    this.#audit.append({ op: "blocked", itemId, versionId, reason });
    return { status: "blocked", reason };
  }
  #require(itemId) {
    const item = this.#items.get(itemId);
    if (!item) throw new Error(`no such item: ${itemId}`);
    return item;
  }
}