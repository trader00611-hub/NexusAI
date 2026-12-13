# 2-Minute Interview Demo Script

1. **0:00 – 0:20 (Problem & Architecture):**
   "Meridian Agent solves ambiguous operational and product requests without manual engineering triage. Built with React 19, Express, native `node:sqlite`, and Google Gemini function calling, every action is stored in SQLite with full auditability."
2. **0:20 – 0:50 (Scenario 1 — Autonomous Bug Fix & Sandboxed PR):**
   "When Operations reports that collection numbers show ₹45,200 instead of ₹25,000, the agent queries our knowledge base, inspects `app.log` and `collectionsService.mjs`, spots both the missing `SETTLED` filter and UTC-to-IST boundary bug, tests a patch in an isolated `/tmp` directory via `node --test` (5/5 passing), and opens an Engineering Lead approval gate instead of changing production directly."
3. **0:50 – 1:15 (Scenario 3 — Dynamic Re-Classification):**
   "When Operations asks to 'fix' calls blocked after 7 PM, the agent checks `config.json` and `RBI-COL-2024-7PM`, re-classifies it from a bug to an intentional compliance rule in `classification_history`, and refuses unauthorized bypasses."
4. **1:15 – 1:40 (Scenario 2 & 4 — PM Discovery & Stakeholder Conflict):**
   "For vague requests like 'add AI for productivity', it probes baseline metrics (48s post-call wrap-up) before generating a PRD. When two stakeholders disagree on PII masking, both positions are preserved inside `conflicts[]` without overwriting agreed decisions."
5. **1:40 – 2:00 (Safety, RBAC & Evaluations):**
   "Server-side RBAC blocks non-engineers with HTTP 403, GitHub Actions verifies every push (`npm test`), and the Evaluations tab scores all 5 scenarios using deterministic assertions plus Gemini LLM-as-Judge."
