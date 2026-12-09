## Testing Strategy

A dual approach: property-based tests certify the shared core's universal properties; example, integration, hardware-in-the-loop, and manual accessibility tests cover everything property testing cannot.

### Property-based tests (shared core)

- **Library**: `proptest` for Rust `atom-core`. Each property above is implemented by exactly one property-based test.
- **Iterations**: minimum 100 generated cases per property (more for the serializer and sync resolver).
- **Tagging**: each test carries a comment in the form **Feature: atom-assistant, Property {n}: {property text}** and references the requirement clause it validates.
- **Generators**: custom generators produce arbitrary Meeting_Notes (with Markdown/YAML/newline-bearing text, empty and populated lists, unmatched values), `projector_code` strings with leading zeros, CSV tables with special characters, Nudge attribute sets, Timesheet drafts with exact-half rounding and overlapping events, arbitrary slug inputs (unicode, separators, dots, reserved names), merchant-name near-duplicate pairs, conflicting sync change sets with arrival permutations, approve/edit/effect operation sequences (model-based), on-disk action files with user edits and deletions, and Face_State condition combinations (all 2^k).
- **Cross-language contract vectors**: the core emits a fixture set (inputs + expected outputs) that the companion firmware's Face_State machine and any shell-side reimplementation run against, so the C firmware and the Rust core stay in agreement.

### Example and edge-case unit tests

Specific scenarios the properties do not pin down: blocked install on unsupported OS/arch (Req 1.6), the three scope-ungranted causes (Req 2.3), RSVP adjacency-window selection (Req 8.6), the "no search results / no match" style branches, companion consent-timeout cancellation (Req 19.16), and the private-events ignore/record branches (Req 16.8/16.9).

### Integration tests

Google Workspace ingestion (Gmail `users.watch`→Pub/Sub, Chat via Workspace Events API, Calendar watch webhook + channel renewal), APNs delivery, Token_Vault revocation ordering during account deletion, mTLS rejection of absent/invalid/revoked certificates, the ZDR allow-list block path, and the Kiro_Workspace guard chain on a scratch repo (`.gitignore`, guard-hook rejection naming the offending path, tracked-path block). STT quality is benchmarked against the ≥60-minute British-English reference set and release-gated at WER ≤10% (Req 5.13).

### Hardware-in-the-loop (companion)

Secure Boot v2 + OTA manifest verification and rollback; XTS-AES-256 flash confidentiality (raw-read returns ciphertext); 90-minute Opus buffer fit and chunked upload/erase; BLE LESC pairing with Numeric Comparison; Stop_Button <200 ms release while offline; Face_State display and Status_Colour timing within 300 ms; and the compressed-audio WER spike (Spike-B).

### Manual accessibility testing

WCAG 2.2 A/AA verification on every screen with Windows Narrator, NVDA, macOS VoiceOver, and iOS VoiceOver, plus keyboard-only operation (including the Navigator countdown, Review_Queue hotkeys, and the Transcript find/segment-link behavior), text scaling to 200%, contrast ratios, focus indicators, and the system-wide `Escape` capture behavior (Req 18). Full WCAG conformance requires this manual pass; automated checks alone are insufficient.

