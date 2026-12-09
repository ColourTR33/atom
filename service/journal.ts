// Append-only journal on disk (JSONL). Each state-changing request is appended
// as one line; on restart the service replays the journal to rebuild its state.
// The file is only ever appended to, never rewritten - the durable WORM
// substrate behind the in-memory Audit_Log (task 2.4) and the at-most-once
// guarantee across restarts (task 13.4).

import { appendFileSync, readFileSync, existsSync } from "node:fs";

export class Journal {
  private readonly path: string;

  constructor(path: string) {
    this.path = path;
  }

  append(event: unknown): void {
    appendFileSync(this.path, JSON.stringify(event) + "\n", "utf8");
  }

  readAll(): unknown[] {
    if (!existsSync(this.path)) return [];
    const out: unknown[] = [];
    for (const line of readFileSync(this.path, "utf8").split("\n")) {
      const t = line.trim();
      if (t) out.push(JSON.parse(t));
    }
    return out;
  }
}