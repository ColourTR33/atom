# atom-core

The shared, deterministic core of Atom: pure functions and a seeded
correctness-property suite. The design (KTD-1) specifies this core in Rust so a
single property suite certifies behaviour for every platform shell. This
sandbox has no Rust toolchain, so the core is implemented in **TypeScript**
(the agreed CORE-LANG), run natively on Node 25+ and covered by `node --test`.
The logic is portable; a later Rust port must preserve these same Properties.

Run the suite:

```
cd core && node --test        # or: node --test core/*.test.ts
```

## Modules and the Properties they realise

| Module | Spec tasks | Properties |
|--------|-----------|-----------|
| `gate.ts` | 2.1-2.4 | 18 (effects bind to one approved Draft_Version), 19 (at-most-once effect) |
| `csv.ts` | 3.6 | 8 (RFC 4180 round trip) |
| `nudge-rank.ts` | 3.8 | 9 (strict total order) |
| `timesheet.ts` | 3.10 | 10 (half-up rounding + day total), 11 (overlap split), 12 (minute-disjoint) |
| `merchant.ts` | 3.12 | 15 (normalisation + edit-distance match) |
| `sync.ts` | 3.16 | 16 (order-independent convergence), 17 (no reinstatement) |
| `due-date.ts` | 3.22 | 23 (due-date vs meeting date), 24 (greatest-overlap linkage) |
| `note-serializer.ts` | 3.2 | 1-5 (frontmatter, round trip, fixpoint) |
| `manifest.ts` | 3.4 | 6, 7 (projector_code quoting) |
| `slug.ts` | 3.14 | 13, 14 (slug safety + collision) |
| `action-tracker.ts` | 3.18 | 20 (merge preserves edits/deletions) |
| `face-state.ts` | 3.20 | 21 (Face_State precedence + overlays) |
| `nudge-schedule.ts` | 11.3, 11.4 | delivery engine: urgent bypass, quiet-hours/focus, hourly cap, rank order |
| `audit-export.ts` | 14.4 | Audit_Log retention + UTC-range RFC-4180 CSV export (via csv.ts) |
| `reply-recipients.ts` | 8.4, 8.5 | 22 (reply recipients are structural, not from content) |

`_prop.ts` is the seeded PRNG + generative runner (no external dependencies).

## Scope note

This is Phase 1 (the approval gate) and the Phase 2 shared-core suite from
`.kiro/specs/atom-assistant/tasks.md`. The platform shells (.NET/WinUI, Swift),
the Rust Atom_Service, the companion firmware, GCP/HSM, and the external APIs
are out of scope for this environment; the Phase-0 spikes need the real external
systems.