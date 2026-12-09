// Nudge_Rank strict total order (atom-core task 3.8; Req 10.8/10.9; Property 9).
// Pure: computed solely from recorded attributes. cmp(a,b) < 0 means a ranks first.

export type SenderMark = "high" | "none" | "low";

export interface NudgeAttrs {
  urgent: boolean;         // Urgent_Nudge
  highPriority: boolean;   // Nudge marked high priority
  vip: boolean;
  senderMark: SenderMark;
  deadline: number | null; // epoch ms; null = no recorded deadline
  directQuestion: boolean;
  referenceTime: number;   // epoch ms; earliest first
  id: string;              // unique; ascending final tiebreak
}

const tier = (n: NudgeAttrs): number => (n.urgent ? 0 : n.highPriority ? 1 : 2);
const senderRank: Record<SenderMark, number> = { high: 0, none: 1, low: 2 };

// Req 10.8 key sequence, each key breaking ties of the previous.
export function nudgeRankCmp(a: NudgeAttrs, b: NudgeAttrs): number {
  let d = tier(a) - tier(b);
  if (d) return d < 0 ? -1 : 1;
  d = (a.vip ? 0 : 1) - (b.vip ? 0 : 1);
  if (d) return d < 0 ? -1 : 1;
  d = senderRank[a.senderMark] - senderRank[b.senderMark];
  if (d) return d < 0 ? -1 : 1;
  if (a.deadline !== b.deadline) {              // has-deadline before none; earliest first
    if (a.deadline === null) return 1;
    if (b.deadline === null) return -1;
    return a.deadline < b.deadline ? -1 : 1;
  }
  d = (a.directQuestion ? 0 : 1) - (b.directQuestion ? 0 : 1);
  if (d) return d < 0 ? -1 : 1;
  if (a.referenceTime !== b.referenceTime) return a.referenceTime < b.referenceTime ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}