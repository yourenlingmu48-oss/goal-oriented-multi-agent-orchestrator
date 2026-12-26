# Goal-Oriented Multi-Agent Orchestrator

A local multi-agent orchestration system connecting **OpenAI Custom GPT, n8n, a Node.js / OpenAI Codex SDK bridge, and Supabase**.

The system coordinates goal interpretation, dynamic planning, task decomposition, dependency-aware delegated execution, state management, deterministic validation, and bounded error recovery across modular workflow components.

> **Implementation and Evidence Note**
>
> This repository contains the verified Node.js bridge source (`bridge/server.mjs`, 79 lines) and sanitized n8n workflow reference exports for **Main V36.49** (383 nodes) and **Worker V29.28** (123 nodes).
>
> Sensitive deployment-specific values (Supabase project URLs, credential IDs, Slack channels, webhook IDs, workflow IDs, and `pinData`) have been redacted for public publication. The repository strictly separates source-code evidence, workflow structure inspection, recorded execution metadata, static validation, and simulation results.

---

## 1. Project Overview

Rather than relying on a single monolithic prompt, the system enforces a structured orchestration contract:

1. A user submits natural-language objectives or continuation commands through an **OpenAI Custom GPT**.
2. The Custom GPT communicates with **n8n Main Orchestrator (V36.49)** via dedicated webhooks (`codex-start`, `codex-continue`, `codex-action`, `codex-poll`).
3. The Main workflow resolves multilingual intent, executes planning & API readiness checks, and enforces optimistic locking and session-nonce rotation via Supabase RPCs.
4. Dependency-ready tasks are claimed atomically (`queued -> dispatching`) and launched individually to **n8n Worker Agent (V29.28)**.
5. Both Main and Worker invoke the local **Node.js / Express bridge** (`bridge/server.mjs`) using `@openai/codex-sdk` for long-running reasoning (15-minute timeout support).
6. **Supabase** persists project state, task queues, shared blackboard entries, tool specifications, and API vault metadata.
7. Upon completion, Main executes batched cross-chapter transitions, runs **Global Editor AI** QA with URL grounding & Markdown integrity checks, and verifies read-after-write persistence.

## 2. System Architecture

```mermaid
flowchart TD
    U[User] <--> GPT[OpenAI Custom GPT]
    GPT <--> N8N[Local n8n Webhooks]
    N8N --> MAIN[Main Orchestrator V36.49<br/>383 Nodes]
    MAIN <--> WORKER[Worker Agent V29.28<br/>123 Nodes]
    MAIN <--> BRIDGE[Node.js / Express Bridge<br/>bridge/server.mjs :8000]
    WORKER <--> BRIDGE
    BRIDGE --> SDK[OpenAI Codex SDK]
    MAIN <--> DB[(Supabase Persistence & RPCs)]
    WORKER <--> DB
    DB --- PS[project_state]
    DB --- TASKS[tasks]
    DB --- BB[shared_blackboard]
    DB --- VAULT[api_vault / tool_specs]
```

See [architecture.md](architecture.md) for component responsibilities and the state transition diagram.

## 3. Repository Structure

```text
goal-oriented-multi-agent-orchestrator/
├── README.md
├── architecture.md
├── .gitignore
├── LICENSE
├── bridge/
│   └── server.mjs
├── workflows/
│   ├── main-orchestrator-v36.49.json
│   └── worker-agent-v29.28.json
├── docs/
│   └── harness-and-validation-design.md
└── examples/
    └── execution-trace-sample.md
```

## 4. Core Components (Verified Against Artifacts)

### Local Node.js / Codex SDK Bridge (`bridge/server.mjs`)
| Property | Inspected Implementation |
| :--- | :--- |
| **Runtime / Framework** | Node.js + Express (`express.json({ limit: "50mb" })`) |
| **SDK** | `@openai/codex-sdk` (`skipGitRepoCheck: true`) |
| **Source Length** | 79 lines |
| **Listening Port** | `8000` |
| **Routes** | `POST /api/agent/run` and `POST /run-agent` |
| **Timeouts** | 15 minutes (`900,000ms` socket/request/keepAlive; `901,000ms` headersTimeout) |
| **Compatibility** | Multi-shape response wrapper (`result_text`, `text`, `answer`, `data.outputs`) & model guard |

### n8n Main Orchestrator (`workflows/main-orchestrator-v36.49.json` — 383 Nodes)
- **Ingress & Multilingual Control Plane**: Normalizes free-form commands across languages into ordered `operations[]` with deterministic fast-paths for common actions.
- **Session & Concurrency Protection**: Executes `acquire_task_lock_and_verify` and `verify_and_rotate_nonce` RPCs with stale-lock recovery and duplicate-replay suppression.
- **Dynamic Planning & Targeted Patching**: Supports `plan_history` revision tracking, structural plan patching (`remove`, `replace`, `add`, `move`), and targeted final-document editing without touching non-target sections.
- **Single-Launch Parallel Scheduler**: Claims one dependency-ready task per `Execute Sub-workflow` invocation to avoid multi-item async launch loss while running Workers concurrently.
- **Fail-Closed Finalization**: Aggregates boundary transitions in a single batch call (`文章接続AI`), runs `Global Editor AI`, validates URL grounding & Markdown syntax, and proves persistence via read-after-write checks.

### n8n Worker Agent (`workflows/worker-agent-v29.28.json` — 123 Nodes)
- **Strict Startup Contract**: Validates parent mapping, build version (`V29.28`), and exact 3-tuple CAS (`id + project_id + task_key`) before entering the reasoning loop.
- **Bounded Phase Budgets & Gates**: Separates `search`, `reader`, and reserved `synthesis` budgets; blocks private/local hosts (SSRF preflight) and repeated identical requests via FNV-1a fingerprinting.
- **Safe-Retry Circuit Breaker**: Distinguishes idempotent GET/HEAD/Idempotency-Key retries (with Retry-After jitter backoff) from uncertain non-idempotent mutations (`unknown_outcome`).
- **Secret Redaction & Fault Injection**: Deep recursive secret scrubbing on error paths (`Parse Error Analysis`) and authorized synthetic fault gates (`Fault Gate Worker Brain`, `Fault Gate External API`, `Fault Gate Main Callback`) without shortening production timeouts.

## 5. Evidence & Version Separation

- **V36.49 / V29.28 Artifacts (Included)**: Inspected node counts are **383 nodes** (Main) and **123 nodes** (Worker). Worker metadata preserves `live_execution_1898_completed: true` (5 Distinct Reader targets, 0 Blackboard duplicates).
- **V36.38 Historical Validation Scope**: Prior static inspection recorded 380 Main nodes, 112 Worker nodes, 0 dangling connections, 0 JS syntax failures, 498 parsed expressions, and a dependency scheduler simulation. These historical metrics apply strictly to the V36.38 validation scope and are not conflated with V36.49/V29.28.
- **Sanitization Boundary**: Sanitized exports are reference artifacts and are not one-click deployable until Supabase tables, RPCs, credentials, and local Codex SDK authentication are configured.

See [docs/harness-and-validation-design.md](docs/harness-and-validation-design.md) and [examples/execution-trace-sample.md](examples/execution-trace-sample.md) for design details and execution traces.

## 6. License

MIT License. See [LICENSE](LICENSE).



---

## 7. Implementation & Environment Notes (Production Hardening)

To ensure transparency for architectural review, the following environmental and runtime boundaries apply to the published reference exports:

1. **Model Aliases (`gpt-5.6-luna`)**: 
   - The string `"gpt-5.6-luna"` referenced in workflow execution nodes represents an internal environment-specific model/reasoning effort alias mapped via the local Codex bridge. In public deployment, this should be mapped to the target OpenAI or open-weight model supported by the local runtime.
2. **Local Bridge Security Boundary (`bridge/server.mjs`)**:
   - The Express bridge (`server.mjs`, listening on port `8000`) is explicitly architected for secure, container-internal host communication (e.g., Docker `host.docker.internal`). For public exposition, strict production hardening is required—including binding to `127.0.0.1`, enforcing API key / Bearer token validation, and narrowing the 50mb payload limit.
3. **Timeout Hierarchy**:
   - Request and socket timeouts across the system maintain a strict hierarchy: Express socket/request timeouts are set to 15 minutes (`900,000ms`), headers timeout to `901,000ms`, and n8n HTTP node timeout properties are bounded up to 30 minutes (`1,800,000ms`) to accommodate deep reasoning cycles without premature HTTP truncation.
4. **Version Alignment**:
   - Reference artifacts maintain strict metadata tracking between Main Orchestrator (**V36.49**) and Worker Agent (**V29.28**), enforcing deterministic 3-tuple CAS (`id + project_id + task_key`) and parent workflow contract validation before execution.
