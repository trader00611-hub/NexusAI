import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  addAuditLog,
  addKnowledgeDoc,
  addMessage,
  createIssueRecord,
  getApprovalById,
  getIssueById,
  getMessagesForIssue,
  listApprovals,
  listAuditLogs,
  listEvalRuns,
  listIssues,
  listKnowledgeDocs,
  resolveApprovalRequest,
  updateIssueFields,
} from './server/db.ts';
import { runAgentTurn } from './server/agent.ts';
import { runEvaluationSuite } from './server/eval.ts';
import {
  applyApprovedSandboxPatch,
  listSandboxFiles,
  readSandboxFile,
  readSandboxLogs,
  resetSandboxToDefault,
  runSandboxTests,
} from './server/sandboxRunner.ts';
import { ROLE_ACTORS, type UserRole } from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '2mb' }));

interface ActorRequest extends Request {
  actorRole: UserRole;
  actorName: string;
}

function attachActor(req: Request, _res: Response, next: NextFunction): void {
  const rawRole = String(req.headers['x-user-role'] ?? 'operations');
  const role: UserRole =
    rawRole === 'product_manager' || rawRole === 'engineering_lead' ? rawRole : 'operations';
  const actor = ROLE_ACTORS[role];
  (req as ActorRequest).actorRole = role;
  (req as ActorRequest).actorName = actor.name;
  next();
}

app.use('/api', attachActor);

function requireRole(allowed: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const actorReq = req as ActorRequest;
    if (!allowed.includes(actorReq.actorRole)) {
      addAuditLog({
        actor_name: actorReq.actorName,
        actor_role: actorReq.actorRole,
        action: 'rbac_access_denied',
        details: { path: req.path, required_roles: allowed },
      });
      res.status(403).json({
        error: `Permission denied for role "${actorReq.actorRole}". Required role: ${allowed.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

function formatApiError(err: unknown, fallback: string): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : fallback;
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('"code":429')) {
    return {
      status: 429,
      message:
        'Gemini API quota limit reached (429 RESOURCE_EXHAUSTED). Select a billing-enabled API key in Settings > Secrets or retry after quota resets.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('"code":403')) {
    return {
      status: 403,
      message: 'Gemini API key is invalid or unauthorized. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('UNAVAILABLE') || raw.includes('"code":503')) {
    return {
      status: 503,
      message: 'Gemini is temporarily busy (503). Please click Send/Retry again in a few seconds.',
    };
  }
  return { status: 500, message: raw };
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
  res.json({ status: 'ok', geminiConfigured: hasGeminiKey, timestamp: new Date().toISOString() });
});

// Issues CRUD & Conversation
app.get('/api/issues', (_req: Request, res: Response) => {
  res.json({ issues: listIssues() });
});

app.get('/api/issues/:id', (req: Request, res: Response) => {
  const id = String(req.params.id);
  const issue = getIssueById(id);
  if (!issue) {
    res.status(404).json({ error: 'Issue not found' });
    return;
  }
  const messages = getMessagesForIssue(id);
  const approvals = listApprovals(id);
  const auditLogs = listAuditLogs(id);
  res.json({ issue, messages, approvals, auditLogs });
});

app.post('/api/issues', async (req: Request, res: Response) => {
  try {
    const actorReq = req as ActorRequest;
    const title = String(req.body?.title ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    const autoInvestigate = req.body?.autoInvestigate !== false;

    if (!title || !description) {
      res.status(400).json({ error: 'Both title and description are required.' });
      return;
    }

    const issue = createIssueRecord({
      title,
      description,
      reporter_name: actorReq.actorName,
      reporter_role: actorReq.actorRole,
    });

    if (autoInvestigate) {
      const outcome = await runAgentTurn({
        issueId: issue.id,
        userMessage: description,
        senderName: actorReq.actorName,
        senderRole: actorReq.actorRole,
      });
      res.status(201).json({
        issue: outcome.issue,
        messages: getMessagesForIssue(issue.id),
        approvals: listApprovals(issue.id),
      });
      return;
    }

    res.status(201).json({ issue, messages: [], approvals: [] });
  } catch (err: unknown) {
    const formatted = formatApiError(err, 'Failed to create issue.');
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/issues/:id/messages', async (req: Request, res: Response) => {
  try {
    const actorReq = req as ActorRequest;
    const id = String(req.params.id);
    const content = String(req.body?.content ?? '').trim();
    if (!content) {
      res.status(400).json({ error: 'Message content cannot be empty.' });
      return;
    }

    const issue = getIssueById(id);
    if (!issue) {
      res.status(404).json({ error: 'Issue not found.' });
      return;
    }

    const outcome = await runAgentTurn({
      issueId: id,
      userMessage: content,
      senderName: actorReq.actorName,
      senderRole: actorReq.actorRole,
    });

    res.json({
      issue: outcome.issue,
      assistantMessage: outcome.assistantMessage,
      messages: getMessagesForIssue(id),
      approvals: listApprovals(id),
      auditLogs: listAuditLogs(id),
    });
  } catch (err: unknown) {
    const formatted = formatApiError(err, 'Agent processing failed.');
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Ownership & Validation Loop (Reopen or Validate Closure)
app.post('/api/issues/:id/validate', (req: Request, res: Response) => {
  const actorReq = req as ActorRequest;
  const id = String(req.params.id);
  const issue = getIssueById(id);
  if (!issue) {
    res.status(404).json({ error: 'Issue not found.' });
    return;
  }

  const outcome = String(req.body?.outcome ?? 'confirmed'); // 'confirmed' | 'reopen'
  const notes = String(req.body?.notes ?? '').trim();

  if (outcome === 'reopen') {
    const updated = updateIssueFields(id, {
      status: 'reopened',
      follow_up_notes: notes || 'Reopened by stakeholder after unsuccessful resolution check.',
    });
    addMessage({
      issue_id: id,
      role: 'system',
      sender_name: actorReq.actorName,
      sender_role: actorReq.actorRole,
      content: `Issue reopened by ${actorReq.actorName}: ${notes || 'Resolution did not resolve original symptom.'}`,
    });
    addAuditLog({
      issue_id: id,
      actor_name: actorReq.actorName,
      actor_role: actorReq.actorRole,
      action: 'issue_reopened',
      details: { notes },
    });
    res.json({ issue: updated, messages: getMessagesForIssue(id) });
    return;
  }

  const updated = updateIssueFields(id, {
    status: 'resolved',
    follow_up_notes: notes || 'Validated as resolved by stakeholder.',
  });
  if (issue.root_cause) {
    addKnowledgeDoc({
      doc_type: 'resolved_bug',
      title: `Resolved: ${issue.title}`,
      content: `Root cause: ${issue.root_cause}. Validation note: ${notes || 'Confirmed resolved.'}`,
      tags: [issue.classification, 'resolved', issue.id.toLowerCase()],
      source_issue_id: id,
    });
  }
  addAuditLog({
    issue_id: id,
    actor_name: actorReq.actorName,
    actor_role: actorReq.actorRole,
    action: 'resolution_validated',
    details: { notes },
  });
  res.json({ issue: updated, messages: getMessagesForIssue(id) });
});

// Scenario 5 helper: simulate a broken candidate patch to demonstrate test-failure recovery
app.post('/api/issues/:id/simulate-failing-patch', async (req: Request, res: Response) => {
  try {
    const actorReq = req as ActorRequest;
    const id = String(req.params.id);
    const issue = getIssueById(id);
    if (!issue) {
      res.status(404).json({ error: 'Issue not found.' });
      return;
    }

    const currentCode = readSandboxFile('collectionsService.mjs');
    // Intentionally flawed patch: fixes REVERSED filter but keeps raw UTC slice bug!
    const incompletePatch = currentCode.replace(
      "tx.status !== 'CANCELLED_LEGACY'",
      "tx.status === 'SETTLED'"
    );
    const testResult = runSandboxTests({ filePath: 'collectionsService.mjs', content: incompletePatch });
    updateIssueFields(id, {
      test_results: testResult,
      proposed_fix_file: 'collectionsService.mjs',
      proposed_fix_code: incompletePatch,
    });

    addAuditLog({
      issue_id: id,
      actor_name: actorReq.actorName,
      actor_role: actorReq.actorRole,
      action: 'simulated_failing_patch_ran',
      details: { failed_count: testResult.failed_count, total: testResult.total },
    });

    const outcome = await runAgentTurn({
      issueId: id,
      userMessage: `Our candidate patch for collectionsService.mjs just ran against node --test and FAILED (${testResult.failed_count}/${testResult.total} failed):\n\n${testResult.output}\n\nPlease analyze why the test failed, revisit your assumptions, and either fix the remaining IST timezone bug or escalate with full evidence.`,
      senderName: actorReq.actorName,
      senderRole: actorReq.actorRole,
    });

    res.json({
      issue: outcome.issue,
      messages: getMessagesForIssue(id),
      approvals: listApprovals(id),
      auditLogs: listAuditLogs(id),
    });
  } catch (err: unknown) {
    const formatted = formatApiError(err, 'Simulation failed.');
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Approvals & RBAC
app.get('/api/approvals', (req: Request, res: Response) => {
  const issueId = req.query.issueId ? String(req.query.issueId) : undefined;
  res.json({ approvals: listApprovals(issueId) });
});

app.post('/api/approvals/:id/resolve', (req: Request, res: Response) => {
  const actorReq = req as ActorRequest;
  const approvalId = String(req.params.id);
  const approval = getApprovalById(approvalId);
  if (!approval) {
    res.status(404).json({ error: 'Approval request not found.' });
    return;
  }

  // Enforce RBAC strictly on the server!
  const allowedRoles: UserRole[] =
    approval.required_role === 'product_manager'
      ? ['product_manager', 'engineering_lead']
      : ['engineering_lead'];

  if (!allowedRoles.includes(actorReq.actorRole)) {
    addAuditLog({
      issue_id: approval.issue_id,
      actor_name: actorReq.actorName,
      actor_role: actorReq.actorRole,
      action: 'rbac_approval_blocked',
      details: { approval_id: approvalId, required_role: approval.required_role },
    });
    res.status(403).json({
      error: `Role "${actorReq.actorRole}" cannot approve "${approval.title}". Switch persona to ${allowedRoles.join(' or ')}.`,
    });
    return;
  }

  const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
  const notes = String(req.body?.notes ?? '').trim();
  const issue = getIssueById(approval.issue_id);

  try {
    if (decision === 'approved' && approval.action_type === 'apply_code_fix' && issue?.proposed_fix_code) {
      const testRes = applyApprovedSandboxPatch(
        issue.proposed_fix_file ?? 'collectionsService.mjs',
        issue.proposed_fix_code
      );
      updateIssueFields(issue.id, {
        status: 'resolved',
        pr_status: 'merged',
        test_results: testRes,
        follow_up_notes: `PR approved and merged by ${actorReq.actorName}. All ${testRes.total} sandbox tests passed.`,
      });
    } else if (decision === 'approved' && approval.action_type === 'approve_prd' && issue?.prd_document) {
      const nextPrd = {
        ...issue.prd_document,
        approval_status: 'approved' as const,
        conflicts: issue.prd_document.conflicts.map((c) => ({
          ...c,
          status: 'resolved' as const,
          resolution_note: notes || `Resolved by ${actorReq.actorName} (${actorReq.actorRole}).`,
        })),
        agreed_decisions: notes
          ? [...issue.prd_document.agreed_decisions, `Resolution (${actorReq.actorName}): ${notes}`]
          : issue.prd_document.agreed_decisions,
      };
      updateIssueFields(issue.id, {
        status: 'resolved',
        prd_document: nextPrd,
        follow_up_notes: `PRD v${nextPrd.version} approved by ${actorReq.actorName}.`,
      });
    } else if (decision === 'rejected') {
      updateIssueFields(approval.issue_id, {
        status: 'investigating',
        pr_status: approval.action_type === 'apply_code_fix' ? 'rejected' : issue?.pr_status ?? 'none',
      });
    } else {
      updateIssueFields(approval.issue_id, {
        status: decision === 'approved' ? 'resolved' : 'escalated',
      });
    }

    const resolved = resolveApprovalRequest(approvalId, decision, actorReq.actorName, notes);
    addAuditLog({
      issue_id: approval.issue_id,
      actor_name: actorReq.actorName,
      actor_role: actorReq.actorRole,
      action: `approval_${decision}`,
      details: { approval_id: approvalId, action_type: approval.action_type, notes },
    });

    addMessage({
      issue_id: approval.issue_id,
      role: 'system',
      sender_name: actorReq.actorName,
      sender_role: actorReq.actorRole,
      content: `${actorReq.actorName} (${actorReq.actorRole}) ${decision} "${approval.title}". ${notes ? `Notes: ${notes}` : ''}`,
    });

    res.json({
      approval: resolved,
      issue: getIssueById(approval.issue_id),
      messages: getMessagesForIssue(approval.issue_id),
      auditLogs: listAuditLogs(approval.issue_id),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Approval execution failed.';
    res.status(400).json({ error: message });
  }
});

// Knowledge Base & Human Feedback Corrections
app.get('/api/knowledge', (_req: Request, res: Response) => {
  res.json({ docs: listKnowledgeDocs() });
});

app.post('/api/knowledge', requireRole(['product_manager', 'engineering_lead']), (req: Request, res: Response) => {
  const actorReq = req as ActorRequest;
  const title = String(req.body?.title ?? '').trim();
  const content = String(req.body?.content ?? '').trim();
  const docType = String(req.body?.doc_type ?? 'feedback_correction') as
    | 'resolved_bug'
    | 'product_doc'
    | 'historical_prd'
    | 'business_rule'
    | 'feedback_correction';
  const tagsRaw = String(req.body?.tags ?? '');
  const sourceIssueId = req.body?.source_issue_id ? String(req.body.source_issue_id) : null;

  if (!title || !content) {
    res.status(400).json({ error: 'Title and content are required.' });
    return;
  }

  const doc = addKnowledgeDoc({
    doc_type: docType,
    title,
    content,
    tags: tagsRaw
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
    source_issue_id: sourceIssueId,
  });

  addAuditLog({
    issue_id: sourceIssueId,
    actor_name: actorReq.actorName,
    actor_role: actorReq.actorRole,
    action: 'knowledge_doc_added',
    details: { doc_id: doc.id, doc_type: docType, title },
  });

  res.status(201).json({ doc });
});

// Audit Logs
app.get('/api/audit', (req: Request, res: Response) => {
  const issueId = req.query.issueId ? String(req.query.issueId) : undefined;
  res.json({ logs: listAuditLogs(issueId) });
});

// Sandbox Inspection & Test Execution
app.get('/api/sandbox', (_req: Request, res: Response) => {
  const files = listSandboxFiles().map((f) => ({
    ...f,
    content: readSandboxFile(f.name),
  }));
  const logs = readSandboxLogs();
  const testResult = runSandboxTests();
  res.json({ files, logs, testResult });
});

app.post('/api/sandbox/run-tests', (_req: Request, res: Response) => {
  const testResult = runSandboxTests();
  res.json({ testResult });
});

app.post('/api/sandbox/reset', requireRole(['engineering_lead']), (req: Request, res: Response) => {
  const actorReq = req as ActorRequest;
  const testResult = resetSandboxToDefault();
  addAuditLog({
    actor_name: actorReq.actorName,
    actor_role: actorReq.actorRole,
    action: 'sandbox_reset_to_buggy_baseline',
    details: { failed_count: testResult.failed_count },
  });
  res.json({ testResult });
});

// AI Evaluation Framework
app.get('/api/evals', (_req: Request, res: Response) => {
  res.json({ runs: listEvalRuns() });
});

app.post('/api/evals/run', requireRole(['engineering_lead', 'product_manager']), async (req: Request, res: Response) => {
  try {
    const actorReq = req as ActorRequest;
    const runs = await runEvaluationSuite();
    addAuditLog({
      actor_name: actorReq.actorName,
      actor_role: actorReq.actorRole,
      action: 'evaluation_suite_executed',
      details: { count: runs.length, passed: runs.filter((r) => r.passed).length },
    });
    res.json({ runs: listEvalRuns() });
  } catch (err: unknown) {
    const formatted = formatApiError(err, 'Evaluation run failed.');
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Agent server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
