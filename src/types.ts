export type UserRole = 'operations' | 'product_manager' | 'engineering_lead';

export type IssueClassification =
  | 'unclassified'
  | 'bug'
  | 'new_feature'
  | 'enhancement'
  | 'config_issue'
  | 'duplicate';

export type IssueStatus =
  | 'intake'
  | 'investigating'
  | 'awaiting_approval'
  | 'resolved'
  | 'escalated'
  | 'reopened';

export interface ClassificationHistoryEntry {
  from: IssueClassification;
  to: IssueClassification;
  confidence: number;
  reasoning: string;
  timestamp: string;
}

export interface PrdConflict {
  id: string;
  topic: string;
  stakeholder_a: string;
  position_a: string;
  stakeholder_b: string;
  position_b: string;
  status: 'unresolved' | 'resolved';
  resolution_note?: string;
  detected_at: string;
}

export interface PrdDocument {
  version: number;
  problem_statement: string;
  affected_users: string[];
  business_impact: string;
  proposed_solution: string;
  challenged_assumptions: string[];
  alternatives_explored: string[];
  edge_cases: string[];
  acceptance_criteria: string[];
  success_metrics: string[];
  agreed_decisions: string[];
  conflicts: PrdConflict[];
  approval_status: 'draft' | 'pending_approval' | 'approved';
  updated_at: string;
}

export interface TestSuiteResult {
  passed: boolean;
  total: number;
  passed_count: number;
  failed_count: number;
  target_file: string;
  output: string;
  ran_at: string;
}

export interface IssueRecord {
  id: string;
  title: string;
  description: string;
  reporter_name: string;
  reporter_role: UserRole;
  status: IssueStatus;
  classification: IssueClassification;
  classification_confidence: number;
  classification_reasoning: string;
  classification_history: ClassificationHistoryEntry[];
  root_cause: string | null;
  proposed_fix_diff: string | null;
  proposed_fix_file: string | null;
  proposed_fix_code: string | null;
  pr_status: 'none' | 'pending_review' | 'merged' | 'rejected';
  test_results: TestSuiteResult | null;
  prd_document: PrdDocument | null;
  stakeholders: string[];
  blocker: string | null;
  follow_up_notes: string | null;
  duplicate_of_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ToolCallTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result_summary: string;
  duration_ms: number;
  ok: boolean;
}

export interface MessageRecord {
  id: string;
  issue_id: string;
  role: 'user' | 'assistant' | 'system';
  sender_name: string;
  sender_role: UserRole | 'agent';
  content: string;
  tool_calls: ToolCallTrace[];
  reasoning_summary: string | null;
  latency_ms: number | null;
  token_estimate: number | null;
  created_at: string;
}

export interface KnowledgeDoc {
  id: string;
  doc_type: 'resolved_bug' | 'product_doc' | 'historical_prd' | 'business_rule' | 'feedback_correction';
  title: string;
  content: string;
  tags: string[];
  source_issue_id: string | null;
  created_at: string;
}

export interface ApprovalRequest {
  id: string;
  issue_id: string;
  action_type: 'apply_code_fix' | 'approve_prd' | 'override_compliance' | 'escalate_ticket' | 'create_engineering_ticket';
  title: string;
  summary: string;
  required_role: UserRole;
  payload: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  issue_id: string | null;
  actor_name: string;
  actor_role: UserRole | 'agent' | 'system';
  action: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface EvalRunRecord {
  id: string;
  scenario_id: string;
  scenario_name: string;
  input_prompt: string;
  expected_classification: string;
  actual_classification: string;
  tool_calls_used: string[];
  score: number;
  passed: boolean;
  rubric_feedback: string;
  latency_ms: number;
  token_estimate: number;
  created_at: string;
}

export interface RoleActor {
  role: UserRole;
  name: string;
  title: string;
}

export const ROLE_ACTORS: Record<UserRole, RoleActor> = {
  operations: {
    role: 'operations',
    name: 'Ananya Sharma',
    title: 'Collections Operations Lead',
  },
  product_manager: {
    role: 'product_manager',
    name: 'Rohan Verma',
    title: 'Senior Product Manager',
  },
  engineering_lead: {
    role: 'engineering_lead',
    name: 'Vikram Nair',
    title: 'Staff Software Engineer',
  },
};
