// Merchant normalization + duplicate match (atom-core task 3.12; Req 9.10; Property 15).

const LEGAL_SUFFIXES = new Set([
  "ltd", "limited", "llc", "inc", "incorporated", "corp", "corporation", "co",
  "company", "plc", "gmbh", "llp", "lp", "sa", "ag", "nv", "bv", "pty", "srl",
  "spa", "oy", "ab", "as", "kg", "ug", "kk",
]);

// lowercase, strip punctuation, collapse whitespace, drop trailing legal-entity suffixes.
export function normalizeMerchant(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
  const tokens = base.length ? base.split(" ") : [];
  while (tokens.length > 1 && LEGAL_SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
  return tokens.join(" ");
}

export function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[n];
}

// Match when normalized names are within edit distance 2 (identical is distance 0).
export function merchantsMatch(a: string, b: string): boolean {
  return levenshtein(normalizeMerchant(a), normalizeMerchant(b)) <= 2;
}