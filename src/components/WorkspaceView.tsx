import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileCode2,
  GitPullRequest,
  RotateCcw,
  Send,
  ShieldCheck,
  Terminal,
  Wrench,
} from 'lucide-react';
import type {
  ApprovalRequest,
  AuditLogRecord,
  IssueRecord,
  MessageRecord,
  UserRole,
} from '../types.ts';
import { ROLE_ACTORS } from '../types.ts';

interface WorkspaceViewProps {
  role: UserRole;
  issues: IssueRecord[];
  selectedIssue: IssueRecord | null;
  messages: MessageRecord[];
  approvals: ApprovalRequest[];
  auditLogs: AuditLogRecord[];
  loadingIssue: boolean;
  sending: boolean;
  errorBanner: string | null;
  onChangeRole: (role: UserRole) => void;
  onSelectIssue: (id: string) => void;
  onSendMessage: (content: string) => Promise<void>;
  onLaunchScenario: (title: string, description: string, scenarioRole?: UserRole) => Promise<void>;
  onResolveApproval: (approvalId: string, decision: 'approved' | 'rejected', notes: string) => Promise<void>;
  onValidateIssue: (outcome: 'confirmed' | 'reopen', notes: string) => Promise<void>;
  onSimulateFailingPatch: () => Promise<void>;
  onAddFeedbackDoc: (title: string, content: string, tags: string) => Promise<void>;
}

const SCENARIO_PRESETS: Array<{
  code: string;
  label: string;
  title: string;
  description: string;
  role: UserRole;
}> = [
  {
    code: 'Example 1',
    label: 'Dashboard numbers look wrong',
    title: 'Collection dashboard showing incorrect numbers',
    description: 'The collection dashboard is showing incorrect numbers.',
    role: 'operations',
  },
  {
    code: 'Example 2',
    label: 'Need help improving team speed',
    title: 'Improve agent productivity with AI',
    description: 'We need AI to improve agent productivity.',
    role: 'operations',
  },
  {
    code: 'Example 3',
    label: 'Calls blocked after 7 PM',
    title: 'Agents unable to call customers after 7 PM',
    description: 'The system is not allowing agents to call customers after 7 PM. Please fix this.',
    role: 'operations',
  },
  {
    code: 'Example 4',
    label: 'Conflicting report rules',
    title: 'Collection reports CSV download policy',
    description:
      'We need an option for collections agents to download daily collection reports as CSV with full customer phone numbers for follow-up.',
    role: 'operations',
  },
];

function formatClassification(value: string): string {
  if (value === 'config_issue') return 'Rule / Configuration';
  if (value === 'new_feature') return 'New Feature';
  if (value === 'unclassified') return 'Under Review';
  return value.replace(/_/g, ' ');
}

function formatPlainStatus(status: string): string {
  if (status === 'intake') return 'Received';
  if (status === 'investigating') return 'AI Checking';
  if (status === 'awaiting_approval') return 'Needs Your Approval';
  if (status === 'resolved') return 'Solved & Closed';
  if (status === 'escalated') return 'Sent to Engineer';
  if (status === 'reopened') return 'Reopened';
  return status.replace(/_/g, ' ');
}

function getStatusTextClass(status: string): string {
  if (status === 'resolved') return 'text-emerald-700';
  if (status === 'awaiting_approval') return 'text-amber-700';
  if (status === 'escalated' || status === 'reopened') return 'text-red-700';
  return 'text-slate-700';
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  role,
  issues,
  selectedIssue,
  messages,
  approvals,
  auditLogs,
  loadingIssue,
  sending,
  errorBanner,
  onChangeRole,
  onSelectIssue,
  onSendMessage,
  onLaunchScenario,
  onResolveApproval,
  onValidateIssue,
  onSimulateFailingPatch,
  onAddFeedbackDoc,
}) => {
  const [quickProblem, setQuickProblem] = useState('');
  const [draft, setDraft] = useState('');
  const [inspectorTab, setInspectorTab] = useState<'overview' | 'code' | 'prd' | 'governance'>('overview');
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [approvalNotes, setApprovalNotes] = useState<Record<string, string>>({});
  const [validationNotes, setValidationNotes] = useState('');
  const [feedbackTitle, setFeedbackTitle] = useState('');
  const [feedbackContent, setFeedbackContent] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const filteredIssues = issues.filter((item) => {
    if (statusFilter === 'all') return true;
    return item.status === statusFilter;
  });

  const handleQuickAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickProblem.trim();
    if (!text || sending) return;
    setQuickProblem('');
    const shortTitle = text.length > 64 ? `${text.slice(0, 61)}...` : text;
    await onLaunchScenario(shortTitle, text);
  };

  const handleSubmitMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setDraft('');
    await onSendMessage(text);
  };

  const handleInjectConflictingStakeholder = async () => {
    if (sending) return;
    await onSendMessage(
      'Wait — as Product/Compliance stakeholder reviewing policy SEC-PII-02, we strictly PROHIBIT unmasked borrower phone numbers in agent CSV downloads. All phone numbers MUST remain masked (XXXXXX1234) and logged. Do not allow unmasked exports.'
    );
  };

  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const activeStep = !selectedIssue
    ? 1
    : selectedIssue.status === 'resolved'
      ? 3
      : pendingApprovals.length > 0 || selectedIssue.status === 'awaiting_approval'
        ? 3
        : 2;

  return (
    <div className="space-y-4">
      {/* Beginner-Friendly Plain-English Ask Box */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="text-base font-semibold text-slate-900">Describe any problem or request in plain English</h1>
            <p className="text-xs text-slate-600 mt-0.5">
              You do not need technical knowledge. Type what went wrong or what feature you need—the assistant checks logs, policies, and code automatically, then tells you the exact next step.
            </p>
          </div>
          <span className="text-xs text-slate-500">Step 1: Ask → Step 2: AI Investigates → Step 3: Approve &amp; Solve</span>
        </div>

        <form onSubmit={handleQuickAsk} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={quickProblem}
            disabled={sending}
            onChange={(e) => setQuickProblem(e.target.value)}
            placeholder="Example: Why are my dashboard collection numbers wrong? or We need to download daily reports..."
            className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={sending || !quickProblem.trim()}
            className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {sending ? 'Investigating...' : 'Solve My Issue'}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-slate-500">Or try a 1-click example:</span>
          {SCENARIO_PRESETS.map((preset) => (
            <button
              key={preset.code}
              type="button"
              disabled={sending}
              onClick={() => onLaunchScenario(preset.title, preset.description, preset.role)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {errorBanner && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-800 flex items-center justify-between gap-4">
          <span>{errorBanner}</span>
        </div>
      )}

      {/* Main 3-Column Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Rail: Issue Queue */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-3 border-b border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Your Requests</h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">{filteredIssues.length}</span>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {[
                { key: 'all', label: 'All' },
                { key: 'awaiting_approval', label: 'Action Needed' },
                { key: 'investigating', label: 'Checking' },
                { key: 'resolved', label: 'Solved' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`flex-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap truncate ${
                    statusFilter === tab.key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
            {filteredIssues.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No requests in this view yet. Type a problem above or click any example to start.
              </div>
            ) : (
              filteredIssues.map((issue) => {
                const isSelected = selectedIssue?.id === issue.id;
                return (
                  <button
                    key={issue.id}
                    type="button"
                    onClick={() => onSelectIssue(issue.id)}
                    className={`w-full text-left p-3 transition-colors ${
                      isSelected ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1">
                      <span className="font-mono tabular-nums text-slate-600">{issue.id}</span>
                      <span className={`font-medium ${getStatusTextClass(issue.status)}`}>
                        {formatPlainStatus(issue.status)}
                      </span>
                    </div>
                    <p
                      className={`text-sm leading-snug line-clamp-2 ${
                        isSelected ? 'font-semibold text-slate-900' : 'font-medium text-slate-800'
                      }`}
                    >
                      {issue.title}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <span className="capitalize">{formatClassification(issue.classification)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(issue.classification_confidence * 100)}% sure
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Center Pane: Conversation & Guided Action Banner */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg flex flex-col min-h-[680px] max-h-[820px]">
          {!selectedIssue ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <p className="text-base font-semibold text-slate-900">Ready when you are</p>
              <p className="mt-1 text-sm text-slate-500 max-w-sm">
                Type any problem in the box above or pick a request on the left to see how the AI investigates and solves it.
              </p>
            </div>
          ) : (
            <>
              {/* Header + Simple 3-Step Tracker */}
              <div className="p-4 border-b border-slate-200 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums text-slate-700">{selectedIssue.id}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{formatClassification(selectedIssue.classification)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-medium ${getStatusTextClass(selectedIssue.status)}`}>
                        {formatPlainStatus(selectedIssue.status)}
                      </span>
                    </div>
                    <h2 className="mt-1 text-base font-semibold text-slate-900 truncate">{selectedIssue.title}</h2>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {selectedIssue.classification === 'bug' && (
                      <button
                        type="button"
                        disabled={sending}
                        onClick={onSimulateFailingPatch}
                        className="px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 transition-colors whitespace-nowrap disabled:opacity-50"
                        title="Test what happens if a proposed fix fails automated checks"
                      >
                        Test Broken Fix
                      </button>
                    )}
                    {(selectedIssue.classification === 'new_feature' ||
                      selectedIssue.classification === 'enhancement' ||
                      selectedIssue.classification === 'config_issue' ||
                      selectedIssue.title.toLowerCase().includes('report')) && (
                      <button
                        type="button"
                        disabled={sending}
                        onClick={handleInjectConflictingStakeholder}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap disabled:opacity-50"
                        title="Simulate another teammate disagreeing with this rule"
                      >
                        Add Teammate Conflict
                      </button>
                    )}
                  </div>
                </div>

                {/* Simple 3-Step Visual Progress */}
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {[
                    { step: 1, label: '1. Problem Shared' },
                    { step: 2, label: '2. AI Checked Evidence' },
                    {
                      step: 3,
                      label:
                        selectedIssue.status === 'resolved'
                          ? '3. Solved'
                          : pendingApprovals.length > 0
                            ? '3. Ready to Approve'
                            : '3. Next Step',
                    },
                  ].map((item) => {
                    const completed =
                      item.step < activeStep || (item.step === 3 && selectedIssue.status === 'resolved');
                    const current = item.step === activeStep && selectedIssue.status !== 'resolved';
                    return (
                      <div
                        key={item.step}
                        className={`px-2.5 py-1.5 rounded border text-center truncate ${
                          completed
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800 font-medium'
                            : current
                              ? 'bg-slate-900 border-slate-900 text-white font-medium'
                              : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}
                      >
                        {item.label}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Conversation History */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {loadingIssue ? (
                  <div className="space-y-3">
                    <div className="h-16 bg-slate-100 rounded-md animate-pulse" />
                    <div className="h-24 bg-slate-100 rounded-md animate-pulse" />
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isAgent = msg.role === 'assistant';
                    const isSystem = msg.role === 'system';
                    const isExpanded = Boolean(expandedTools[msg.id]);

                    if (isSystem) {
                      return (
                        <div
                          key={msg.id}
                          className="py-2 px-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-600"
                        >
                          <span className="font-medium text-slate-800">{msg.sender_name}: </span>
                          {msg.content}
                        </div>
                      );
                    }

                    return (
                      <div key={msg.id} className="space-y-2">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">{msg.sender_name}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {msg.sender_role === 'agent'
                                ? 'AI Assistant'
                                : ROLE_ACTORS[msg.sender_role]?.title ?? msg.sender_role}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 font-mono tabular-nums">
                            {msg.latency_ms ? <span>{(msg.latency_ms / 1000).toFixed(1)}s</span> : null}
                          </div>
                        </div>

                        <div
                          className={`p-3.5 rounded-lg border text-sm leading-relaxed whitespace-pre-wrap ${
                            isAgent
                              ? 'bg-slate-50 border-slate-200 text-slate-800'
                              : 'bg-white border-slate-200 text-slate-900'
                          }`}
                        >
                          {msg.content}
                        </div>

                        {msg.tool_calls && msg.tool_calls.length > 0 && (
                          <div className="border border-slate-200 rounded-md overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setExpandedTools((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))}
                              className="w-full px-3 py-2 bg-white hover:bg-slate-50 flex items-center justify-between text-xs text-slate-700"
                            >
                              <span className="flex items-center gap-2 font-medium">
                                <Wrench className="w-3.5 h-3.5 text-slate-500" />
                                View {msg.tool_calls.length} check{msg.tool_calls.length > 1 ? 's' : ''} the AI ran behind the scenes
                              </span>
                              {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            </button>
                            {isExpanded && (
                              <div className="border-t border-slate-200 bg-slate-900 text-slate-100 p-3 space-y-2 text-xs font-mono">
                                {msg.tool_calls.map((tc) => (
                                  <div key={tc.id} className="pb-2 border-b border-slate-800 last:border-0 last:pb-0">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className={tc.ok ? 'text-emerald-400' : 'text-red-400'}>
                                        {tc.name}({Object.keys(tc.args).join(', ')})
                                      </span>
                                      <span className="text-slate-400 tabular-nums">{tc.duration_ms}ms</span>
                                    </div>
                                    <p className="mt-1 text-slate-300">{tc.result_summary}</p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Plain-English Inline Action Card when Approval is Needed */}
              {pendingApprovals.length > 0 && (
                <div className="mx-3 mb-2 p-3.5 bg-amber-50 border border-amber-200 rounded-lg space-y-2.5">
                  {pendingApprovals.map((apr) => {
                    const allowedForRole =
                      apr.required_role === 'product_manager'
                        ? role === 'product_manager' || role === 'engineering_lead'
                        : role === 'engineering_lead';

                    return (
                      <div key={apr.id} className="space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-amber-950">
                            Next Step Needed: {apr.title}
                          </span>
                          <span className="font-mono text-amber-800">{apr.id}</span>
                        </div>
                        <p className="text-amber-900 leading-relaxed">
                          The AI verified a safe fix and paused for human sign-off before making any live changes.
                        </p>

                        {!allowedForRole ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <span className="text-amber-900">
                              Required permission: <strong>{apr.required_role.replace(/_/g, ' ')}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => onChangeRole(apr.required_role)}
                              className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
                            >
                              Switch to {apr.required_role.replace(/_/g, ' ')} to Approve
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                onResolveApproval(apr.id, 'approved', approvalNotes[apr.id] ?? 'Approved after review.')
                              }
                              className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
                            >
                              Approve &amp; Finish
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onResolveApproval(apr.id, 'rejected', approvalNotes[apr.id] ?? 'Needs revision.')
                              }
                              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              onClick={() => setInspectorTab('code')}
                              className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 underline whitespace-nowrap"
                            >
                              View Fix Details
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Follow-up Reply Box */}
              <form onSubmit={handleSubmitMessage} className="p-3 border-t border-slate-200 bg-slate-50/60">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                  <span>
                    Replying as <strong className="text-slate-800">{ROLE_ACTORS[role].name}</strong> ({ROLE_ACTORS[role].title})
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draft}
                    disabled={sending}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Answer the AI's question or add more details..."
                    className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sending ? 'Thinking...' : 'Reply'}
                  </button>
                </div>
              </form>
            </>
          )}
        </section>

        {/* Right Pane: Evidence, Diff/Tests, PRD, and Governance */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden min-h-[680px] max-h-[820px] flex flex-col">
          <div className="p-2 border-b border-slate-200 bg-slate-50/60">
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-md">
              {[
                { key: 'overview', label: 'Summary' },
                { key: 'code', label: 'Fix & Tests' },
                { key: 'prd', label: 'Plan (PRD)' },
                { key: 'governance', label: `Approvals${pendingApprovals.length ? ` (${pendingApprovals.length})` : ''}` },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setInspectorTab(tab.key as typeof inspectorTab)}
                  className={`px-2 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap truncate ${
                    inspectorTab === tab.key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {!selectedIssue ? (
            <div className="p-6 text-sm text-slate-500">
              Select a request to see the AI&apos;s diagnosis, proposed code fix, feature plan, and approval controls.
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {inspectorTab === 'overview' && (
                <>
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">What the AI Found</h3>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold text-slate-900 capitalize">
                          {formatClassification(selectedIssue.classification)}
                        </span>
                        <span className="font-mono tabular-nums text-xs text-slate-600">
                          {Math.round(selectedIssue.classification_confidence * 100)}% confidence
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {selectedIssue.classification_reasoning || 'Awaiting AI investigation.'}
                      </p>
                    </div>
                  </div>

                  {selectedIssue.classification_history.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Decision Updates</h3>
                      <div className="space-y-2">
                        {selectedIssue.classification_history.map((rev, idx) => (
                          <div key={idx} className="p-2.5 border border-slate-200 rounded-md text-xs space-y-1">
                            <div className="font-medium text-slate-900">
                              {formatClassification(rev.from)} → {formatClassification(rev.to)}
                            </div>
                            <p className="text-slate-600">{rev.reasoning}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedIssue.root_cause && (
                    <div className="space-y-1.5">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Root Cause</h3>
                      <p className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-800 leading-relaxed">
                        {selectedIssue.root_cause}
                      </p>
                    </div>
                  )}

                  {selectedIssue.blocker && (
                    <div className="space-y-1.5">
                      <h3 className="text-xs font-semibold text-red-700 uppercase tracking-wider">Blocker</h3>
                      <p className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
                        {selectedIssue.blocker}
                      </p>
                    </div>
                  )}

                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">People Involved</h3>
                    <div className="text-xs text-slate-700 space-y-1">
                      {selectedIssue.stakeholders.map((s) => (
                        <div key={s} className="py-1 border-b border-slate-100 last:border-0">
                          {s}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Did this solve your problem?</h3>
                    <input
                      type="text"
                      value={validationNotes}
                      onChange={(e) => setValidationNotes(e.target.value)}
                      placeholder="Optional note (or why it still fails)..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => onValidateIssue('confirmed', validationNotes)}
                        className="flex-1 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                      >
                        Yes, Mark Solved
                      </button>
                      <button
                        type="button"
                        onClick={() => onValidateIssue('reopen', validationNotes)}
                        className="flex-1 px-3 py-1.5 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 flex items-center justify-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        No, Reopen
                      </button>
                    </div>
                  </div>
                </>
              )}

              {inspectorTab === 'code' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <GitPullRequest className="w-3.5 h-3.5" />
                      Fix Status: <span className="capitalize">{selectedIssue.pr_status.replace(/_/g, ' ')}</span>
                    </span>
                    {selectedIssue.proposed_fix_file && (
                      <span className="font-mono text-slate-500">{selectedIssue.proposed_fix_file}</span>
                    )}
                  </div>

                  {selectedIssue.test_results ? (
                    <div className="space-y-2">
                      <div
                        className={`p-3 rounded-md border text-xs flex items-center justify-between ${
                          selectedIssue.test_results.passed
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-red-50 border-red-200 text-red-900'
                        }`}
                      >
                        <span className="font-semibold flex items-center gap-1.5">
                          {selectedIssue.test_results.passed ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <AlertTriangle className="w-4 h-4" />
                          )}
                          {selectedIssue.test_results.passed ? 'Automated Safety Checks Passed' : 'Safety Checks Failed'}
                        </span>
                        <span className="font-mono tabular-nums">
                          {selectedIssue.test_results.passed_count}/{selectedIssue.test_results.total} passing
                        </span>
                      </div>

                      <pre className="p-3 bg-slate-900 text-slate-100 rounded-md text-[11px] font-mono overflow-x-auto max-h-48">
                        {selectedIssue.test_results.output}
                      </pre>
                    </div>
                  ) : (
                    <div className="p-4 border border-slate-200 rounded-md text-xs text-slate-500 flex items-center gap-2">
                      <Terminal className="w-4 h-4" />
                      No automated code tests needed or run for this request yet.
                    </div>
                  )}

                  {selectedIssue.proposed_fix_diff ? (
                    <div className="space-y-1.5">
                      <h4 className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <FileCode2 className="w-3.5 h-3.5" />
                        Proposed Code Changes
                      </h4>
                      <pre className="p-3 bg-slate-900 text-slate-100 rounded-md text-[11px] font-mono overflow-x-auto max-h-64">
                        {selectedIssue.proposed_fix_diff}
                      </pre>
                    </div>
                  ) : (
                    <div className="p-4 border border-slate-200 rounded-md text-xs text-slate-500">
                      No code patch proposed for this issue.
                    </div>
                  )}
                </div>
              )}

              {inspectorTab === 'prd' && (
                <div className="space-y-4">
                  {!selectedIssue.prd_document ? (
                    <div className="p-4 border border-slate-200 rounded-md text-xs text-slate-500">
                      No feature plan drafted yet. When you ask for a new feature or improvement, the AI builds a structured plan here.
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-xs text-slate-600 pb-2 border-b border-slate-200">
                        <span className="font-semibold text-slate-900">
                          Feature Plan v{selectedIssue.prd_document.version}
                        </span>
                        <span className="capitalize">
                          Status: {selectedIssue.prd_document.approval_status.replace(/_/g, ' ')}
                        </span>
                      </div>

                      {selectedIssue.prd_document.conflicts.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="text-xs font-semibold text-red-700 uppercase tracking-wider">
                            Disagreements to Resolve
                          </h4>
                          {selectedIssue.prd_document.conflicts.map((conflict) => (
                            <div
                              key={conflict.id}
                              className={`p-3 rounded-md border text-xs space-y-2 ${
                                conflict.status === 'unresolved'
                                  ? 'bg-amber-50 border-amber-200 text-slate-800'
                                  : 'bg-emerald-50 border-emerald-200 text-slate-800'
                              }`}
                            >
                              <div className="flex items-center justify-between font-semibold">
                                <span>{conflict.topic}</span>
                                <span className="uppercase text-[10px]">{conflict.status}</span>
                              </div>
                              <div>
                                <span className="font-medium">{conflict.stakeholder_a}: </span>
                                {conflict.position_a}
                              </div>
                              <div>
                                <span className="font-medium">{conflict.stakeholder_b}: </span>
                                {conflict.position_b}
                              </div>
                              {conflict.resolution_note && (
                                <div className="pt-1 border-t border-slate-200/70 text-emerald-900">
                                  Resolution: {conflict.resolution_note}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-2 text-xs">
                        <div>
                          <span className="font-semibold text-slate-800 block mb-0.5">Problem Statement</span>
                          <p className="text-slate-700 leading-relaxed">{selectedIssue.prd_document.problem_statement}</p>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-800 block mb-0.5">Business Impact</span>
                          <p className="text-slate-700 leading-relaxed">{selectedIssue.prd_document.business_impact}</p>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-800 block mb-0.5">Proposed Solution</span>
                          <p className="text-slate-700 leading-relaxed">{selectedIssue.prd_document.proposed_solution}</p>
                        </div>
                        {selectedIssue.prd_document.challenged_assumptions.length > 0 && (
                          <div>
                            <span className="font-semibold text-slate-800 block mb-0.5">Questions &amp; Challenged Assumptions</span>
                            <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
                              {selectedIssue.prd_document.challenged_assumptions.map((a, idx) => (
                                <li key={idx}>{a}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {selectedIssue.prd_document.acceptance_criteria.length > 0 && (
                          <div>
                            <span className="font-semibold text-slate-800 block mb-0.5">Acceptance Criteria</span>
                            <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
                              {selectedIssue.prd_document.acceptance_criteria.map((a, idx) => (
                                <li key={idx}>{a}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {selectedIssue.prd_document.success_metrics.length > 0 && (
                          <div>
                            <span className="font-semibold text-slate-800 block mb-0.5">Success Metrics</span>
                            <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
                              {selectedIssue.prd_document.success_metrics.map((m, idx) => (
                                <li key={idx}>{m}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {inspectorTab === 'governance' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Approvals
                    </h3>

                    {approvals.length === 0 ? (
                      <p className="text-xs text-slate-500 p-3 border border-slate-200 rounded-md">
                        No approvals required for this request yet.
                      </p>
                    ) : (
                      approvals.map((apr) => (
                        <div key={apr.id} className="p-3 border border-slate-200 rounded-md space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-900">{apr.title}</span>
                            <span className="font-mono text-slate-500">{apr.status}</span>
                          </div>
                          <p className="text-slate-700">{apr.summary}</p>
                          <div className="text-slate-500">
                            Required Role: <strong className="text-slate-800">{apr.required_role.replace(/_/g, ' ')}</strong>
                          </div>

                          {apr.status === 'pending' ? (
                            <div className="space-y-2 pt-1">
                              <input
                                type="text"
                                value={approvalNotes[apr.id] ?? ''}
                                onChange={(e) => setApprovalNotes((prev) => ({ ...prev, [apr.id]: e.target.value }))}
                                placeholder="Optional note..."
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
                              />
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => onResolveApproval(apr.id, 'approved', approvalNotes[apr.id] ?? '')}
                                  className="flex-1 px-3 py-1.5 bg-slate-900 text-white rounded font-medium hover:bg-slate-800"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onResolveApproval(apr.id, 'rejected', approvalNotes[apr.id] ?? '')}
                                  className="flex-1 px-3 py-1.5 bg-white border border-slate-300 text-slate-700 rounded font-medium hover:bg-slate-50"
                                >
                                  Reject
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="text-slate-600 pt-1 border-t border-slate-100">
                              Reviewed by {apr.reviewed_by} · {apr.review_notes || 'No notes'}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Teach the AI a Correction
                    </h3>
                    <input
                      type="text"
                      value={feedbackTitle}
                      onChange={(e) => setFeedbackTitle(e.target.value)}
                      placeholder="Rule or correction title..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                    <textarea
                      rows={2}
                      value={feedbackContent}
                      onChange={(e) => setFeedbackContent(e.target.value)}
                      placeholder="Write what the AI should remember next time..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                    <button
                      type="button"
                      disabled={!feedbackTitle.trim() || !feedbackContent.trim()}
                      onClick={async () => {
                        await onAddFeedbackDoc(feedbackTitle.trim(), feedbackContent.trim(), selectedIssue.classification);
                        setFeedbackTitle('');
                        setFeedbackContent('');
                      }}
                      className="w-full px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200 disabled:opacity-50"
                    >
                      Save Rule to AI Memory
                    </button>
                  </div>

                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      Activity History
                    </h3>
                    <div className="space-y-1.5 text-xs">
                      {auditLogs.slice(0, 10).map((log) => (
                        <div key={log.id} className="py-1.5 border-b border-slate-100 last:border-0">
                          <div className="flex items-center justify-between text-slate-800 font-medium">
                            <span>{log.action.replace(/_/g, ' ')}</span>
                            <span className="font-mono text-[10px] text-slate-400">
                              {new Date(log.created_at).toLocaleTimeString()}
                            </span>
                          </div>
                          <div className="text-slate-500">
                            {log.actor_name} ({log.actor_role})
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
