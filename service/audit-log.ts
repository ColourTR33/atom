// Append-only WORM Audit_Log (task 2.4; Req 12.9/12.16). One immutable entry per
// approve / edit / discard and one per effect. In-place modification or deletion
// outside expiry/erasure is refused. Entries are frozen when appended.

export class WormError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WormError";
  }
}

export class WormLog<T extends object> {
  private readonly entries: Readonly<T>[] = [];

  append(entry: T): Readonly<T> {
    const frozen = Object.freeze({ ...entry });
    this.entries.push(frozen);
    return frozen;
  }

  all(): readonly Readonly<T>[] {
    return this.entries.slice();
  }

  count(): number {
    return this.entries.length;
  }

  // WORM invariant: modification and deletion are refused (task 2.4).
  modify(): never {
    throw new WormError("Audit_Log is append-only: modify refused");
  }
  delete(): never {
    throw new WormError("Audit_Log is append-only: delete refused");
  }
}