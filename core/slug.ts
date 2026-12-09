// Slug sanitization + collision resolution (atom-core task 3.14; Req 21.16/21.24/21.40;
// Properties 13, 14). Guarantees a safe single path component inside Clients/.

const RESERVED = new Set([
  "con", "prn", "aux", "nul",
  "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8", "com9",
  "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
]);

export function sanitizeSlug(input: string, fallback: string): string {
  let s = input.replace(/[^A-Za-z0-9_-]+/g, "-");      // runs of other chars -> single "-"
  s = s.replace(/^[._-]+/, "").replace(/[._-]+$/, "");  // trim leading/trailing . - _
  if (s.length > 64) s = s.slice(0, 64).replace(/[._-]+$/, "");
  if (s === "" || s === "." || s === ".." || /[\/\\]/.test(s) || RESERVED.has(s.toLowerCase())) {
    return fallback;
  }
  return s;
}

// Append "-N" (smallest N >= 2) to get an unused name, truncating the base so the
// whole slug stays within 64 characters.
export function resolveCollision(base: string, existing: ReadonlySet<string>): string {
  if (!existing.has(base)) return base;
  for (let i = 2; ; i++) {
    const suffix = "-" + i;
    const cand = base.slice(0, 64 - suffix.length) + suffix;
    if (!existing.has(cand)) return cand;
  }
}