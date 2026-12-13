# Known Limitations & Unresolved Problems

This document candidly lists current architectural boundaries, unresolved edge cases, and practical constraints in **Meridian Agent**, along with recommended next steps for production hardening.

---

## 1. AI & Model Constraints

| Area | Current Behavior / Limitation | Impact | Planned Next Step |
| :--- | :--- | :--- | :--- |
| **Free-Tier Gemini Quota Limits** | Default reasoning model (`gemini-4-hydrogen`) enforces a strict daily quota (~20 requests/day on free-tier keys). Running the full live 5-scenario eval suite (`EVAL-01..05`) in one burst can trigger `429 RESOURCE_EXHAUSTED`. | Users on free-tier API keys may see fallback responses or rate-limit notices during heavy multi-turn evaluation bursts. | Parallel tool-batching + automatic fallback to `gemini-3.5-flash-lite` + `503` backoff retries are implemented; production should use a billed Gemini tier with per-tenant rate limiting. |
| **LLM-as-Judge Variance** | `EVAL-01..04` use live Gemini generation (`scoreWithGeminiJudge`) rather than frozen snapshots. Subtle prompt-to-prompt wording shifts can vary scores by `±0.05`. | CI cannot run `EVAL-01..04` offline without an active `GEMINI_API_KEY`; CI therefore executes deterministic tests (`npm test`). | Pin model snapshot versions and add a mock-replay VCR mode for offline regression testing of prompts. |
| **Lexical Knowledge Retrieval** | `searchKnowledgeDocs()` (`server/db.ts`) uses normalized keyword tokenization + title weighting over SQLite rows instead of semantic vector similarity. | Queries phrased purely with synonyms that share zero terms with KB titles/tags may score lower. | Replace lexical matching with `gemini-embedding-2` vector embeddings stored in `sqlite-vec` or `pgvector`. |

---

## 2. Security, RBAC & Multi-Tenancy

| Area | Current Behavior / Limitation | Impact | Planned Next Step |
| :--- | :--- | :--- | :--- |
| **Demo Persona Header (`x-user-role`)** | `attachActor()` reads `x-user-role` directly from request headers so evaluators can switch between `operations`, `product_manager`, and `engineering_lead` in one click. | Anyone with API access can set `x-user-role: engineering_lead` manually in `curl` (UI enforces role boundaries per selected persona). | Replace `attachActor()` with signed JWT / OAuth2 session verification where role claims come strictly from a verified identity provider. |
| **No Multi-Tenant Workspace Isolation** | All issues, KB articles, audit logs, and sandbox files share a single workspace database (`data/meridian.db`). | Different teams or organizations cannot maintain isolated ticket queues on the same deployment. | Add `tenant_id` foreign keys across all 6 tables and enforce tenant scoping in middleware. |

---

## 3. Sandbox Execution & Persistence

| Area | Current Behavior / Limitation | Impact | Planned Next Step |
| :--- | :--- | :--- | :--- |
| **OS-Level Process Isolation Only (No Container-in-Container)** | `runSandboxTests()` (`server/sandboxRunner.ts`) clones `server/sandbox/` into `os.tmpdir()` and executes `node --test` via `execFileSync` (no shell, 8s timeout, path confinement). | Protects host workspace files and prevents path traversal, but does not enforce seccomp/network namespaces if an arbitrary untrusted repo were ever plugged in. | Execute candidate patches inside ephemeral Docker/Firecracker microVMs or gVisor sandboxes with `--network=none` and strict memory/CPU cgroups. |
| **Single-File Patch Scope per Tool Call** | `test_sandbox_patch` and `apply_code_fix` operate on one sandbox file at a time (primarily `collectionsService.mjs`). | Multi-file refactors across helper modules and callers cannot be atomically proposed or verified in a single diff. | Upgrade `proposed_fix_diff` and `runSandboxTests()` to accept an array of `{ filePath, content }` file patches verified atomically. |
| **Ephemeral SQLite on Container Restarts** | `data/meridian.db` writes to local disk inside the runtime container. On stateless platforms (Cloud Run / Render free tier), container restarts reset local state to the seeded demo baseline. | Custom tickets or eval runs created in hosted free-tier previews are not retained across cold container redeploys. | Mount a persistent volume or swap `server/db.ts` behind a repository interface to PostgreSQL / Cloud SQL. |

---

## 4. Known UI / UX Edge Cases

- **Unresolved Evaluation Burst UX**: Triggering `Run Full Eval Suite` runs all 5 scenarios sequentially on the server (`10–25 seconds`). The UI displays a running banner, but does not yet stream per-scenario progress over SSE/WebSockets.
- **Git Push from Sandbox Environment**: Inside hosted AI Studio containers, no user GitHub PAT/SSH credential is stored on disk, so pushing commits from the repo requires using the IDE GitHub sync button or pushing from a local clone.
