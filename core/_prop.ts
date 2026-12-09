// Tiny seeded PRNG + generative property runner for atom-core (no external deps).
// Mirrors the existing core/gate.test pattern: deterministic, seeded, many runs.

export type Rng = () => number;

// mulberry32: small, fast, reproducible.
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const int = (r: Rng, lo: number, hi: number): number =>
  lo + Math.floor(r() * (hi - lo + 1));
export const pick = <T>(r: Rng, xs: readonly T[]): T => xs[int(r, 0, xs.length - 1)];
export const bool = (r: Rng, p = 0.5): boolean => r() < p;

export function randString(r: Rng, maxLen = 12,
    alphabet = "abcABC012 _-.,\"\r\n\t"): string {
  const n = int(r, 0, maxLen);
  let s = "";
  for (let i = 0; i < n; i++) s += alphabet[int(r, 0, alphabet.length - 1)];
  return s;
}

// Run `runs` generative cases from `seed`; `gen` builds a case, `check` throws on failure.
export function forAll<T>(runs: number, seed: number,
    gen: (r: Rng) => T, check: (x: T) => void): void {
  for (let i = 0; i < runs; i++) {
    const r = makeRng((seed + i * 0x9e3779b1) >>> 0);
    const x = gen(r);
    try {
      check(x);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error("property failed (run " + i + ") on " +
        JSON.stringify(x) + ": " + msg);
    }
  }
}