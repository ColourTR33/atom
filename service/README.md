# atom-service (walking skeleton)

Phase 1 of `.kiro/specs/atom-assistant/tasks.md` (tasks 2.2-2.4), now durable:
prove the central invariant end to end and keep it across restarts. No send,
Navigator run, or Kiro write happens without an Approval bound to exactly one
Draft_Version, and every queued action takes effect at most once, even after a
restart (design Properties 18 and 19; task 13.4).

The design targets Rust for the service (KTD-3); this environment has no Rust
toolchain, so the skeleton is TypeScript on Node 25+ reusing `../core/gate.ts`.
The logic is portable; a Rust port must preserve the same two Properties.

## Pieces

| File | Role | Task |
|------|------|------|
| `gate-service.ts` | Transport-agnostic request handler. Wraps atom-core `Gate` (the only producer of effect authorizations), drives the mock sink and WORM log, and tracks the Review_Queue (list / create / edit / approve / discard). | 2.3, 12.1-12.3 |
| `audit-log.ts` | Append-only in-memory WORM `Audit_Log`: frozen entries, modify/delete refused. | 2.4 |
| `journal.ts` | Append-only JSONL journal on disk: the durable substrate behind the log. | 2.4 |
| `persistent-service.ts` | Journaled wrapper. Replays the journal on construction so the gate, idempotency ledger, Review_Queue, mock sink, and WORM log rebuild exactly; at-most-once then survives a restart. | 2.4, 13.4 |
| `mtls.ts` | TLS 1.3 mutual-TLS gateway. Verifies the Device_Certificate chains to the service CA; the CN is the device id; certless -> 401, revoked -> 403. | 2.2 |
| `client.ts` | Client harness over mutual TLS. | 2.3 |
| `certs.ts` | Test-only PKI minted with openssl (CA, server, two device certs, one foreign). | - |

## Run the tests

```
cd service && node --test
```

- `gate-service.test.ts` drives Properties 18 and 19 through the handler (no TLS,
  always runs): a model-based run over interleaved create/edit/approve/effect.
- `audit-log.test.ts` checks the in-memory WORM invariant.
- `persistent-service.test.ts` checks durability (state rebuilt from the journal),
  that a discarded item blocks effects and shows in the Review_Queue list, and
  Property 19 hardened: at-most-once across restarts and re-sends.
- `mtls.test.ts` spins up the gateway with generated certs and checks a valid
  device cert succeeds end to end, a certless or foreign cert is rejected (401),
  and a revoked device is rejected (403). It self-skips if `openssl` is absent.

## Not yet (needs the real externals)

Device_Certificate issuance/rotation and the CA live on the security foundation
(SEC-4); real effect sinks (Gmail/Chat send, UI_Navigator, Kiro writes) arrive
with their slices. Here the sink is an in-memory list, the journal is a local
file, and the CA is ephemeral.