// A short narrated walk through the approval gate. Run: node core/demo.mjs
import { AuditLog, ReviewQueue } from "./gate.mjs";

const audit = new AuditLog();
let sent = 0;
const q = new ReviewQueue(audit, (item, v) =>
  { sent++; console.log(`      >> EFFECT FIRED: sent ${item.type} "${v.content}"`); });

const show = (id) => {
  const r = q.performEffect(id, q.currentVersion(id));
  console.log(`      gate: ${r.status}${r.reason ? ` (${r.reason})` : ""}`);
};

console.log("1. Draft a reply (enters the Review_Queue, no approval).");
const id = q.createItem("reply", "Thanks, Friday works.");

console.log("2. Try to send it without approving:");
show(id);

console.log("3. Approve the current version, then send:");
q.approve(id, q.currentVersion(id));
show(id);

console.log("4. Try to send the same approved draft again (a replay):");
show(id);

console.log("5. Edit the draft - this revokes the approval - then try to send:");
q.edit(id, "Thanks, Friday at 2pm works.");
show(id);

console.log("6. Re-approve the new version, then send:");
q.approve(id, q.currentVersion(id));
show(id);

console.log(`\nMessages actually sent: ${sent}  (exactly the two the user approved)`);
console.log(`Audit trail (${audit.length}): ${audit.entries.map((e) => e.op).join(" -> ")}`);