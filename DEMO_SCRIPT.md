# Meridian Agent — Natural Human Spoken Demo Script (`demo/meridian_agent_demo.mp4`)

- **Video File:** [`demo/meridian_agent_demo.mp4`](./demo/meridian_agent_demo.mp4) (`1280×720` HD + natural human voiceover via `gemini-3.8-flash-tts`)
- **Live App:** [https://meridian-agent-6201.ai.studio/](https://meridian-agent-6201.ai.studio/)

---

### 1. Intro & System Architecture
> "Hey everyone, welcome to Meridian Agent. It's an autonomous AI product and engineering platform built with React, Express, SQLite, and Gemini tool calling. Instead of treating tickets like plain chat, it actually investigates issues and turns them into verified code fixes and product specs."

### 2. Plain-English Intake & Live Workspace
> "First off, anyone can use it, even without a technical background. Here on the Workspace tab, you just explain what's broken in plain English, or click one of the four preset examples. Right above the chat, a simple three-step tracker shows whether your request was received, being checked by AI, or ready for your approval."

### 3. Scenario 1: Autonomous Bug Investigation & Patch Verification
> "Let's see what happens when someone says the collection dashboard numbers look wrong. Meridian doesn't guess. Behind the scenes, it checks the knowledge base, reads runtime logs and ledger records, and spots two real bugs: reversed transactions being summed, and a UTC date mismatch. Then it tests a fix inside an isolated temporary folder until all five unit tests pass."

### 4. Scenarios 2 & 3: Requirement Discovery & 7 PM Compliance Trap
> "What if a request is super vague, like someone saying we need AI to boost productivity? Rather than blindly proposing a chatbot, Meridian challenges assumptions and asks sharp follow-up questions about team bottlenecks. And if someone asks to remove the seven PM calling limit, it checks company policy and config files, catches the RBI compliance rule, refuses the bypass, and reclassifies the ticket automatically."

### 5. Scenario 4: Conflict-Preserving PRDs & RBAC Approval Gates
> "Now, what if two teams disagree? Say Operations wants unmasked borrower phone numbers in CSV exports, while Compliance blocks it under PII policy. Meridian won't overwrite either side. It preserves both positions inside a structured PRD conflict card and holds for Product Manager sign-off. Every approval and code merge is protected by server-side role checks and an immutable audit log."

### 6. Sandbox Microservice, Knowledge Feedback & AI Evaluations
> "You can also open the Sandbox tab anytime to inspect the microservice code, view live logs, run the test suite yourself, or reset the seeded bug for another demo. Once a fix is confirmed, that learning gets saved back into the Knowledge Base, and the Evaluations tab scores all five scenarios using deterministic checks plus a Gemini rubric judge."

### 7. Deployment, CI & Wrap-Up
> "Meridian Agent is live online right now, tested with automated CI, and ready to clone or deploy on Render in a couple of minutes. Thanks so much for watching."
