# atom-core (Phase 1 walking skeleton)

tasks.md task 2. This is the start of the shared deterministic core, begun as
the Phase 1 "walking skeleton" whose only job is to prove the product's central
invariant before any workflow is built on top:

> Nothing is sent, entered into an external system, or written to the
> Kiro_Workspace without an Approval bound to exactly one Draft_Version, and any
> edit of that content revokes the Approval.

## What is proven here

- `gate.mjs` - the unified Review_Queue and the server-side approval gate.
  `performEffect` is the single choke point for every outbound effect; it fires
  only against a live Approval bound to that exact (item, version), on the
  current version, and only once (Requirements 11.10, 11.11, 11.14, 12.7,
  15.10). `AuditLog` is append-only with frozen entries (Requirement 12.16).
- `gate.test.mjs` - 10 tests: readable scenarios plus two property-based tests
  that each run 600 seeded random operation sequences, proving
  - design Property 18: every effect traces to an un-revoked approval bound to
    that exact version, and
  - design Property 19: each approval produces at most one effect.

## Run it

    node --test core/gate.test.mjs     # the proof (10 tests)
    node core/demo.mjs                 # a narrated walk-through

## Language is not yet fixed (KTD-1)

The design picks Rust for atom-core (KTD-1), but this environment has no Rust
toolchain, so the Phase 1 proof is written in JavaScript - the same stack as the
companion face model, runnable here today. The gate logic and the property
tests are small and port directly to Rust (proptest), TypeScript (fast-check),
or C#. Confirm the core language before Phase 2 builds the full deterministic
suite (Note_Serializer, timesheet maths, Nudge_Rank, sync, and so on) on top.

## Deferred (the rest of task 2)

The mutual-TLS device-authenticated transport, the HTTP service wrapper around
the queue, and durable persistence of the queue and audit log. Those layers wrap
this core; the invariant itself lives here and is enforced in one place, so they
cannot weaken it.