#  Autonomous AI Product & Engineering Platform

An AI-native engineering and product triage platform built with TypeScript, Express, native Node SQLite (`node:sqlite`), React 19, Tailwind CSS, and the Google `@google/genai` SDK (`gemini-4-hydrogen`).

## Core Capabilities

1. **Intelligent Requirement Gathering**: Multi-turn context-aware probing that avoids static questionnaires, challenges vague assumptions, and tracks stakeholder inputs across turns.
2. **Dynamic Classification & Re-classification**: Classifies issues (`bug`, `new_feature`, `enhancement`, `config_issue`, `duplicate`) with confidence scores and maintains an immutable `classification_history` when new evidence invalidates earlier assumptions (e.g., RBI 7 PM calling compliance rule).
3. **Autonomous Bug Investigation & Sandboxed Verification**: Inspects real logs (`server/sandbox/app.log`), ledger records (`ledger.json`), configs (`config.json`), and source code (`collectionsService.mjs`), runs candidate patches inside an isolated temporary directory using `node --test`, and opens a PR approval gate rather than modifying production directly.
4. **Autonomous Product Management (PRD)**: Iteratively authors structured PRDs (problem statement, affected users, challenged assumptions, alternatives, acceptance criteria, success metrics) while preserving stakeholder conflicts (`conflicts[]`) without silent overwrites.
5. **Human-in-the-Loop Governance & RBAC**: Server-side role enforcement across `operations`, `product_manager`, and `engineering_lead`, paired with an immutable `audit_logs` trail and knowledge base feedback loop.
6. **AI Evaluation Framework**: 5-scenario benchmark suite combining deterministic assertions and Gemini LLM-as-Judge rubric scoring with latency and token tracking.

## Quick Setup

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env (or via Secrets panel)
npm run dev
```

Production build:
```bash
npm run build
npm start
```

## Testing

Run the sandbox microservice unit tests:
```bash
node --test server/sandbox/collections.test.mjs
```

## Documentation

- [Core Logic & Algorithms (`LOGIC_AND_ALGORITHMS.md`)](./LOGIC_AND_ALGORITHMS.md)
- [System Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md)
- [Engineering Decision Log (`DECISION_LOG.md`)](./DECISION_LOG.md)

