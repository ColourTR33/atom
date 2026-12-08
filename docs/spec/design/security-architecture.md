## Security Architecture

### Key hierarchy

```mermaid
graph TB
  subgraph "Client hardware keystore (TPM 2.0 / Secure Enclave)"
    SE["non-exportable device key"]
    VK["Vault_Key (256-bit, user-owned)"]
    MTLSK["mTLS private key"]
    SESS["session credentials"]
  end
  VWK["Vault_Wrapping_Key (public, encrypt-only)"]
  subgraph "Per artifact"
    PAK["per-artifact AES-256-GCM key"]
    CT["artifact ciphertext"]
  end
  SE --> VK
  SE --> MTLSK
  SE --> SESS
  VK -->|derives/publishes| VWK
  PAK -->|encrypts| CT
  VK -->|unwraps| PAK
  VWK -->|wraps (service + companion)| PAK
```

- **Vault_Key** is generated on-device, lives only inside the client's TPM 2.0 / Secure Enclave as a non-exportable key (or as data sealed by one), and is never sent to the service or the companion in any form the recipient can decrypt (Req 3.5/3.9). On Windows it is a TPM-bound CNG key via the Platform Crypto Provider; DPAPI-without-TPM is explicitly non-compliant (Req 3.5). On Apple platforms it is a Secure Enclave key.
- **Vault_Wrapping_Key** is the encrypt-only public counterpart. The service and the companion use it to wrap per-artifact keys they generate, so they can write artifacts they can never read back (decision R2, Req 3.12). Only a device holding the Vault_Key can unwrap.
- **Per-artifact keys** are fresh AES-256-GCM keys, one per Vault_Artifact, stored only in wrapped form beside the ciphertext (Req 3.10–3.12).
- **Loss semantics**: if every copy of the Vault_Key is wiped or lost, all Vault_Artifacts are permanently unreadable — no recovery path through the service, a companion, Google re-auth, or a new client (Req 3.35). Sign-out and account-deletion flows warn before wiping the last copy (Req 14.12).

### Transient plaintext on the service (zero-retention processing)

The service reads Vault_Artifact plaintext only (a) from a client that supplies it for one ZDR request, or (b) from the capturing companion streaming live during a meeting capture (Req 3.13). Processing runs inside a Confidential VM / Confidential Space boundary (memory-encrypted, attested). When any inference/transcription/sync step ends — completed, failed, or cancelled — its plaintext buffers are zeroized before release, using `atom-core`'s `zeroize`-backed buffers (Req 3.14). Everything the service stores at rest is ciphertext: Vault_Artifacts under wrapped per-artifact keys (Req 3.12), and other state (Review_Queue, Nudge, Audit) under service-managed AES-256-GCM (Req 3.15).

### Token_Vault

Google OAuth refresh tokens live only in the Cloud HSM-backed Token_Vault (Req 3.7), never released to any client or companion (Req 3.8), partitioned per Scope_Group so revoking one leaves the others intact (Req 2.7/2.8). Account deletion revokes each grant with Google first, purges tokens once Google confirms or 23 hours pass, then erases everything else — a resumable saga that resumes at its first incomplete step (Req 16.12).

### Device certificates and mTLS

Every IP connection (including local-network) is mutually authenticated with a per-device Device_Certificate chaining to the service CA, within validity, and unrevoked; a request without one is denied (Req 3.2–3.4). A companion Device_Certificate authorizes only the Companion_Action_Set (Req 28 in R19 terms): a request for anything else, or any approval-bearing request, is denied with a specific error (Req 19.28/19.30). Certificates are 90-day; the companion rotates its own key and requests a replacement when ≤30 days remain (Req 22.4/22.5/22.19). The service detects concurrent use of one certificate across connections and forces re-pairing (Req 22.20), and rate-limits to 60 requests per rolling 60 s excluding active-capture chunk uploads (Req 22.17).

### Companion trust chain

```mermaid
graph LR
  ROM["ESP32-S3 ROM\nSecure Boot v2 (RSA-3072 RSA-PSS, SHA-256)"] --> APP["signed firmware image"]
  APP --> OTAV["OTA manifest verify\n(Ed25519 / ECDSA P-256, Atom_Security_Profile)"]
  OTAV --> RUN["running firmware"]
  EFUSE["eFuse key digests + flash-encryption key"] --> ROM
  EFUSE --> XTS["XTS-AES-256 flash encryption"]
```

Secure Boot v2 (RSA-3072 RSA-PSS with SHA-256, fixed in ROM) gates what boots; the Atom_Security_Profile Ed25519/ECDSA-P-256 signature is verified *additionally* on each OTA manifest before activation (decision R12, Req 3.19/3.20). Flash is XTS-AES-256 encrypted with an eFuse-bound key, so a raw read returns ciphertext for the private key, Wi-Fi credential, and buffered audio (Req 3.21). Crypto runs through PSA Crypto on Mbed TLS 4.1 LTS+ (Req 3.22, subject to Open Issue OI-1). The companion validates the service certificate chain against its stored CA before transmitting, and on failure buffers audio and shows `Error` (Req 3.24/3.25). Dual OTA partitions with a post-update health window give rollback; a version rolled back three times is blocked (Req 1.13, 23.1/23.10).

### BLE and local links

Pairing requires BLE Secure Connections (LESC) with Numeric Comparison (shown on the companion touchscreen) or OOB confirmation (Req 3.26/3.27, 22.1). Every application-layer BLE payload is additionally AES-256-GCM encrypted (Req 3.28). The companion Stop_Button signal travels over BLE/LAN directly to the desktop, never through the service, so it halts the Navigator even fully offline (Req 19.25/19.26, 4.23).

### Privacy previews and local lock

Private notification previews reduce OS and companion Nudge headers to type/category only (Req 3.29/3.30). After 15 minutes idle, a client hides content and requires Windows Hello / Touch ID / Face ID, while keeping the recording indicator and pause/resume/stop operable during a capture (Req 3.31). Five failed unlocks wipe session credentials (keeping the mTLS key and Vault_Key) and force full Google re-auth (Req 3.32/3.33).

