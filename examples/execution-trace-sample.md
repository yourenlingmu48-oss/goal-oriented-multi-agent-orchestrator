# Execution Trace and Verification Notes

This file summarizes verifiable execution metadata and design validations extracted from the workflow artifacts.

## 1. Recorded Worker V29.28 Execution Metadata
Extracted directly from `workflows/worker-agent-v29.28.json` (`meta.v29_25V36_44Compatibility`):

```json
{
  "worker_runtime_build": "V29.25",
  "compatible_main_build": "V36.44",
  "live_execution_1898_completed": true,
  "live_reader_success_count": 5,
  "live_distinct_reader_targets": 5,
  "live_current_run_blackboard_duplicates": 0,
  "canonical_jina_target_dedupe_preserved": true,
  "idempotent_blackboard_writes_preserved": true
}
```

### Key Observations
- **Distinct Target Enforcement**: Canonical URL normalization converted proxy/query variations prior to Jina Reader execution, yielding **5 distinct reader targets** with zero duplicate reads.
- **Idempotent Blackboard Persistence**: Deterministic UUID generation over fingerprinted completion payloads prevented duplicate `shared_blackboard` writes (**0 duplicates**).

## 2. Concurrency & Resilience Patch History (Inspected in Metadata)
- **Single-Launch Scheduler Design (`run_1852` insight)**: Multi-item async sub-workflow batches caused subsequent child items to miss startup; V36.28+ switched to `single_claim_per_execute_subworkflow_call` with 1-second staged background loops to achieve true concurrent Worker execution.
- **Supported Synthetic Fault Injection Cases (`worker-agent-v29.28.json`)**:
  - Brain faults: `WORKER_BRAIN_TIMEOUT`, `WORKER_BRAIN_BAD_JSON`, `WORKER_LOOP_LIMIT`
  - External API faults: `API_401`, `API_403`, `API_404`, `API_429`, `API_500`, `API_503`, `API_TIMEOUT`, `API_CONNECTION_REFUSED`, `READER_EMPTY`
  - Callback faults: `CALLBACK_DROP_ONCE`, `CALLBACK_DROP_EXHAUST` (durable exponential wait retry up to 12 cycles, max 300s).

## 3. Historical V36.38 Static Validation Baseline
- Inspected Main (V36.38): 380 nodes, 498 parsed expressions, 0 duplicate node names, 0 dangling connections, 0 JS syntax failures.
- Inspected Worker (V36.38 scope): 112 nodes, 0 JS syntax failures.
- Current repository exports (Main **V36.49** / Worker **V29.28**) independently measure **383 nodes** and **123 nodes** respectively.
