## Architecture

### System context

```mermaid
graph TB
  subgraph "User devices"
    WIN["Atom_Desktop (Windows)\nUI_Navigator, capture, Kiro_Workspace"]
    MAC["Atom_Desktop (macOS)\nUI_Navigator, capture, Kiro_Workspace"]
    IOS["Atom_Mobile (iOS)\ncapture, queue, nudges"]
    ESP["Atom_Companion (ESP32-S3)\nface, nudges, capture, kill-switch"]
  end
  subgraph "Atom_Service (GCP)"
    API["mTLS API gateway\n(Device_Certificate auth)"]
    AGENTS["Workspace agents\nCalendar / Mail / Chat"]
    NUDGE["Nudge_Engine"]
    SYNC["Sync_Engine"]
    AIORCH["AI orchestrator\n(ZDR gate)"]
    VAULT["Token_Vault (Cloud HSM)"]
    STORE["Per-account encrypted store\n(ciphertext only)"]
    CONF["Confidential processing\n(transient plaintext, zeroized)"]
  end
  subgraph "External"
    GW["Google Workspace\nCalendar / Gmail / Chat"]
    PS["Google Cloud Pub/Sub"]
    STT["Deepgram STT (ZDR)"]
    LLM["Anthropic Claude (ZDR)"]
    APNS["APNs"]
    EXT["Projector PSA / expense portal\n(driven by UI_Navigator)"]
  end

  WIN <-->|mTLS/TLS1.3| API
  MAC <-->|mTLS/TLS1.3| API
  IOS <-->|mTLS/TLS1.3| API
  ESP <-->|mTLS direct or BLE bridge| API
  ESP -.BLE LESC.-> WIN
  ESP -.BLE LESC.-> MAC
  ESP -.BLE LESC.-> IOS

  GW -->|watch| PS --> AGENTS
  GW -->|calendar push webhook| AGENTS
  AGENTS --> VAULT
  AIORCH --> STT
  AIORCH --> LLM
  NUDGE --> APNS --> IOS
  API --> SYNC --> STORE
  CONF --- AIORCH
  WIN -->|drives| EXT
  MAC -->|drives| EXT
```

Key boundaries:

- Every IP connection in the diagram is TLS 1.3 with the Atom_Security_Profile cipher suite and mutual-TLS device authentication (Req 3.1–3.4). The companion reaches the service either directly over Wi-Fi or through a paired client's BLE bridge (Req 1.9).
- Google Workspace changes arrive by push only (Gmail/Chat through Pub/Sub, Calendar through a watch webhook); the agents never poll on a timer for freshness (they renew watch channels before expiry).
- The AI orchestrator is the only path to external STT/LLM, and it refuses any destination not on the ZDR allow-list (Req 16.1, 16.15).
- Plaintext user content exists on the service only inside the confidential-processing boundary and only for one zero-retention request, after which its buffers are zeroized (Req 3.13–3.14).

### The Atom Core (shared library)

```mermaid
graph LR
  subgraph "atom-core (Rust)"
    NS["Note_Serializer"]
    YM["Manifest YAML codec"]
    CSV["CSV codec"]
    TS["Timesheet math\n(round, overlap split)"]
    NR["Nudge_Rank comparator"]
    MN["Merchant normalize + dup"]
    SLUG["Slug sanitizer"]
    SYNCR["Sync conflict resolver"]
    ATM["Action-tracker merge"]
    FS["Face_State precedence"]
    IDK["Idempotency / at-most-once"]
    MODEL["Canonical domain types"]
  end
  WINff["Windows shell (.NET)"] --> MODEL
  MACff["macOS/iOS shell (Swift)"] --> MODEL
  SVCff["Atom_Service (Rust)"] --> MODEL
  FW["Companion firmware (C, separate)\nmirrors FS rules"] -.contract tests.-> FS
```

The core is pure: it performs no I/O, holds no clock of its own (callers pass timestamps and time zones), and is deterministic given its inputs. This is what lets a single property-based test suite certify behavior for all platforms. The companion firmware re-implements only the Face_State precedence and "never hide recording / `PRESS TO STOP`" rules in C; a shared cross-language contract-test vector set (generated from the core) keeps the two in agreement.

### Atom_Service internal architecture

```mermaid
graph TB
  GWH["Calendar watch webhook"] --> ING["Ingestion workers"]
  PSUB["Pub/Sub (Gmail, Chat)"] --> ING
  ING --> AGT["Workspace agents\n(Calendar/Mail/Chat)"]
  AGT --> NE["Nudge_Engine"]
  AGT --> RQ["Review_Queue service"]
  NE --> DEL["Delivery (APNs + companion events)"]
  RQ --> GATE["Approval gate\n(server-enforced)"]
  GATE --> SENDER["Mail/Chat senders"]
  GATE --> NAVQ["Navigator_Job queue\n(per Designated_Workstation)"]
  GATE --> AUD["Audit_Log (append-only, WORM)"]
  SE["Sync_Engine"] --> ST["Encrypted state store"]
  AIO["AI orchestrator (ZDR gate)"] --> CP["Confidential processing"]
  TV["Token_Vault (Cloud HSM)"] --- AGT
  ALL["All inbound"] --> MTLS["mTLS + Device_Certificate\nrevocation / rate-limit check"]
```

The approval gate sits between the Review_Queue and every effectful subsystem (senders, Navigator queue, Kiro_Workspace writes). No effect path exists that does not pass through it, which is how the central invariant is enforced server-side rather than trusting clients.

### End-to-end approval-gate sequence (the walking skeleton)

```mermaid
sequenceDiagram
  participant C as Atom_Client
  participant RQ as Review_Queue svc
  participant G as Approval gate
  participant S as Sender / Navigator / Workspace writer
  participant A as Audit_Log

  C->>RQ: create draft (Draft_Version v1), no Approval
  C->>RQ: edit -> Draft_Version v2 (revokes any Approval)
  C->>G: approve(itemId, draftId, versionId=v2)
  G->>G: verify Approval binds to exactly v2
  A-->>A: append approve entry (item, type, version, device, UTC)
  C->>S: effect request(versionId=v2)
  S->>G: is there an Approval bound to v2?
  alt bound Approval exists
    G-->>S: yes
    S->>S: perform send / entry / write using v2 content only
    A-->>A: append effect entry (+ Verification_Snapshot ref for Navigator)
  else no bound Approval (edited, revoked, or never approved)
    G-->>S: no
    S-->>C: blocked; item stays in Review_Queue
  end
```

This sequence is the first thing built (Build Plan step 1). It proves the invariant of Req 11.10–11.14, 12.7, and 6.19 before any workflow is layered on.

### Deployment topology

- **Windows / macOS**: single desktop process plus privileged helper components for audio capture, the UI_Navigator input driver, and the low-level input hooks (so the main UI can restart without dropping a capture or an automation run). One desktop per account may be the Designated_Workstation (Req 21.3).
- **iOS**: one app with background audio and BLE background modes; APNs for Nudge delivery (Req 13.1).
- **Companion**: ESP-IDF app with dual OTA partitions, a dedicated encrypted audio-buffer partition, NVS for settings/counters, and a factory partition (Req 1.13, 3.21, 23).
- **Backend**: ingestion workers (Pub/Sub consumers + Calendar webhook), long-running agent workers, the stateless mTLS API, the Sync_Engine, the AI orchestrator with a confidential-processing pool, Cloud HSM (Token_Vault), and an append-only Audit_Log store with WORM retention.

