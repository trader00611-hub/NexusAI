import React, { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api } from './api.ts';
import { EvaluationsView } from './components/EvaluationsView.tsx';
import { IssuesAndKnowledgeView } from './components/IssuesAndKnowledgeView.tsx';
import { SandboxView } from './components/SandboxView.tsx';
import { StudyGuideView } from './components/StudyGuideView.tsx';
import { WorkspaceView } from './components/WorkspaceView.tsx';
import {
  ROLE_ACTORS,
  type ApprovalRequest,
  type AuditLogRecord,
  type EvalRunRecord,
  type IssueRecord,
  type KnowledgeDoc,
  type MessageRecord,
  type TestSuiteResult,
  type UserRole,
} from './types.ts';

type NavTab = 'workspace' | 'issues' | 'sandbox' | 'evals' | 'guide';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('workspace');
  const [role, setRole] = useState<UserRole>('operations');
  const [issues, setIssues] = useState<IssueRecord[]>([]);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<IssueRecord | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [issueAuditLogs, setIssueAuditLogs] = useState<AuditLogRecord[]>([]);
  const [allAuditLogs, setAllAuditLogs] = useState<AuditLogRecord[]>([]);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>([]);
  const [sandboxFiles, setSandboxFiles] = useState<Array<{ name: string; size: number; content: string }>>([]);
  const [sandboxLogs, setSandboxLogs] = useState<string[]>([]);
  const [sandboxTestResult, setSandboxTestResult] = useState<TestSuiteResult | null>(null);
  const [evalRuns, setEvalRuns] = useState<EvalRunRecord[]>([]);

  const [loadingIssue, setLoadingIssue] = useState(false);
  const [sending, setSending] = useState(false);
  const [runningSandbox, setRunningSandbox] = useState(false);
  const [runningEvals, setRunningEvals] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [sandboxError, setSandboxError] = useState<string | null>(null);
  const [evalError, setEvalError] = useState<string | null>(null);

  const [showNewModal, setShowNewModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const loadIssueDetail = useCallback(
    async (id: string) => {
      setLoadingIssue(true);
      try {
        const res = await api.getIssueDetail(role, id);
        setSelectedIssue(res.issue);
        setMessages(res.messages);
        setApprovals(res.approvals);
        setIssueAuditLogs(res.auditLogs);
      } catch (err: unknown) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to load issue.');
      } finally {
        setLoadingIssue(false);
      }
    },
    [role]
  );

  const refreshGlobalData = useCallback(async () => {
    try {
      const [issRes, kbRes, audRes, sbxRes, evlRes] = await Promise.all([
        api.listIssues(role),
        api.listKnowledge(role),
        api.listAuditLogs(role),
        api.getSandbox(role),
        api.listEvals(role),
      ]);
      setIssues(issRes.issues);
      setKnowledgeDocs(kbRes.docs);
      setAllAuditLogs(audRes.logs);
      setSandboxFiles(sbxRes.files);
      setSandboxLogs(sbxRes.logs);
      setSandboxTestResult(sbxRes.testResult);
      setEvalRuns(evlRes.runs);

      if (!selectedIssueId && issRes.issues.length > 0) {
        setSelectedIssueId(issRes.issues[0].id);
      }
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load workspace data.');
    }
  }, [role, selectedIssueId]);

  useEffect(() => {
    void refreshGlobalData();
  }, [refreshGlobalData]);

  useEffect(() => {
    if (selectedIssueId) {
      void loadIssueDetail(selectedIssueId);
    }
  }, [selectedIssueId, loadIssueDetail]);

  const handleLaunchScenario = async (title: string, description: string, scenarioRole?: UserRole) => {
    setErrorBanner(null);
    setSending(true);
    const activeRole = scenarioRole ?? role;
    if (scenarioRole) setRole(scenarioRole);
    try {
      const res = await api.createIssue(activeRole, { title, description, autoInvestigate: true });
      setIssues((prev) => [res.issue, ...prev]);
      setSelectedIssueId(res.issue.id);
      setSelectedIssue(res.issue);
      setMessages(res.messages);
      setApprovals(res.approvals);
      await refreshGlobalData();
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to run scenario.');
    } finally {
      setSending(false);
    }
  };

  const handleCreateCustomIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDesc.trim()) return;
    setShowNewModal(false);
    const t = newTitle.trim();
    const d = newDesc.trim();
    setNewTitle('');
    setNewDesc('');
    setActiveTab('workspace');
    await handleLaunchScenario(t, d);
  };

  const handleSendMessage = async (content: string) => {
    if (!selectedIssue) return;
    setErrorBanner(null);
    setSending(true);
    try {
      const res = await api.sendMessage(role, selectedIssue.id, content);
      setSelectedIssue(res.issue);
      setMessages(res.messages);
      setApprovals(res.approvals);
      setIssueAuditLogs(res.auditLogs);
      await refreshGlobalData();
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to get agent response.');
    } finally {
      setSending(false);
    }
  };

  const handleResolveApproval = async (approvalId: string, decision: 'approved' | 'rejected', notes: string) => {
    setErrorBanner(null);
    try {
      const res = await api.resolveApproval(role, approvalId, decision, notes);
      setSelectedIssue(res.issue);
      setMessages(res.messages);
      setIssueAuditLogs(res.auditLogs);
      if (selectedIssue) {
        const detail = await api.getIssueDetail(role, selectedIssue.id);
        setApprovals(detail.approvals);
      }
      await refreshGlobalData();
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Approval action failed.');
    }
  };

  const handleValidateIssue = async (outcome: 'confirmed' | 'reopen', notes: string) => {
    if (!selectedIssue) return;
    setErrorBanner(null);
    try {
      const res = await api.validateIssue(role, selectedIssue.id, outcome, notes);
      setSelectedIssue(res.issue);
      setMessages(res.messages);
      await refreshGlobalData();
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Validation failed.');
    }
  };

  const handleSimulateFailingPatch = async () => {
    if (!selectedIssue) return;
    setErrorBanner(null);
    setSending(true);
    try {
      const res = await api.simulateFailingPatch(role, selectedIssue.id);
      setSelectedIssue(res.issue);
      setMessages(res.messages);
      setApprovals(res.approvals);
      setIssueAuditLogs(res.auditLogs);
      await refreshGlobalData();
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Simulation failed.');
    } finally {
      setSending(false);
    }
  };

  const handleAddFeedbackDoc = async (title: string, content: string, tags: string) => {
    setErrorBanner(null);
    try {
      await api.addKnowledge(role, {
        doc_type: 'feedback_correction',
        title,
        content,
        tags,
        source_issue_id: selectedIssue?.id,
      });
      await refreshGlobalData();
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not add feedback.');
    }
  };

  const handleRunSandboxTests = async () => {
    setSandboxError(null);
    setRunningSandbox(true);
    try {
      const res = await api.runSandboxTests(role);
      setSandboxTestResult(res.testResult);
    } catch (err: unknown) {
      setSandboxError(err instanceof Error ? err.message : 'Test run failed.');
    } finally {
      setRunningSandbox(false);
    }
  };

  const handleResetSandbox = async () => {
    setSandboxError(null);
    setRunningSandbox(true);
    try {
      const res = await api.resetSandbox(role);
      setSandboxTestResult(res.testResult);
      await refreshGlobalData();
    } catch (err: unknown) {
      setSandboxError(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setRunningSandbox(false);
    }
  };

  const handleRunEvals = async () => {
    setEvalError(null);
    setRunningEvals(true);
    try {
      const res = await api.runEvals(role);
      setEvalRuns(res.runs);
      await refreshGlobalData();
    } catch (err: unknown) {
      setEvalError(err instanceof Error ? err.message : 'Evaluation suite failed.');
    } finally {
      setRunningEvals(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-8">
          <a
            href="#workspace"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('workspace');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Meridian Agent
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {[
              { key: 'workspace', label: 'Workspace' },
              { key: 'issues', label: 'Issues & Audit' },
              { key: 'sandbox', label: 'Sandbox' },
              { key: 'evals', label: 'Evaluations' },
              { key: 'guide', label: 'Study Guide' },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key as NavTab)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.key
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Report Issue
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav className="md:hidden flex items-center gap-4 overflow-x-auto pt-3 mt-3 border-t border-slate-100 text-xs font-medium text-slate-600">
          {[
            { key: 'workspace', label: 'Workspace' },
            { key: 'issues', label: 'Issues & Audit' },
            { key: 'sandbox', label: 'Sandbox' },
            { key: 'evals', label: 'Evaluations' },
            { key: 'guide', label: 'Study Guide' },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveTab(item.key as NavTab)}
              className={`pb-1 border-b-2 whitespace-nowrap shrink-0 ${
                activeTab === item.key ? 'border-slate-900 text-slate-900' : 'border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Workspace Role Switcher Toolbar (below header) */}
      <div className="bg-white border-b border-slate-200 px-6 py-2.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-medium text-slate-900">Acting As:</span>
            <span>{ROLE_ACTORS[role].name}</span>
            <span aria-hidden="true">·</span>
            <span>{ROLE_ACTORS[role].title}</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-500">
              {role === 'operations'
                ? 'Can report problems & answer questions'
                : role === 'product_manager'
                  ? 'Can approve feature plans & resolve conflicts'
                  : 'Can approve code fixes & run system tests'}
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(Object.keys(ROLE_ACTORS) as UserRole[]).map((rKey) => (
              <button
                key={rKey}
                type="button"
                onClick={() => setRole(rKey)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  role === rKey ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {ROLE_ACTORS[rKey].role.replace(/_/g, ' ')}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Viewport */}
      <main className="max-w-[1440px] mx-auto px-6 py-5">
        {activeTab === 'workspace' && (
          <WorkspaceView
            role={role}
            issues={issues}
            selectedIssue={selectedIssue}
            messages={messages}
            approvals={approvals}
            auditLogs={issueAuditLogs}
            loadingIssue={loadingIssue}
            sending={sending}
            errorBanner={errorBanner}
            onChangeRole={setRole}
            onSelectIssue={(id) => setSelectedIssueId(id)}
            onSendMessage={handleSendMessage}
            onLaunchScenario={handleLaunchScenario}
            onResolveApproval={handleResolveApproval}
            onValidateIssue={handleValidateIssue}
            onSimulateFailingPatch={handleSimulateFailingPatch}
            onAddFeedbackDoc={handleAddFeedbackDoc}
          />
        )}

        {activeTab === 'issues' && (
          <IssuesAndKnowledgeView
            issues={issues}
            knowledgeDocs={knowledgeDocs}
            auditLogs={allAuditLogs}
            onOpenIssue={(id) => {
              setSelectedIssueId(id);
              setActiveTab('workspace');
            }}
            onAddKnowledge={async (payload) => {
              await api.addKnowledge(role, payload);
              await refreshGlobalData();
            }}
          />
        )}

        {activeTab === 'sandbox' && (
          <SandboxView
            role={role}
            files={sandboxFiles}
            logs={sandboxLogs}
            testResult={sandboxTestResult}
            running={runningSandbox}
            errorMsg={sandboxError}
            onRunTests={handleRunSandboxTests}
            onResetSandbox={handleResetSandbox}
          />
        )}

        {activeTab === 'evals' && (
          <EvaluationsView
            role={role}
            runs={evalRuns}
            running={runningEvals}
            errorMsg={evalError}
            onRunEvals={handleRunEvals}
          />
        )}

        {activeTab === 'guide' && <StudyGuideView />}
      </main>

      {/* New Request Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Submit Problem or Product Request</h2>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateCustomIssue} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Summary Title</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., The dialer is very slow during evening peak"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Natural Language Description</label>
                <textarea
                  required
                  rows={4}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Describe the problem, symptom, or requested capability in plain language..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
                >
                  Submit &amp; Start AI Triage
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
