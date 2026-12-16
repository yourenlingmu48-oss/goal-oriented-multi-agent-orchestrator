# System Architecture

## 1. Layered Topology

The system separates user conversation, orchestration control, delegated task execution, LLM runtime bridging, and durable state:

```mermaid
flowchart TD
    USER[User]
    GPT[OpenAI Custom GPT]
    WEBHOOKS[n8n Webhooks<br/>start / continue / action / poll]
    MAIN[Main Orchestrator V36.49<br/>383 Nodes]
    WORKER[Worker Agent V29.28<br/>123 Nodes]
    BRIDGE[Node.js / Express Bridge<br/>bridge/server.mjs :8000]
    SDK[@openai/codex-sdk]
    DB[(Supabase)]
    USER <--> GPT
    GPT <--> WEBHOOKS
    WEBHOOKS <--> MAIN
    MAIN <--> WORKER
    MAIN <--> BRIDGE
    WORKER <--> BRIDGE
    BRIDGE --> SDK
    MAIN <--> DB
    WORKER <--> DB
```

## 2. Execution & Finalization Lifecycle

```mermaid
stateDiagram-v2
    [*] --> RequestReceived: Webhook Ingress
    RequestReceived --> LockAndNonce: acquire_task_lock_and_verify + verify_and_rotate_nonce
    LockAndNonce --> IntentResolved: Fast-Path or Multilingual AI
    IntentResolved --> PlanPrepared: Architect V36.49 + Tool Catalog
    PlanPrepared --> NeedsApproval: needs_approval / api_key_needed
    NeedsApproval --> TasksQueued: reset_and_insert_tasks RPC
    TasksQueued --> WorkerExecution: Single-Claim CAS -> V29.28
    WorkerExecution --> WorkerSOS: worker_sos Wait / Rescue
    WorkerSOS --> WorkerExecution: Resumed or Requeued
    WorkerExecution --> ValidationAndMerge: All Tasks Completed
    ValidationAndMerge --> FinalPolished: Batched Transitions + Global Editor
    FinalPolished --> UnconfirmedFinal: Read-After-Write Proof
    UnconfirmedFinal --> Completed: User Confirmation CAS
    Completed --> [*]
```

## 3. Component Responsibilities

### Custom GPT Ingress Layer
- Routes natural-language instructions and polling requests via `codex-start`, `codex-continue`, `codex-action`, and `codex-poll`.
- Maintains server-side project identity recovery across conversations using stored actor aliases, conversation prefixes, and content/recency scoring.

### Main Orchestrator — V36.49 (383 Nodes)
- **State Ownership**: Owns global state transitions across `needs_approval`, `api_key_needed`, `processing`, `merging`, `unconfirmed_final_report`, `completed`, `aborted`, `worker_error`, `architect_error`, `worker_sos_wait`, and `execution_timeout`.
- **Cross-Section Boundary**: Explicitly forbids Workers from merging sibling sections; cross-chapter integration, transition generation, and global QA run exclusively in Main.
- **Incremental Research & Editorial Patching**: Supports `targeted_reuse` and `target_patch` modes that splice revised sections into verified baselines while enforcing byte-for-byte non-target preservation and URL grounding.

### Worker Agent — V29.28 (123 Nodes)
- **Delegated Scope**: Executes single-section tasks (`target_section`) with approved tool metadata (`[AGI_TASK_META_JSON]`, `[AGI_SELECTED_TOOLS_JSON]`).
- **Idempotent Blackboard Handoff**: Uses deterministic UUIDv5-style hashing over normalized event keys to prevent duplicate `shared_blackboard` entries.
- **Preflight & Security**: Rejects localhost/private CIDR targets (`Validate Dynamic API Request`), enforces approved host contracts, and strips credentials before persisting errors.

### Local Codex Bridge — `bridge/server.mjs` (79 Lines)
- Express server listening on port `8000` exposing `POST /api/agent/run` and `POST /run-agent` with `50mb` JSON limit.
- Configured with 15-minute (`900,000ms`) request/response/socket/keepAlive timeouts and `901,000ms` headersTimeout to support deep reasoning runs without premature HTTP drops.

### Supabase Persistence & RPCs
- **Tables**: `project_state`, `tasks`, `shared_blackboard`, `api_vault` (plus `tool_specs`, `task_debug_logs`, and light projection views).
- **RPCs**: `acquire_task_lock_and_verify`, `verify_and_rotate_nonce`, `reset_and_insert_tasks`, `bulk_upsert_api_vault`.
