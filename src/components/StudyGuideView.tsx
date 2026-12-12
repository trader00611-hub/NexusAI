import React from 'react';

export const StudyGuideView: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-2">
        <h2 className="text-xl font-bold text-slate-900">System Architecture, Algorithms &amp; Interview Study Guide</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Complete engineering breakdown of Meridian Agent — built from first principles using TypeScript, Express, native Node SQLite (`node:sqlite`), React 19, Tailwind CSS, `@google/genai` function calling, and an isolated `node --test` sandbox runner.
        </p>
      </div>

      {/* Stage Mapping */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <h3 className="text-base font-semibold text-slate-900">1. Seven-Stage Architecture Breakdown</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
          <div className="p-4 border border-slate-200 rounded-md space-y-1">
            <div className="font-semibold text-slate-900">Stage 1 — Foundation (`server/db.ts`, `src/types.ts`)</div>
            <p className="text-slate-600">
              Normalized relational SQLite schema with WAL journaling and foreign keys across 6 tables: `issues`, `messages`, `knowledge_base`, `approval_requests`, `audit_logs`, and `eval_runs`. Every query uses parameterized prepared statements to block SQL injection.
            </p>
          </div>
          <div className="p-4 border border-slate-200 rounded-md space-y-1">
            <div className="font-semibold text-slate-900">Stage 2 — Frontend Workbench (`src/components/*`)</div>
            <p className="text-slate-600">
              3-pane operational workbench: active request queue, live reasoning/tool-call stream, and tabbed inspector for classification history, unified diffs, PRD conflicts, and Human-in-the-Loop approvals.
            </p>
          </div>
          <div className="p-4 border border-slate-200 rounded-md space-y-1">
            <div className="font-semibold text-slate-900">Stage 3 — Gemini Integration (`server/agent.ts`)</div>
            <p className="text-slate-600">
              Server-side `@google/genai` SDK using `gemini-4-hydrogen` with `ThinkingLevel.MEDIUM`, `FunctionDeclaration` schemas, and strict API key isolation (`process.env.GEMINI_API_KEY` never leaves the Node server).
            </p>
          </div>
          <div className="p-4 border border-slate-200 rounded-md space-y-1">
            <div className="font-semibold text-slate-900">Stage 4 — Intelligent Agents (`SYSTEM_INSTRUCTION` + Loop)</div>
            <p className="text-slate-600">
              Dynamic multi-turn ReAct loop (up to 7 tool steps per user turn). Separates Bug Resolution mode (logs → code → sandbox test → PR gate) from PM Discovery mode (challenge assumptions → alternatives → versioned PRD).
            </p>
          </div>
          <div className="p-4 border border-slate-200 rounded-md space-y-1">
            <div className="font-semibold text-slate-900">Stage 5 — Memory &amp; Sandbox Tools (`server/sandboxRunner.ts`)</div>
            <p className="text-slate-600">
              7 real tools: `search_knowledge_base`, `inspect_sandbox_logs`, `read_sandbox_source`, `test_sandbox_patch`, `update_issue_state`, `upsert_prd_document`, and `request_human_approval`. Code patches are tested in `os.tmpdir()` via `node --test`.
            </p>
          </div>
          <div className="p-4 border border-slate-200 rounded-md space-y-1">
            <div className="font-semibold text-slate-900">Stage 6 — Testing, Safety &amp; Evaluations (`server/eval.ts`)</div>
            <p className="text-slate-600">
              Server-side RBAC (`operations`, `product_manager`, `engineering_lead`), immutable audit logs, mandatory PR approval gates, and a 5-scenario Evaluation Suite combining deterministic assertions with Gemini LLM-as-Judge scoring.
            </p>
          </div>
        </div>
      </section>

      {/* Core Algorithms */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
        <h3 className="text-base font-semibold text-slate-900">2. Core Algorithms Explained for Interviews</h3>
        <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
          <div>
            <span className="font-semibold text-slate-900">A. ReAct Tool-Calling Loop (`runAgentTurn` in `server/agent.ts`):</span>{' '}
            Maintains a bounded `for (step = 0..6)` loop passing conversation history + issue snapshot + `FunctionDeclaration[]` to Gemini. Whenever the model emits `functionCalls`, the server executes each tool locally, preserves the model&apos;s `candidateContent` (including `thoughtSignature`), appends matching `functionResponse` parts by `call.id`, and loops until the model produces a grounded natural-language conclusion.
          </div>
          <div>
            <span className="font-semibold text-slate-900">B. Dynamic Re-Classification State Machine (`update_issue_state`):</span>{' '}
            Instead of locking an issue&apos;s category on turn 1, every classification update compares `nextClassification !== current.classification` and appends an immutable transition record (`from`, `to`, `confidence`, `reasoning`, `timestamp`) to `classification_history`. This directly handles Scenario 3 (when a reported "7 PM dialer bug" is proven by KB + `config.json` to be an RBI compliance rule).
          </div>
          <div>
            <span className="font-semibold text-slate-900">C. Conflict-Preserving PRD Versioning (`upsert_prd_document`):</span>{' '}
            Prevents silent overwrites by merging `agreed_decisions` via set-union (`new Set([...prev, ...next])`) while appending contradictory stakeholder inputs into a dedicated `conflicts[]` array and automatically raising an `approve_prd` gate for the Product Manager.
          </div>
          <div>
            <span className="font-semibold text-slate-900">D. Isolated Sandbox Patch Verification (`runSandboxTests`):</span>{' '}
            Uses `fs.mkdtempSync` + `fs.cpSync` to clone `server/sandbox` into a disposable `/tmp` directory, applies the AI&apos;s candidate patch there, runs `execFileSync(process.execPath, ['--test', '--test-reporter=tap', ...])` with an 8-second timeout and no shell interpolation, parses TAP output, and deletes the temp folder in `finally`. Even if a patch passes, `applyApprovedSandboxPatch` refuses to write unless an `engineering_lead` approves the PR gate and test files themselves are write-protected.
          </div>
        </div>
      </section>

      {/* Decision Log */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
        <h3 className="text-base font-semibold text-slate-900">3. Architectural Decision Log &amp; Trade-offs</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                <th className="py-2.5 px-3">Decision</th>
                <th className="py-2.5 px-3">Options Considered</th>
                <th className="py-2.5 px-3">Chosen &amp; Why</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              <tr>
                <td className="py-2.5 px-3 font-medium text-slate-900">Agent Orchestration</td>
                <td className="py-2.5 px-3">LangGraph / CrewAI vs Native `@google/genai` ReAct Loop</td>
                <td className="py-2.5 px-3">Native `@google/genai` tool loop: zero framework lock-in, full control over state machine, error propagation, and exact token/latency measurement.</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-medium text-slate-900">Persistence Engine</td>
                <td className="py-2.5 px-3">In-memory JSON vs Postgres vs `node:sqlite`</td>
                <td className="py-2.5 px-3">Native `node:sqlite` (`DatabaseSync`) with WAL mode: zero-config ACID relational persistence, portable across local dev, GitHub, and single-container deploy.</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-medium text-slate-900">Code Execution Safety</td>
                <td className="py-2.5 px-3">Direct `fs.writeFile` in repo vs Temp-dir `node --test` + RBAC PR Gate</td>
                <td className="py-2.5 px-3">Temp-dir `mkdtempSync` + `execFileSync` (no shell) + RBAC gate ensures AI cannot corrupt production files or bypass failing tests.</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-medium text-slate-900">KB Retrieval</td>
                <td className="py-2.5 px-3">Vector DB vs Weighted Keyword Scorer</td>
                <td className="py-2.5 px-3">Weighted lexical scorer over SQLite for deterministic low-latency retrieval at small-to-medium doc scale; clean interface to swap in `gemini-embedding-2` later.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* GitHub & Deployment */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
        <h3 className="text-base font-semibold text-slate-900">4. GitHub &amp; Deployment Checklist</h3>
        <pre className="p-4 bg-slate-900 text-slate-100 rounded-md text-xs font-mono overflow-x-auto leading-relaxed">
{`# 1. Initialize Git and push to GitHub (never commit .env or *.db)
git init
git add .
git commit -m "feat: autonomous AI product & engineering agent with sandboxed test verification"
git branch -M main
git remote add origin https://github.com/<your-username>/meridian-agent.git
git push -u origin main

# 2. Local run & production build
npm install
export GEMINI_API_KEY="your_key"
npm run build && npm start   # Runs on http://localhost:3000`}
        </pre>
      </section>
    </div>
  );
};
