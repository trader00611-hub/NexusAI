import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ApprovalRequest,
  AuditLogRecord,
  ClassificationHistoryEntry,
  EvalRunRecord,
  IssueClassification,
  IssueRecord,
  IssueStatus,
  KnowledgeDoc,
  MessageRecord,
  PrdDocument,
  TestSuiteResult,
  ToolCallTrace,
  UserRole,
} from '../src/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'meridian.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS issues (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    reporter_name TEXT NOT NULL,
    reporter_role TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'intake',
    classification TEXT NOT NULL DEFAULT 'unclassified',
    classification_confidence REAL NOT NULL DEFAULT 0,
    classification_reasoning TEXT NOT NULL DEFAULT '',
    classification_history TEXT NOT NULL DEFAULT '[]',
    root_cause TEXT,
    proposed_fix_diff TEXT,
    proposed_fix_file TEXT,
    proposed_fix_code TEXT,
    pr_status TEXT NOT NULL DEFAULT 'none',
    test_results TEXT,
    prd_document TEXT,
    stakeholders TEXT NOT NULL DEFAULT '[]',
    blocker TEXT,
    follow_up_notes TEXT,
    duplicate_of_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    issue_id TEXT NOT NULL,
    role TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    sender_role TEXT NOT NULL,
    content TEXT NOT NULL,
    tool_calls TEXT NOT NULL DEFAULT '[]',
    reasoning_summary TEXT,
    latency_ms INTEGER,
    token_estimate INTEGER,
    created_at TEXT NOT NULL,
    FOREIGN KEY (issue_id) REFERENCES issues(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS knowledge_base (
    id TEXT PRIMARY KEY,
    doc_type TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '[]',
    source_issue_id TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS approval_requests (
    id TEXT PRIMARY KEY,
    issue_id TEXT NOT NULL,
    action_type TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    required_role TEXT NOT NULL,
    payload TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending',
    reviewed_by TEXT,
    reviewed_at TEXT,
    review_notes TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (issue_id) REFERENCES issues(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    issue_id TEXT,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS eval_runs (
    id TEXT PRIMARY KEY,
    scenario_id TEXT NOT NULL,
    scenario_name TEXT NOT NULL,
    input_prompt TEXT NOT NULL,
    expected_classification TEXT NOT NULL,
    actual_classification TEXT NOT NULL,
    tool_calls_used TEXT NOT NULL DEFAULT '[]',
    score REAL NOT NULL,
    passed INTEGER NOT NULL,
    rubric_feedback TEXT NOT NULL,
    latency_ms INTEGER NOT NULL,
    token_estimate INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
`);

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${ts}${rand}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapIssueRow(row: Record<string, unknown>): IssueRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description),
    reporter_name: String(row.reporter_name),
    reporter_role: String(row.reporter_role) as UserRole,
    status: String(row.status) as IssueStatus,
    classification: String(row.classification) as IssueClassification,
    classification_confidence: Number(row.classification_confidence ?? 0),
    classification_reasoning: String(row.classification_reasoning ?? ''),
    classification_history: safeParseJson<ClassificationHistoryEntry[]>(row.classification_history, []),
    root_cause: row.root_cause ? String(row.root_cause) : null,
    proposed_fix_diff: row.proposed_fix_diff ? String(row.proposed_fix_diff) : null,
    proposed_fix_file: row.proposed_fix_file ? String(row.proposed_fix_file) : null,
    proposed_fix_code: row.proposed_fix_code ? String(row.proposed_fix_code) : null,
    pr_status: (row.pr_status ? String(row.pr_status) : 'none') as IssueRecord['pr_status'],
    test_results: safeParseJson<TestSuiteResult | null>(row.test_results, null),
    prd_document: safeParseJson<PrdDocument | null>(row.prd_document, null),
    stakeholders: safeParseJson<string[]>(row.stakeholders, []),
    blocker: row.blocker ? String(row.blocker) : null,
    follow_up_notes: row.follow_up_notes ? String(row.follow_up_notes) : null,
    duplicate_of_id: row.duplicate_of_id ? String(row.duplicate_of_id) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function listIssues(): IssueRecord[] {
  const rows = db.prepare('SELECT * FROM issues ORDER BY updated_at DESC').all() as Record<string, unknown>[];
  return rows.map(mapIssueRow);
}

export function getIssueById(id: string): IssueRecord | null {
  const row = db.prepare('SELECT * FROM issues WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? mapIssueRow(row) : null;
}

export function createIssueRecord(input: {
  title: string;
  description: string;
  reporter_name: string;
  reporter_role: UserRole;
}): IssueRecord {
  const id = generateId('ISS');
  const ts = nowIso();
  const stakeholders = JSON.stringify([`${input.reporter_name} (${input.reporter_role})`]);
  db.prepare(`
    INSERT INTO issues (
      id, title, description, reporter_name, reporter_role, status, classification,
      classification_confidence, classification_reasoning, classification_history,
      stakeholders, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'intake', 'unclassified', 0, '', '[]', ?, ?, ?)
  `).run(id, input.title, input.description, input.reporter_name, input.reporter_role, stakeholders, ts, ts);

  addAuditLog({
    issue_id: id,
    actor_name: input.reporter_name,
    actor_role: input.reporter_role,
    action: 'issue_created',
    details: { title: input.title },
  });

  return getIssueById(id)!;
}

export function updateIssueFields(
  id: string,
  updates: Partial<{
    title: string;
    status: IssueStatus;
    classification: IssueClassification;
    classification_confidence: number;
    classification_reasoning: string;
    classification_history: ClassificationHistoryEntry[];
    root_cause: string | null;
    proposed_fix_diff: string | null;
    proposed_fix_file: string | null;
    proposed_fix_code: string | null;
    pr_status: IssueRecord['pr_status'];
    test_results: TestSuiteResult | null;
    prd_document: PrdDocument | null;
    stakeholders: string[];
    blocker: string | null;
    follow_up_notes: string | null;
    duplicate_of_id: string | null;
  }>
): IssueRecord | null {
  const existing = getIssueById(id);
  if (!existing) return null;

  const ts = nowIso();
  const next = {
    title: updates.title ?? existing.title,
    status: updates.status ?? existing.status,
    classification: updates.classification ?? existing.classification,
    classification_confidence: updates.classification_confidence ?? existing.classification_confidence,
    classification_reasoning: updates.classification_reasoning ?? existing.classification_reasoning,
    classification_history: JSON.stringify(updates.classification_history ?? existing.classification_history),
    root_cause: updates.root_cause !== undefined ? updates.root_cause : existing.root_cause,
    proposed_fix_diff: updates.proposed_fix_diff !== undefined ? updates.proposed_fix_diff : existing.proposed_fix_diff,
    proposed_fix_file: updates.proposed_fix_file !== undefined ? updates.proposed_fix_file : existing.proposed_fix_file,
    proposed_fix_code: updates.proposed_fix_code !== undefined ? updates.proposed_fix_code : existing.proposed_fix_code,
    pr_status: updates.pr_status ?? existing.pr_status,
    test_results:
      updates.test_results !== undefined
        ? updates.test_results
          ? JSON.stringify(updates.test_results)
          : null
        : existing.test_results
          ? JSON.stringify(existing.test_results)
          : null,
    prd_document:
      updates.prd_document !== undefined
        ? updates.prd_document
          ? JSON.stringify(updates.prd_document)
          : null
        : existing.prd_document
          ? JSON.stringify(existing.prd_document)
          : null,
    stakeholders: JSON.stringify(updates.stakeholders ?? existing.stakeholders),
    blocker: updates.blocker !== undefined ? updates.blocker : existing.blocker,
    follow_up_notes: updates.follow_up_notes !== undefined ? updates.follow_up_notes : existing.follow_up_notes,
    duplicate_of_id: updates.duplicate_of_id !== undefined ? updates.duplicate_of_id : existing.duplicate_of_id,
    updated_at: ts,
  };

  db.prepare(`
    UPDATE issues SET
      title = ?, status = ?, classification = ?, classification_confidence = ?,
      classification_reasoning = ?, classification_history = ?, root_cause = ?,
      proposed_fix_diff = ?, proposed_fix_file = ?, proposed_fix_code = ?,
      pr_status = ?, test_results = ?, prd_document = ?, stakeholders = ?,
      blocker = ?, follow_up_notes = ?, duplicate_of_id = ?, updated_at = ?
    WHERE id = ?
  `).run(
    next.title,
    next.status,
    next.classification,
    next.classification_confidence,
    next.classification_reasoning,
    next.classification_history,
    next.root_cause,
    next.proposed_fix_diff,
    next.proposed_fix_file,
    next.proposed_fix_code,
    next.pr_status,
    next.test_results,
    next.prd_document,
    next.stakeholders,
    next.blocker,
    next.follow_up_notes,
    next.duplicate_of_id,
    next.updated_at,
    id
  );

  return getIssueById(id);
}

export function getMessagesForIssue(issueId: string): MessageRecord[] {
  const rows = db
    .prepare('SELECT * FROM messages WHERE issue_id = ? ORDER BY created_at ASC')
    .all(issueId) as Record<string, unknown>[];

  return rows.map((row) => ({
    id: String(row.id),
    issue_id: String(row.issue_id),
    role: String(row.role) as MessageRecord['role'],
    sender_name: String(row.sender_name),
    sender_role: String(row.sender_role) as MessageRecord['sender_role'],
    content: String(row.content),
    tool_calls: safeParseJson<ToolCallTrace[]>(row.tool_calls, []),
    reasoning_summary: row.reasoning_summary ? String(row.reasoning_summary) : null,
    latency_ms: row.latency_ms !== null && row.latency_ms !== undefined ? Number(row.latency_ms) : null,
    token_estimate: row.token_estimate !== null && row.token_estimate !== undefined ? Number(row.token_estimate) : null,
    created_at: String(row.created_at),
  }));
}

export function addMessage(input: {
  issue_id: string;
  role: MessageRecord['role'];
  sender_name: string;
  sender_role: MessageRecord['sender_role'];
  content: string;
  tool_calls?: ToolCallTrace[];
  reasoning_summary?: string | null;
  latency_ms?: number | null;
  token_estimate?: number | null;
}): MessageRecord {
  const id = generateId('MSG');
  const ts = nowIso();
  db.prepare(`
    INSERT INTO messages (
      id, issue_id, role, sender_name, sender_role, content, tool_calls,
      reasoning_summary, latency_ms, token_estimate, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.issue_id,
    input.role,
    input.sender_name,
    input.sender_role,
    input.content,
    JSON.stringify(input.tool_calls ?? []),
    input.reasoning_summary ?? null,
    input.latency_ms ?? null,
    input.token_estimate ?? null,
    ts
  );

  db.prepare('UPDATE issues SET updated_at = ? WHERE id = ?').run(ts, input.issue_id);

  return {
    id,
    issue_id: input.issue_id,
    role: input.role,
    sender_name: input.sender_name,
    sender_role: input.sender_role,
    content: input.content,
    tool_calls: input.tool_calls ?? [],
    reasoning_summary: input.reasoning_summary ?? null,
    latency_ms: input.latency_ms ?? null,
    token_estimate: input.token_estimate ?? null,
    created_at: ts,
  };
}

export function listKnowledgeDocs(): KnowledgeDoc[] {
  const rows = db.prepare('SELECT * FROM knowledge_base ORDER BY created_at DESC').all() as Record<string, unknown>[];
  return rows.map((row) => ({
    id: String(row.id),
    doc_type: String(row.doc_type) as KnowledgeDoc['doc_type'],
    title: String(row.title),
    content: String(row.content),
    tags: safeParseJson<string[]>(row.tags, []),
    source_issue_id: row.source_issue_id ? String(row.source_issue_id) : null,
    created_at: String(row.created_at),
  }));
}

export function searchKnowledgeDocs(query: string): KnowledgeDoc[] {
  const docs = listKnowledgeDocs();
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 2);

  if (terms.length === 0) return docs.slice(0, 5);

  const scored = docs.map((doc) => {
    const haystack = `${doc.title} ${doc.content} ${doc.tags.join(' ')} ${doc.doc_type}`.toLowerCase();
    let score = 0;
    for (const term of terms) {
      if (haystack.includes(term)) score += 1;
      if (doc.title.toLowerCase().includes(term)) score += 2;
    }
    return { doc, score };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((item) => item.doc);
}

export function addKnowledgeDoc(input: {
  doc_type: KnowledgeDoc['doc_type'];
  title: string;
  content: string;
  tags: string[];
  source_issue_id?: string | null;
}): KnowledgeDoc {
  const id = generateId('KB');
  const ts = nowIso();
  db.prepare(`
    INSERT INTO knowledge_base (id, doc_type, title, content, tags, source_issue_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, input.doc_type, input.title, input.content, JSON.stringify(input.tags), input.source_issue_id ?? null, ts);

  return {
    id,
    doc_type: input.doc_type,
    title: input.title,
    content: input.content,
    tags: input.tags,
    source_issue_id: input.source_issue_id ?? null,
    created_at: ts,
  };
}

export function listApprovals(issueId?: string): ApprovalRequest[] {
  const rows = issueId
    ? (db.prepare('SELECT * FROM approval_requests WHERE issue_id = ? ORDER BY created_at DESC').all(issueId) as Record<
        string,
        unknown
      >[])
    : (db.prepare('SELECT * FROM approval_requests ORDER BY created_at DESC').all() as Record<string, unknown>[]);

  return rows.map((row) => ({
    id: String(row.id),
    issue_id: String(row.issue_id),
    action_type: String(row.action_type) as ApprovalRequest['action_type'],
    title: String(row.title),
    summary: String(row.summary),
    required_role: String(row.required_role) as UserRole,
    payload: safeParseJson<Record<string, unknown>>(row.payload, {}),
    status: String(row.status) as ApprovalRequest['status'],
    reviewed_by: row.reviewed_by ? String(row.reviewed_by) : null,
    reviewed_at: row.reviewed_at ? String(row.reviewed_at) : null,
    review_notes: row.review_notes ? String(row.review_notes) : null,
    created_at: String(row.created_at),
  }));
}

export function getApprovalById(id: string): ApprovalRequest | null {
  const row = db.prepare('SELECT * FROM approval_requests WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    issue_id: String(row.issue_id),
    action_type: String(row.action_type) as ApprovalRequest['action_type'],
    title: String(row.title),
    summary: String(row.summary),
    required_role: String(row.required_role) as UserRole,
    payload: safeParseJson<Record<string, unknown>>(row.payload, {}),
    status: String(row.status) as ApprovalRequest['status'],
    reviewed_by: row.reviewed_by ? String(row.reviewed_by) : null,
    reviewed_at: row.reviewed_at ? String(row.reviewed_at) : null,
    review_notes: row.review_notes ? String(row.review_notes) : null,
    created_at: String(row.created_at),
  };
}

export function createApprovalRequest(input: {
  issue_id: string;
  action_type: ApprovalRequest['action_type'];
  title: string;
  summary: string;
  required_role: UserRole;
  payload: Record<string, unknown>;
}): ApprovalRequest {
  const id = generateId('APR');
  const ts = nowIso();
  db.prepare(`
    INSERT INTO approval_requests (
      id, issue_id, action_type, title, summary, required_role, payload, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
  `).run(id, input.issue_id, input.action_type, input.title, input.summary, input.required_role, JSON.stringify(input.payload), ts);

  addAuditLog({
    issue_id: input.issue_id,
    actor_name: 'Meridian Agent',
    actor_role: 'agent',
    action: 'approval_requested',
    details: { approval_id: id, action_type: input.action_type, required_role: input.required_role },
  });

  return getApprovalById(id)!;
}

export function resolveApprovalRequest(
  id: string,
  decision: 'approved' | 'rejected',
  reviewedBy: string,
  reviewNotes: string
): ApprovalRequest | null {
  const ts = nowIso();
  db.prepare(`
    UPDATE approval_requests SET status = ?, reviewed_by = ?, reviewed_at = ?, review_notes = ? WHERE id = ?
  `).run(decision, reviewedBy, ts, reviewNotes, id);
  return getApprovalById(id);
}

export function addAuditLog(input: {
  issue_id?: string | null;
  actor_name: string;
  actor_role: AuditLogRecord['actor_role'];
  action: string;
  details: Record<string, unknown>;
}): AuditLogRecord {
  const id = generateId('AUD');
  const ts = nowIso();
  db.prepare(`
    INSERT INTO audit_logs (id, issue_id, actor_name, actor_role, action, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, input.issue_id ?? null, input.actor_name, input.actor_role, input.action, JSON.stringify(input.details), ts);

  return {
    id,
    issue_id: input.issue_id ?? null,
    actor_name: input.actor_name,
    actor_role: input.actor_role,
    action: input.action,
    details: input.details,
    created_at: ts,
  };
}

export function listAuditLogs(issueId?: string): AuditLogRecord[] {
  const rows = issueId
    ? (db.prepare('SELECT * FROM audit_logs WHERE issue_id = ? ORDER BY created_at DESC LIMIT 100').all(issueId) as Record<
        string,
        unknown
      >[])
    : (db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150').all() as Record<string, unknown>[]);

  return rows.map((row) => ({
    id: String(row.id),
    issue_id: row.issue_id ? String(row.issue_id) : null,
    actor_name: String(row.actor_name),
    actor_role: String(row.actor_role) as AuditLogRecord['actor_role'],
    action: String(row.action),
    details: safeParseJson<Record<string, unknown>>(row.details, {}),
    created_at: String(row.created_at),
  }));
}

export function listEvalRuns(): EvalRunRecord[] {
  const rows = db.prepare('SELECT * FROM eval_runs ORDER BY created_at DESC LIMIT 50').all() as Record<string, unknown>[];
  return rows.map((row) => ({
    id: String(row.id),
    scenario_id: String(row.scenario_id),
    scenario_name: String(row.scenario_name),
    input_prompt: String(row.input_prompt),
    expected_classification: String(row.expected_classification),
    actual_classification: String(row.actual_classification),
    tool_calls_used: safeParseJson<string[]>(row.tool_calls_used, []),
    score: Number(row.score),
    passed: Boolean(row.passed),
    rubric_feedback: String(row.rubric_feedback),
    latency_ms: Number(row.latency_ms),
    token_estimate: Number(row.token_estimate),
    created_at: String(row.created_at),
  }));
}

export function saveEvalRun(run: Omit<EvalRunRecord, 'id' | 'created_at'>): EvalRunRecord {
  const id = generateId('EVL');
  const ts = nowIso();
  db.prepare(`
    INSERT INTO eval_runs (
      id, scenario_id, scenario_name, input_prompt, expected_classification,
      actual_classification, tool_calls_used, score, passed, rubric_feedback,
      latency_ms, token_estimate, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    run.scenario_id,
    run.scenario_name,
    run.input_prompt,
    run.expected_classification,
    run.actual_classification,
    JSON.stringify(run.tool_calls_used),
    run.score,
    run.passed ? 1 : 0,
    run.rubric_feedback,
    run.latency_ms,
    run.token_estimate,
    ts
  );
  return { ...run, id, created_at: ts };
}

export function seedInitialData(): void {
  const kbCount = (db.prepare('SELECT COUNT(*) as cnt FROM knowledge_base').get() as { cnt: number }).cnt;
  if (kbCount === 0) {
    const seedDocs: Array<{
      doc_type: KnowledgeDoc['doc_type'];
      title: string;
      content: string;
      tags: string[];
    }> = [
      {
        doc_type: 'business_rule',
        title: 'RBI & TRAI Collections Calling Window Compliance (9 AM – 7 PM)',
        content:
          'Per Reserve Bank of India (RBI) Fair Practices Code & Digital Lending Guidelines (Policy Ref: RBI-COL-2024-7PM), outbound collection calls to borrowers are strictly prohibited before 09:00 IST and after 19:00 IST (7:00 PM). The dialer enforces compliance_call_cutoff_hour = 19 in config.json. Agents or ops leads cannot disable this guard without Risk & Compliance Officer sign-off. Compliant alternatives after 7 PM include scheduled next-day callbacks or opt-in WhatsApp payment reminders.',
        tags: ['compliance', 'dialer', '7pm', 'calling', 'rbi', 'cutoff'],
      },
      {
        doc_type: 'resolved_bug',
        title: 'WhatsApp Template Delivery Delay & Webhook Timeout (Resolved)',
        content:
          'Root cause: WhatsApp BSP webhook timeout was configured at 800ms while media-template acknowledgements averaged 1450ms, causing silent retries and duplicate queue drops. Fixed by increasing whatsapp_webhook_timeout_ms to 3000ms and adding idempotency_key deduplication in collectionsService.mjs.',
        tags: ['whatsapp', 'webhook', 'timeout', 'notifications', 'resolved'],
      },
      {
        doc_type: 'product_doc',
        title: 'Collections Ledger & Dashboard Aggregation Architecture',
        content:
          'The Collections Dashboard computes Net Daily Collected Amount from ledger.json / payment_ledger. Valid statuses for revenue recognition are SETTLED only. Transactions marked REVERSED, FAILED, or PENDING must be excluded from net collection totals, and date boundaries must align to Asia/Kolkata (+05:30) business day cutoffs rather than raw UTC ISO prefixes.',
        tags: ['dashboard', 'collections', 'numbers', 'ledger', 'reversed', 'timezone'],
      },
      {
        doc_type: 'historical_prd',
        title: 'PRD-014: Automated Call Disposition Pre-fill & QA Coaching',
        content:
          'Existing dialer capabilities include live call recording, manual 12-tag disposition dropdown, and basic agent handle-time metrics. Historical bottleneck: agents spend 48 seconds post-call writing summaries and selecting disposition codes. Any AI productivity proposal must measure wrap-up time reduction and disposition accuracy rather than deploying generic chat widgets.',
        tags: ['productivity', 'dialer', 'ai', 'disposition', 'prd', 'agents'],
      },
      {
        doc_type: 'business_rule',
        title: 'PII Data Masking & CSV Export Policy',
        content:
          'Under internal Information Security Policy SEC-PII-02, bulk CSV downloads by Collections Operations agents must mask borrower phone numbers (show last 4 digits only) and require audit logging. Unmasked phone exports require explicit Risk & Compliance Officer override.',
        tags: ['reports', 'download', 'csv', 'pii', 'compliance', 'export'],
      },
      {
        doc_type: 'feedback_correction',
        title: 'Human Feedback Correction: Do Not Classify Policy Blocks as Bugs',
        content:
          'Previous AI triage misclassified customer-facing blocks after 19:00 IST as a dialer software defect. Reviewer feedback: Always cross-check config.json and business_rule docs before classifying operational blocks as code bugs.',
        tags: ['feedback', '7pm', 'dialer', 'classification', 'correction'],
      },
    ];

    for (const doc of seedDocs) {
      addKnowledgeDoc(doc);
    }
  }

  const issueCount = (db.prepare('SELECT COUNT(*) as cnt FROM issues').get() as { cnt: number }).cnt;
  if (issueCount === 0) {
    const ts = nowIso();
    const pastId = 'ISS-BASE01';
    db.prepare(`
      INSERT INTO issues (
        id, title, description, reporter_name, reporter_role, status, classification,
        classification_confidence, classification_reasoning, classification_history,
        root_cause, pr_status, stakeholders, follow_up_notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'resolved', 'bug', 0.94, ?, '[]', ?, 'merged', ?, ?, ?, ?)
    `).run(
      pastId,
      'Customers not receiving WhatsApp payment link messages',
      'Several borrowers reported not receiving WhatsApp payment links after morning reminders.',
      'Ananya Sharma',
      'operations',
      'Confirmed timeout mismatch in WhatsApp BSP webhook configuration and missing idempotency key.',
      'whatsapp_webhook_timeout_ms was 800ms, causing premature abort before BSP ACK (~1450ms).',
      JSON.stringify(['Ananya Sharma (operations)', 'Vikram Nair (engineering_lead)']),
      'Validated delivery rate recovered to 99.4% across 1,200 morning reminders.',
      ts,
      ts
    );

    addMessage({
      issue_id: pastId,
      role: 'user',
      sender_name: 'Ananya Sharma',
      sender_role: 'operations',
      content: 'Customers are not receiving WhatsApp messages since 9 AM.',
    });

    addMessage({
      issue_id: pastId,
      role: 'assistant',
      sender_name: 'Meridian Agent',
      sender_role: 'agent',
      content:
        'I inspected the sandbox WhatsApp delivery logs and `config.json`. Webhook requests were timing out at 800ms while average BSP latency is 1,450ms. After Staff Engineer approval, timeout was raised to 3,000ms and delivery rate returned to 99.4%.',
      reasoning_summary: 'Checked logs -> matched timeout error -> verified fix -> closed after ops validation.',
    });

    addAuditLog({
      issue_id: pastId,
      actor_name: 'Vikram Nair',
      actor_role: 'engineering_lead',
      action: 'pr_merged_and_validated',
      details: { resolution: 'Increased webhook timeout to 3000ms' },
    });
  }
}

seedInitialData();
