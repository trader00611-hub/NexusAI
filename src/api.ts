import type {
  ApprovalRequest,
  AuditLogRecord,
  EvalRunRecord,
  IssueRecord,
  KnowledgeDoc,
  MessageRecord,
  TestSuiteResult,
  UserRole,
} from './types.ts';

async function apiFetch<T>(url: string, role: UserRole, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-user-role': role,
      ...(options.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getHealth: (role: UserRole) => apiFetch<{ status: string; geminiConfigured: boolean }>('/api/health', role),
  listIssues: (role: UserRole) => apiFetch<{ issues: IssueRecord[] }>('/api/issues', role),
  getIssueDetail: (role: UserRole, id: string) =>
    apiFetch<{
      issue: IssueRecord;
      messages: MessageRecord[];
      approvals: ApprovalRequest[];
      auditLogs: AuditLogRecord[];
    }>(`/api/issues/${encodeURIComponent(id)}`, role),
  createIssue: (role: UserRole, payload: { title: string; description: string; autoInvestigate?: boolean }) =>
    apiFetch<{ issue: IssueRecord; messages: MessageRecord[]; approvals: ApprovalRequest[] }>('/api/issues', role, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  sendMessage: (role: UserRole, issueId: string, content: string) =>
    apiFetch<{
      issue: IssueRecord;
      assistantMessage: MessageRecord;
      messages: MessageRecord[];
      approvals: ApprovalRequest[];
      auditLogs: AuditLogRecord[];
    }>(`/api/issues/${encodeURIComponent(issueId)}/messages`, role, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),
  validateIssue: (role: UserRole, issueId: string, outcome: 'confirmed' | 'reopen', notes: string) =>
    apiFetch<{ issue: IssueRecord; messages: MessageRecord[] }>(
      `/api/issues/${encodeURIComponent(issueId)}/validate`,
      role,
      {
        method: 'POST',
        body: JSON.stringify({ outcome, notes }),
      }
    ),
  simulateFailingPatch: (role: UserRole, issueId: string) =>
    apiFetch<{
      issue: IssueRecord;
      messages: MessageRecord[];
      approvals: ApprovalRequest[];
      auditLogs: AuditLogRecord[];
    }>(`/api/issues/${encodeURIComponent(issueId)}/simulate-failing-patch`, role, {
      method: 'POST',
    }),
  resolveApproval: (role: UserRole, approvalId: string, decision: 'approved' | 'rejected', notes: string) =>
    apiFetch<{
      approval: ApprovalRequest;
      issue: IssueRecord;
      messages: MessageRecord[];
      auditLogs: AuditLogRecord[];
    }>(`/api/approvals/${encodeURIComponent(approvalId)}/resolve`, role, {
      method: 'POST',
      body: JSON.stringify({ decision, notes }),
    }),
  listKnowledge: (role: UserRole) => apiFetch<{ docs: KnowledgeDoc[] }>('/api/knowledge', role),
  addKnowledge: (
    role: UserRole,
    payload: { doc_type: KnowledgeDoc['doc_type']; title: string; content: string; tags: string; source_issue_id?: string }
  ) =>
    apiFetch<{ doc: KnowledgeDoc }>('/api/knowledge', role, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listAuditLogs: (role: UserRole) => apiFetch<{ logs: AuditLogRecord[] }>('/api/audit', role),
  getSandbox: (role: UserRole) =>
    apiFetch<{
      files: Array<{ name: string; size: number; content: string }>;
      logs: string[];
      testResult: TestSuiteResult;
    }>('/api/sandbox', role),
  runSandboxTests: (role: UserRole) => apiFetch<{ testResult: TestSuiteResult }>('/api/sandbox/run-tests', role, { method: 'POST' }),
  resetSandbox: (role: UserRole) => apiFetch<{ testResult: TestSuiteResult }>('/api/sandbox/reset', role, { method: 'POST' }),
  listEvals: (role: UserRole) => apiFetch<{ runs: EvalRunRecord[] }>('/api/evals', role),
  runEvals: (role: UserRole) => apiFetch<{ runs: EvalRunRecord[] }>('/api/evals/run', role, { method: 'POST' }),
};
