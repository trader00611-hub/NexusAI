# Architecture & First-Principles Design

## 1. High-Level Request Lifecycle

```
Browser (React 19) --[x-user-role + JSON]--> Express API (server.ts)
                                                 |
            +------------------------------------+------------------------------------+
            |                                    |                                    |
     SQLite (server/db.ts)               Gemini Agent (server/agent.ts)       Sandbox (server/sandboxRunner.ts)
     - issues                            - ReAct tool loop (<=7 steps)        - Isolated mkdtempSync copy
     - messages & tool_calls             - ThinkingLevel.MEDIUM               - execFileSync(node --test)
     - knowledge_base                    - FunctionDeclarations (7 tools)     - Path traversal confinement
     - approval_requests & audit_logs    - Server-only GEMINI_API_KEY
```

## 2. Database Schema (`server/db.ts`)

- `issues`: Stores issue lifecycle, `classification`, `classification_confidence`, `classification_history` (JSON), `root_cause`, `proposed_fix_diff`, `test_results`, `prd_document`, and `stakeholders`.
- `messages`: Persists conversation turns, `tool_calls` execution traces, latency (`latency_ms`), and token estimates.
- `knowledge_base`: Stores organizational compliance policies, resolved bug postmortems, historical PRDs, and human feedback corrections.
- `approval_requests`: Tracks Human-in-the-Loop gates (`apply_code_fix`, `approve_prd`, `escalate_ticket`) with required RBAC roles.
- `audit_logs`: Immutable event log of every state change, RBAC check, patch test, and approval decision.
- `eval_runs`: Stores benchmark scores, tools invoked, latency, and LLM-as-Judge feedback.

## 3. Known Limitations & Next Improvements

1. **Lexical Knowledge Retrieval**: `searchKnowledgeDocs` currently uses weighted term matching over SQLite rows. For large corpora (>10k docs), replace with `gemini-embedding-2` vector embeddings + cosine similarity.
2. **Header-Based Demo Persona Switcher**: RBAC uses the `x-user-role` header so evaluators can test all three roles immediately. Production deployments should replace `attachActor` with signed JWT/OAuth session verification.
3. **Single-Process SQLite**: `node:sqlite` WAL mode handles concurrent reads cleanly on a single instance; horizontal multi-region scaling would swap `server/db.ts` to PostgreSQL.
