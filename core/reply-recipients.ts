// Structural reply recipients (atom-core; Req 11.3; Property 22). A reply draft
// addresses recipients derived ONLY from the thread structure (from / to / cc)
// and the reply mode - never from message content. This function takes no body
// or subject, so by construction no content can add, remove, or change a
// recipient. Email addresses are compared case-insensitively.

export interface Message {
  from: string;
  to: readonly string[];
  cc: readonly string[];
  subject?: string; // content: ignored by the recipient computation
  body?: string;    // content: ignored by the recipient computation
}

export type ReplyMode = "reply" | "replyAll";

export interface Recipients {
  to: string[];
  cc: string[];
}

const norm = (a: string): string => a.trim().toLowerCase();

// Dedupe by normalized address, preserving the first occurrence (trimmed),
// dropping empties and anything whose normalized form is in `exclude`.
function clean(addrs: readonly string[], exclude: readonly string[]): string[] {
  const seen = new Set<string>(exclude);
  const out: string[] = [];
  for (const a of addrs) {
    const n = norm(a);
    if (n === "" || seen.has(n)) continue;
    seen.add(n);
    out.push(a.trim());
  }
  return out;
}

export function replyRecipients(thread: readonly Message[], self: string, mode: ReplyMode): Recipients {
  if (thread.length === 0) return { to: [], cc: [] };
  const target = thread[thread.length - 1];
  const selfN = norm(self);

  // To: the sender of the replied-to message; if that sender is you, then the
  // people you originally addressed (a follow-up on your own message).
  const to = norm(target.from) === selfN
    ? clean(target.to, [selfN])
    : clean([target.from], [selfN]);

  // Reply-all additionally carries the other recipients, minus you and the To set.
  const cc = mode === "replyAll"
    ? clean([...target.to, ...target.cc], [selfN, ...to.map(norm)])
    : [];

  return { to, cc };
}