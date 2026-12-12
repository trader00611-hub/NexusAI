# Engineering Decision Log

| Date | Area | Options Considered | Decision Made | Reasoning & Trade-offs |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-12 | Agent Framework | LangGraph / CrewAI vs Native `@google/genai` loop | Native `@google/genai` ReAct loop | Eliminates opaque framework abstractions, keeps exact control over `functionCall` / `functionResponse` parts, latency measurement, and error propagation. |
| 2026-12-12 | Database | In-memory arrays vs Postgres vs `node:sqlite` | Native `node:sqlite` (`DatabaseSync`) | Zero external daemon required, ACID transactions, WAL mode, parameterized statements, and instant portability for reviewers cloning from GitHub. |
| 2026-12-12 | Sandbox Execution | Live file mutation vs `os.tmpdir()` isolated test runner | Isolated `mkdtempSync` + `execFileSync` | Prevents AI patches from corrupting workspace files or executing shell commands; enforces `engineering_lead` approval before merging passing diffs. |
| 2026-12-12 | Conflict Handling | Latest-wins overwrite vs Conflict-preserving PRD log | Conflict-preserving `prd_document.conflicts[]` | Ensures regulatory/compliance objections are never silently overwritten by later stakeholder messages; forces explicit PM resolution. |
| 2026-12-12 | Evaluation | Manual spot checks vs Deterministic + LLM-as-Judge suite | Hybrid Eval Runner (`server/eval.ts`) | Combines objective checks (classification match, test runner failure catch) with structured Gemini rubric grading for response quality. |
