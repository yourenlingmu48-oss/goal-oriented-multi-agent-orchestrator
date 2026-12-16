# Harness Engineering and Validation Design

This document details the deterministic engineering controls implemented inside Main V36.49 (383 nodes) and Worker V29.28 (123 nodes).

## 1. Concurrency, Locking & Identity Invariants
- **Project Mutation Locking**: Mutation endpoints (`start_task`, `continue_task`, `resolve_error`) acquire an exclusive lock via `acquire_task_lock_and_verify`. Stale interactive locks older than 10 minutes are safely detected and cleared only after identity verification.
- **Session Nonce Rotation**: Every interactive state transition rotates `session_nonce` via `verify_and_rotate_nonce`. Duplicate stale-nonce replays are suppressed via `idempotency_key` matching against `interaction_history`.
- **Compare-and-Set (CAS) State Machine**: Task transitions strictly filter by `id + project_id + task_key + expected_status` (`matchType: "allFilters"`):
  - Claim: `queued -> dispatching`
  - Worker Start: `dispatching -> running` (verified by exact readback before AI execution)
  - Completion: `running -> completed` (only after deterministic blackboard verification)
  - SOS / Retry: `running -> worker_sos -> running`

## 2. Scheduler & Execution Loop Safeguards
- **Single-Launch Parallelism**: Main claims and dispatches one dependency-ready task per `Execute Sub-workflow` invocation (`waitForSubWorkflow: false`), then immediately re-snapshots to launch subsequent independent tasks concurrently without losing child executions.
- **Phase Budgets**: Worker dynamically reserves at least 1 final turn for synthesis (`search + reader <= max_worker_loops - 1`).
- **No-Progress Fingerprinting**: `Merge API Result` computes FNV-1a hashes of normalized `(action, service, canonicalUrl, body)` and response payloads to terminate redundant loops immediately.
- **Safe-Retry vs Unknown Outcome**: Circuit breaker permits up to 2 jitter-backed retries on 408/425/429/5xx only for GET/HEAD/OPTIONS or explicit `Idempotency-Key` calls, while blocking auto-retries on uncertain mutations (`unknown_outcome: true`).

## 3. Security, SSRF Preflight & Secret Hygiene
- **SSRF & Host Contract Guard**: `Validate Dynamic API Request` blocks `localhost`, `127.0.0.1`, `::1`, private IPv4/IPv6 ranges, and mismatches against approved `tool_execution_metadata` hostnames.
- **Recursive Secret Redaction**: `Parse Error Analysis` recursively traverses objects (depth <= 5), strips `api_key/token/password/secret` keys, and scrubs `sk-*`, `Bearer`, and query-string secrets from raw AI text before storing diagnostics.
- **Authorized Fault Injection**: Worker fault gates activate only when `fault_injection_authorized === "true"` and a specific `test_fault_case` is provided, leaving production timeouts untouched.

## 4. Document Quality & Patch Validation
- **Targeted Final Revision Splicing**: `Validate Final Revision` enforces label/heading alignment, prevents sibling/ancestor overwriting, repairs malformed duplicated-URL Markdown links, verifies all newly introduced URLs against stored Worker evidence, and rejects edits that alter non-target sections.
- **Read-After-Write Finalization Proof**: Both full finalization and targeted revisions read back `project_state` and verify `final_report` hashes, `document_quality_validation.valid`, and `finalization_trace_version: "v36.49"` before responding.
