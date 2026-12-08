## Key Technology Decisions

The requirements name no application framework, cloud provider, speech-to-text provider, or LLM provider. The choices below satisfy the stated platform and security constraints. Each is written so the user can overturn it: choice, rationale, main alternative, and the trigger that should make us switch. Version- and vendor-specific claims are cited.

### KTD-1 — Shared core language: Rust

- **Choice.** Implement the Atom Core as a Rust library (`atom-core`), compiled to every client platform and the backend, and exercised by property-based tests.
- **Rationale.** Rust compiles natively to Windows x64/ARM64, macOS Apple Silicon/Intel, iOS arm64, Linux (backend), and WebAssembly (for fast headless test runs); it has mature property-testing (`proptest`, `quickcheck`); it gives explicit, auditable memory zeroization via the `zeroize` crate, which the service needs for Req 3.14; and it exposes a stable C ABI for binding into Swift and .NET. A single core keeps Note_Serializer, YAML, CSV, timesheet math, Nudge_Rank, merchant normalization, slug sanitization, sync resolution, action-tracker merge, and Face_State precedence byte-for-byte identical across platforms.
- **Alternative.** A C++ core (comparable portability, weaker memory-safety and test ergonomics) or a TypeScript core (easiest to share, but cannot run natively inside Swift/.NET without a JS runtime and cannot give the zeroization/perf guarantees).
- **Switch trigger.** The team lacks Rust capacity, or a mandatory platform SDK has no workable Rust binding — then fall back to a C++ core behind the same C ABI.

### KTD-2 — Client UI shells: native per platform

- **Choice.** Windows shell in C#/.NET 8+ with WinUI 3 (Windows App SDK); macOS and iOS shells in Swift with SwiftUI plus AppKit/UIKit where needed. Each shell binds `atom-core` through FFI (UniFFI for Swift, a C-ABI + `csbindgen`-style interop for .NET).
- **Rationale.** The feature set is dominated by deep OS integration that cross-platform UI toolkits either cannot reach or reach only through brittle native plugins: WASAPI loopback and Core Audio process taps / ScreenCaptureKit; UI Automation and the AX API; single-window screen capture; always-on-top overlays on every display; system-wide `Escape` capture while automating; physical-versus-synthetic input detection; TPM 2.0 / Secure Enclave non-exportable keys; Windows Hello / Touch ID / Face ID; and a BLE central with LESC pairing. Native SDKs expose all of these first-hand, and the riskiest code (capture, automation, crypto) stays on the best-supported path.
- **Alternative.** A single cross-platform UI framework (Flutter, .NET MAUI, or Tauri) would cut UI duplication but turn every OS-integration feature into a custom plugin, concentrating risk exactly where the product is hardest.
- **Switch trigger.** If maintaining three UI shells outweighs the integration cost, adopt a cross-platform framework for low-integration screens (settings, Review_Queue) while keeping native modules for capture, automation, and crypto.

### KTD-3 — Cloud provider: Google Cloud Platform (GCP)

- **Choice.** Host the Atom_Service on GCP.
- **Rationale.** Gmail and Chat change delivery is *mandatory* through Google Cloud Pub/Sub — Gmail via [`users.watch`](https://developers.google.com/workspace/gmail/api/guides/push) publishing to a Pub/Sub topic, and Chat via the [Google Workspace Events API](https://developers.google.com/workspace/events) delivering to a Pub/Sub topic — while Google Calendar [push channels](https://developers.google.com/workspace/calendar/api/guides/push) POST to an HTTPS webhook. Running the backend on GCP keeps those consumers in-project and in-region. GCP also provides Cloud HSM (FIPS 140-2 Level 3) for the Token_Vault, Confidential VMs / Confidential Space for attested, memory-encrypted compute backing the transient-plaintext zeroization guarantee (Req 3.13–3.14), and Cloud KMS for envelope keys.
- **Alternative.** AWS (Nitro Enclaves + CloudHSM + KMS) gives an equal confidential-compute and HSM story, but Gmail/Chat still require a Pub/Sub topic on GCP, adding a cross-cloud ingestion hop.
- **Switch trigger.** The org standardizes on AWS or Azure — then keep a thin GCP ingestion project for Pub/Sub and run the remainder on the standard cloud.

### KTD-4 — Google OAuth client type: Internal

- **Choice.** Register Atom as an **Internal** OAuth app within the consultancy's own Google Workspace organization.
- **Rationale.** Gmail restricted scopes (`gmail.readonly`, `gmail.send`) and the Chat scopes normally force Google's [restricted-scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification) plus an annual CASA security assessment for **External** apps. An **Internal** app, usable only by accounts in the same Workspace org, is exempt from that verification path and shows no unverified-app warning to its users ([Google: configure OAuth consent](https://developers.google.com/workspace/guides/configure-oauth-consent)). Atom is explicitly single-user inside the consultancy, so Internal fits and removes a multi-week approval dependency. Workspace admin policy can still block a scope, which Req 2 already models as an ungranted cause.
- **Alternative.** An **External** app — required only to serve Google accounts outside the org, at the cost of brand verification, restricted-scope verification, and CASA.
- **Switch trigger.** Atom is to be sold to or used by other organizations.

### KTD-5 — Speech-to-text: Deepgram (ZDR) with on-device Whisper fallback

- **Choice.** Primary STT is Deepgram (Nova, British English) called with zero data retention; the fallback and the Req 16.1 on-device path is a bundled `whisper.cpp` model on the Atom_Desktop and Atom_Mobile.
- **Rationale.** Deepgram documents true zero data retention — with [`mip_opt_out=true`](https://developers.deepgram.com/reference/regional-endpoints) (or account-wide ZDR) it stores no audio, transcripts, or synthesized audio — and offers a [self-hosted deployment](https://deepgram.com/learn/announcing-deepgram-on-prem-speech-understanding) where audio never leaves our environment, which satisfies Req 16.1. Cloud STT meets the Req 5.13 reference conditions (≥16 kHz British English, SNR ≥15 dB) for the 10% WER target; the on-device model covers offline capture (Req 15.4) and the Req 16.1 on-device alternative.
- **Alternative.** AssemblyAI, Speechmatics, Azure Speech, or self-hosted Whisper at scale.
- **Switch trigger.** Measured WER on the Req 5.13 reference sample exceeds 10%, or Deepgram's ZDR terms change.

### KTD-6 — LLM: Anthropic Claude (ZDR) primary, Vertex AI Gemini alternative

- **Choice.** Primary LLM is Anthropic Claude under a zero-data-retention agreement; the in-cloud alternative is Vertex AI Gemini configured for ZDR. The Req 16.1 zero-data-retention endpoint allow-list is the single enforcement point for both.
- **Rationale.** Anthropic's commercial terms state it does not train on API inputs or outputs, and its [ZDR agreements](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention) keep customer content unstored at rest once the API response returns — the cleanest contractual match to Atom's zero-retention promise. Vertex AI Gemini keeps data within GCP and [won't train on your data](https://cloud.google.com/vertex-ai/generative-ai/docs/data-governance), but reaching true ZDR requires disabling caching, opting out of abuse-monitoring, setting the opt-out store parameter, and avoiding retention-bearing grounding features and the global-endpoint residency trap — more moving parts to get wrong.
- **Alternative.** Vertex AI Gemini (above), or OpenAI under a ZDR agreement.
- **Switch trigger.** Contractual ZDR terms change, or British-English drafting quality/latency clearly favors the other.

### KTD-7 — Companion audio codec: Opus (speech, ~12–16 kbps)

- **Choice.** Encode standalone companion capture as Opus mono at 16 kHz, ~12–16 kbps, buffered in a dedicated flash-encrypted partition.
- **Rationale.** Opus is the open standard for low-bitrate speech, is available on ESP32-S3, and keeps 90 minutes near 8–11 MB, which fits the 16 MB flash budget beside two OTA app images and NVS (decision R6). Raw 16 kHz PCM (~173 MB/90 min) cannot fit (Req 19.20, 3.21).
- **Alternative.** Speex/ADPCM (simpler, worse quality per bit) or AAC (licensing, heavier).
- **Switch trigger.** Opus encode CPU/RAM on the ESP32-S3 proves too costly, or the WER spike (Spike-B) shows the bitrate must rise beyond the flash budget.

### Confirmed platform facts (verified)

- **Windows system-audio capture** uses WASAPI loopback; **macOS 14.2+** uses the public [Core Audio process-tap API](https://www.recall.ai/blog/core-audio-taps) (`AudioHardwareCreateProcessTap` / `CATapDescription`), with ScreenCaptureKit as the pre-14.2 path — consistent with the macOS 14.2 floor (Req 1.2, 5.4).
- **ESP-IDF v6.0** moves to Mbed TLS v4.0 with PSA Crypto as the primary interface per Espressif's [v6.0 migration guide](https://docs.espressif.com/projects/esp-idf/en/latest/esp32s3/migration-guides/release-6.x/6.0/security.html). Req 3.22 mandates **Mbed TLS 4.1 LTS or later**, so the firmware must pin an ESP-IDF v6.x release that bundles 4.1+ (see Open Issue OI-1).
- **ESP32-S3 Secure Boot v2** uses RSA-3072 RSA-PSS with SHA-256 fixed in ROM (no ECDSA/Ed25519 option); the Atom_Security_Profile Ed25519/ECDSA-P-256 signature applies *additionally* to OTA manifests (decision R12, Req 3.19–3.20).

