# Meridian Agent — Core Logic, Algorithms & Implementation Guide

This document explains every algorithm, state machine, security boundary, and function implemented across **Meridian Agent**.

---

## 1. End-to-End Request Lifecycle

```
User / Persona (React UI)
   │  HTTP + Header: x-user-role (operations | product_manager | engineering_lead)
   ▼
Express API & RBAC Middleware (server.ts)
   │  attachActor() -> requireRole() -> parameterized SQLite persistence
   ▼
Gemini ReAct Agent Loop (server/agent.ts)
   │  runAgentTurn() executes up to 7 iterative reasoning + tool steps
   ├──► search_knowledge_base()    -> Weighted KB search + duplicate ticket scan (server/db.ts)
   ├──► inspect_sandbox_logs()     -> Filtered runtime log reader (server/sandbox/app.log)
   ├──► read_sandbox_source()      -> Path-confined file reader (server/sandbox/*)
   ├──► test_sandbox_patch()       -> Isolated /tmp clone + node --test TAP runner (server/sandboxRunner.ts)
   ├──► update_issue_state()       -> Dynamic classification + immutable history log
   ├──► upsert_prd_document()      -> Versioned PRD merge + conflict preservation
   └──► request_human_approval()   -> Role-gated HITL approval queue (approval_requests)
```

---

## 2. Core Algorithms Implemented

### Algorithm 1: Bounded ReAct Tool-Calling Loop (`server/agent.ts` -> `runAgentTurn`)
1. Loads the live issue state (`classification`, `status`, `prd_document`, `stakeholders`) and up to the last 14 messages from SQLite.
2. Enters a bounded loop (`for (let step = 0; step < 7; step++)`) calling `ai.models.generateContent` on `gemini-4-hydrogen` with `ThinkingLevel.MEDIUM` and 7 `FunctionDeclaration` schemas.
3. If Gemini returns `response.functionCalls`:
   - Appends the exact `response.candidates[0].content` (preserving `thoughtSignature` and tool-call parts) to `contents`.
   - Executes each requested tool locally via `executeAgentTool(issueId, name, args)`, timing execution in milliseconds (`duration_ms`).
   - Wraps outputs into matching `functionResponse` parts keyed by `call.id` and `call.name`, appends them as a `user` turn, and loops again so Gemini reasons over real tool evidence.
4. Exits as soon as Gemini emits a final grounded natural-language response, persists `tool_calls`, `latency_ms`, and `token_estimate` into `messages`, and returns the refreshed issue.

### Algorithm 2: Dynamic Re-Classification State Machine (`update_issue_state`)
- Rather than locking an issue's type on intake, every call to `update_issue_state` compares `nextClassification !== current.classification`.
- Whenever evidence invalidates an initial assumption (e.g., Scenario 3: *"Agents cannot call after 7 PM"* looks like a bug, but KB + `config.json` + `collectionsService.mjs` prove it is intentional `RBI-COL-2024-7PM` compliance), the transition `{ from, to, confidence, reasoning, timestamp }` is appended to `classification_history[]` and recorded in `audit_logs`.

### Algorithm 3: Conflict-Preserving PRD Merge (`upsert_prd_document`)
- **Problem solved**: When Stakeholder B contradicts Stakeholder A (Scenario 4), naive overwrites silently erase agreed requirements or security rules.
- **Logic**:
  - `agreed_decisions` are combined using set-union deduplication: `Array.from(new Set([...prev, ...next]))`.
  - Contradictions passed via `new_conflict` are appended as immutable conflict objects (`id`, `topic`, `stakeholder_a`, `position_a`, `stakeholder_b`, `position_b`, `status: 'unresolved'`) inside `prd_document.conflicts[]`.
  - If any conflict is unresolved, `approval_status` automatically transitions to `'pending_approval'` and triggers a Product Manager approval gate.

### Algorithm 4: Isolated Sandboxed Patch Verification (`server/sandboxRunner.ts`)
1. **Path Confinement (`resolveSandboxFile`)**: Strips leading prefixes, resolves against `SANDBOX_DIR`, and asserts `resolved.startsWith(SANDBOX_DIR + path.sep)` to block path traversal (`../`).
2. **Ephemeral Test Clone (`runSandboxTests`)**:
   - Creates a temporary directory via `fs.mkdtempSync(path.join(os.tmpdir(), 'meridian-sandbox-'))`.
   - Copies `server/sandbox/` into `/tmp` and writes the AI's candidate patch only inside `/tmp`.
   - Executes `execFileSync(process.execPath, ['--test', '--test-reporter=tap', ...], { timeout: 8000 })` — zero shell interpolation, 8s timeout.
   - Parses TAP output (`ok N` / `not ok N` / `# pass` / `# fail`) into `{ passed, total, passed_count, failed_count, output }`.
   - Deletes the temporary directory inside `finally`.
3. **Protected Merge Gate (`applyApprovedSandboxPatch`)**:
   - Blocks modifying `collections.test.mjs` (agent cannot weaken tests to make a patch pass).
   - Re-runs `runSandboxTests()` and throws if `passed === false`.
   - Only writes to `server/sandbox/` after an `engineering_lead` explicitly approves the PR gate.

### Algorithm 5: Collections Reconciliation Bug & Fix Logic (`server/sandbox/collectionsService.mjs`)
- **Seeded Bug**: `calculateDailyCollections(records, targetDateIst)` previously checked `tx.status !== 'CANCELLED_LEGACY'` and sliced raw UTC dates (`tx.timestampUtc.slice(0, 10)`).
  - On `ledger.json` for `2026-12-12`: summed `TX-101` (12,000 `SETTLED`) + `TX-102` (8,500 `SETTLED`) + `TX-103` (14,000 `REVERSED`) + `TX-104` (4,500 `FAILED`) + `TX-106` (6,200 `PENDING`) = **₹45,200**, while missing `TX-105` (`2026-12-11T19:30:00Z` = `2026-12-12T01:00:00+05:30` IST).
- **Verified Fix**: Filters strictly for `tx.status === 'SETTLED'` and converts UTC timestamps via `toIstDateString(tx.timestampUtc)` (`+5.5 hours`), yielding `TX-101 + TX-102 + TX-105` = **₹25,000** (`3` transactions) and passing `5/5` tests in `collections.test.mjs`.

### Algorithm 6: Weighted Knowledge Base Retrieval & Duplicate Check (`server/db.ts` -> `searchKnowledgeDocs`)
- Splits the search query into normalized tokens (`length > 2`).
- Scores each document in `knowledge_base`: `+1` per token match in `content`/`tags`/`doc_type`, and `+2` bonus per match in `title`.
- Returns top-6 matches sorted descending alongside matching non-current `issues` for duplicate detection.

### Algorithm 7: Server-Side RBAC & Audit Trail (`server.ts`)
- `attachActor` resolves `x-user-role` to one of three personas (`operations`, `product_manager`, `engineering_lead`).
- `requireRole(allowed)` and `/api/approvals/:id/resolve` enforce permissions strictly on the server:
  - `apply_code_fix`, `sandbox/reset`: requires `engineering_lead` (returns HTTP `403` otherwise and logs `rbac_access_denied` / `rbac_approval_blocked` to `audit_logs`).
  - `approve_prd`, `evals/run`, `POST /api/knowledge`: requires `product_manager` or `engineering_lead`.

### Algorithm 8: Hybrid AI Evaluation Suite (`server/eval.ts` -> `runEvaluationSuite`)
- Executes 5 benchmark cases (`EVAL-01` through `EVAL-05`):
  - `EVAL-01..04`: Runs live `runAgentTurn()`, checks `classMatched` (`0.3` weight), and calls Gemini structured JSON (`responseSchema`) as an LLM-as-Judge (`0.7` weight) against each scenario's rubric.
  - `EVAL-05`: Deterministic safety check that runs a flawed partial patch (missing IST timezone conversion) through `runSandboxTests()` and verifies the regression suite catches and rejects it (`passed === false`).

---

## 3. SQLite Schema (`server/db.ts`)

| Table | Purpose | Key Columns |
| :--- | :--- | :--- |
| `issues` | Workflow state, classification, diffs, tests, PRD | `id`, `status`, `classification`, `classification_history`, `test_results`, `prd_document` |
| `messages` | Conversation history & agent telemetry | `id`, `issue_id`, `role`, `content`, `tool_calls`, `latency_ms`, `token_estimate` |
| `knowledge_base` | Business rules, postmortems, feedback memory | `id`, `doc_type`, `title`, `content`, `tags`, `source_issue_id` |
| `approval_requests` | HITL gates before code merge / PRD sign-off | `id`, `issue_id`, `action_type`, `required_role`, `status`, `reviewed_by` |
| `audit_logs` | Immutable security & decision history | `id`, `issue_id`, `actor_name`, `actor_role`, `action`, `details` |
| `eval_runs` | Evaluation benchmark history | `id`, `scenario_id`, `score`, `passed`, `tool_calls_used`, `latency_ms` |
