# atom-service (walking skeleton)

Phase 1 of `.kiro/specs/atom-assistant/tasks.md` (tasks 2.2-2.4): prove the
central invariant end to end. No send, Navigator run, or Kiro write happens
without an Approval bound to exactly one Draft_Version, and every queued action
takes effect at most once (design Properties 18 and 19).

The design targets Rust for the service (KTD-3); this environment has no Rust
toolchain, so the skeleton is TypeScript on Node 25+ reusing `../core/gate.ts`.
The logic is portable; a Rust port must preserve the same two Properties.

## Pieces

| File | Role | Task |
|------|------|------|
| `gate-service.ts` | Transport-agnostic request handler. Wraps `atom-core`''s `Gate`; the gate is the ONLY producer of effect authorizations; drives the mock sink and WORM log. | 2.3 |
| `audit-log.ts` | Append-only WORM `Audit_Log`: frozen entries, modify/delete refused. | 2.4 |
| `mtls.ts` | TLS 1.3 mutual-TLS gateway. Verifies the Device_Certificate chains to the service CA; the CN is the device id; certless -> 401, revoked -> 403. | 2.2 |
| `client.ts` | Client harness over mutual TLS. | 2.3 |
| `certs.ts` | Test-only PKI minted with openssl (CA, server, two device certs, one foreign). | - |

## Run the tests

```
cd service && node --test
```

- `gate-service.test.ts` drives Properties 18 and 19 through the handler (no TLS,
  always runs): a model-based run over interleaved create/edit/approve/effect.
- `audit-log.test.ts` checks the WORM invariant.
- `mtls.test.ts` spins up the gateway with generated certs and checks a valid
  device cert succeeds end to end, a certless or foreign cert is rejected (401),
  and a revoked device is rejected (403). It self-skips if `openssl` is absent.

## Not yet (needs the real externals)

Device_Certificate issuance/rotation and the CA live on the security foundation
(SEC-4); real effect sinks (Gmail/Chat send, UI_Navigator, Kiro writes) arrive
with their slices. Here the sink is an in-memory list and the CA is ephemeral.