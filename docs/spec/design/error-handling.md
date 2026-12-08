## Error Handling

Error handling follows one rule: **fail closed on anything that touches confidentiality, the approval gate, or external entry, and degrade gracefully on everything else.** Errors are modeled as typed results in `atom-core` and surfaced to the user with a cause, never swallowed.

### Fail-closed paths

- **Keystore unavailable** (TPM/Secure Enclave absent/disabled): reject the credential write, store nothing elsewhere, report the unavailable keystore (Req 3.6); block sign-in with a message on a device with neither keystore (Req 3.34).
- **Transport cannot meet TLS 1.3 + mTLS**: cancel the transmission and retain the data locally (Req 3.3); the service denies any request lacking a valid Device_Certificate (Req 3.4) and any companion request outside the Companion_Action_Set or bearing a revoked/expired/concurrent certificate (Req 19.28, 22.14/22.20).
- **AI destination not on the ZDR allow-list, or list unreadable**: block before any content leaves, fail the operation, and write a no-content Audit_Log entry (Req 16.15).
- **Approval gate**: any send/entry/write whose Draft_Version holds no bound Approval is blocked and the item stays in the Review_Queue (Req 11.14, 12.7, 6.19).
- **Kiro_Workspace guard-chain failure** (FDE inactive, `.gitignore` missing the exclusion, guard hooks absent, or a tracked path): write nothing, retain artifacts, suspend materialization, and raise a Nudge naming the failed check (Req 21.9); abandon a write whose file changed mid-write and re-merge onto the new base (Req 21.37).
- **Note_Serializer / manifest parse**: reject non-conforming frontmatter with the first bad line (Req 6.15) and unquoted `projector_code` with file and line (Req 21.22), modifying nothing.

### Graceful-degradation paths

- **Scope ungranted/paused**: make only the dependent features non-interactive with a stated cause; keep independent features working; hold (never drop) affected Nudges, Review_Queue items, and Navigator_Jobs until re-authorization (Req 2.2/2.3/2.10/2.12).
- **Google credential rejected**: one Nudge within 60 s, pause that scope's processing, resume and close on re-auth (Req 2.9–2.11).
- **Capture faults**: on audio-input loss >10 s, retain audio recorded so far, alert on client and companion, and mark the Transcript partial if unrecovered (Req 5.14–5.18); on free storage <500 MB offline, end the capture keeping prior audio and alert (Req 15.5); on companion flash full, end the standalone capture keeping prior audio and alert on companion and clients (Req 5.22, 19.23).
- **Transcription failure**: retain audio for the retention period and show a failure indication (Req 5.19/5.20).
- **Navigator halts** (validation warning, read-back mismatch, unexpected modal, missing save-as-draft control, or a partial-match existing row): activate no save/submit control, capture a diagnostic screenshot, and return the item for re-approval with the halt reason and per-line entry status (Req 4.34–4.36, 4.38); mark a run unconfirmed if the process dies mid-run and offer retry (≤3) or return (Req 4.29/4.30); de-duplicate against existing rows on retry (Req 4.31/4.32).
- **Send rejected by Gmail/Chat**: return the draft unsent with the Approval revoked and the provider's error reason recorded (Req 11.15/11.16).
- **Firmware update failure**: keep the prior image, report whether the time limit elapsed or signature verification failed, roll back on a bad post-update health window, and block a thrice-rolled-back version (Req 1.16/1.17, 23.1/23.10/23.11).
- **Companion offline / display fault**: render `Offline`, keep capture controls, Stop_Button, and delivered Nudge headers working, and on display fault convey Face_State on the LED_Ring alone and report the fault (Req 23.7/23.8, 24.19).

### Audit and recovery

Every approve/edit/discard, send, Navigator run, Kiro write, sync cycle, AI generation, and blocked-AI-destination writes an append-only Audit_Log entry within 5 s (offline: within 5 s of reconnect); the log rejects modification/deletion outside expiry or account erasure (Req 12.9–12.16, 16.15). Resumable sagas (account deletion, certificate rotation, offline queue drain) persist their progress and resume at the first incomplete step after a crash.

