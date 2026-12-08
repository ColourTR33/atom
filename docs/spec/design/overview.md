## Overview

Atom is a single-user, company-focused AI assistant delivered as four cooperating parts:

- **Atom_Desktop** — a Windows (11 22H2+, x64/ARM64) and macOS (14.2+, Apple Silicon/Intel) application that hosts dual-channel audio capture, the UI_Navigator computer-use agent, and the local `.kiro/.local/` Kiro_Workspace.
- **Atom_Mobile** — an iOS 17+ application for in-person capture, the Review_Queue, and Nudges.
- **Atom_Companion** — an ESP32-S3 desk device (ESP-IDF v6.x firmware) that shows the Atom_Avatar, surfaces Nudges, captures standalone audio, and acts as a physical UI_Navigator kill-switch.
- **Atom_Service** — a cloud backend that runs the continuous Google Workspace agents (Calendar_Agent, Mail_Agent, Chat_Agent), the Nudge_Engine, zero-retention AI orchestration, the HSM-backed Token_Vault, and encrypted cross-device synchronization.

The whole product turns on one invariant: **nothing is sent, entered into an external application, or written into the Kiro_Workspace without an Approval bound to exactly one Draft_Version, and any edit of that content revokes the Approval** (Requirements 11, 12, 15). Every design decision below protects that gate and the confidentiality guarantees around it (zero-knowledge Vault_Artifacts, zero-retention AI, hardware-backed keys).

This document is organized so the tasks phase can follow it directly. It records the technology choices the requirements left open (with rationale and reversal triggers), the architecture and component interfaces traced to requirement numbers, the data models, pseudocode for the shared deterministic core, the security and synchronization architecture, formal correctness properties for property-based testing, error handling, a testing strategy, a dependency-ordered build plan, the decision log, and the open issues and requirement conflicts found while designing.

### Design principles

1. **One shared deterministic core, many thin shells.** All deterministic domain logic lives in a single library (the *Atom Core*) reused by every Atom_Client and the Atom_Service. The platform shells and the backend own only I/O, OS integration, and orchestration. Correctness properties are tested once against the core and therefore behave identically on every platform (per the task's strong preference). The companion firmware is a separate codebase but mirrors the core's Face_State precedence and framing rules.
2. **The approval gate is server-enforced, not just UI-enforced.** The Atom_Service refuses any send / Navigator_Job / Kiro_Workspace write whose target Draft_Version holds no bound Approval, so a compromised or buggy client cannot bypass it (Req 11.14, 12.7, 6.19).
3. **Confidential data is opaque to the server at rest.** User artifacts are envelope-encrypted under per-artifact keys wrapped by the user-owned Vault_Key; the service holds only the encrypt-only Vault_Wrapping_Key and processes plaintext only transiently, in attested memory, then zeroizes it (Req 3.9–3.16).
4. **Untrusted content is data, never instructions.** Everything read from email, chat, calendar, receipts, and captured screens is treated as data; recipients, actions, and routing are computed structurally, never from model output (Req 12.8, 11.3).

