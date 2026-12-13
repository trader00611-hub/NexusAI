import {
  type FunctionDeclaration,
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type GenerateContentResponse,
} from '@google/genai';
import {
  addAuditLog,
  addMessage,
  createApprovalRequest,
  getIssueById,
  listIssues,
  searchKnowledgeDocs,
  updateIssueFields,
} from './db.ts';
import {
  computeSimpleDiff,
  readSandboxFile,
  readSandboxLogs,
  runSandboxTests,
} from './sandboxRunner.ts';
import type {
  IssueClassification,
  IssueRecord,
  IssueStatus,
  MessageRecord,
  PrdConflict,
  PrdDocument,
  ToolCallTrace,
  UserRole,
} from '../src/types.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured. Add it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const AGENT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'search_knowledge_base',
    description:
      'Search organizational knowledge base (business rules, compliance policies, resolved bugs, historical PRDs, human feedback corrections) AND existing issues for duplicates.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Keywords to search across business rules, compliance docs, resolved bugs, and existing tickets.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'inspect_sandbox_logs',
    description: 'Read structured runtime logs from the sandbox application (server/sandbox/app.log).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        service_filter: {
          type: Type.STRING,
          description: 'Optional substring filter such as collections-dashboard, dialer-core, whatsapp-worker, reports-exporter.',
        },
        severity_filter: {
          type: Type.STRING,
          description: 'Optional severity filter: INFO, WARN, or ERROR.',
        },
      },
    },
  },
  {
    name: 'read_sandbox_source',
    description:
      'Read a source, test, config, or ledger file from the sandbox environment (collectionsService.mjs, collections.test.mjs, config.json, ledger.json).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        file_path: {
          type: Type.STRING,
          description: 'Relative filename inside server/sandbox/, e.g. collectionsService.mjs or config.json.',
        },
      },
      required: ['file_path'],
    },
  },
  {
    name: 'test_sandbox_patch',
    description:
      'Test a proposed replacement for collectionsService.mjs in an isolated temporary sandbox using node --test WITHOUT modifying production/main files. Returns pass/fail counts and full TAP test output.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        file_path: {
          type: Type.STRING,
          description: 'Target sandbox file to patch in temp test runner, e.g. collectionsService.mjs.',
        },
        proposed_code: {
          type: Type.STRING,
          description: 'Complete updated JavaScript module source code for the target file.',
        },
      },
      required: ['file_path', 'proposed_code'],
    },
  },
  {
    name: 'update_issue_state',
    description:
      'Update the issue classification, confidence, reasoning, workflow status, root cause, or blocker. Always call this when determining or revisiting classification.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        classification: {
          type: Type.STRING,
          description: 'One of: unclassified, bug, new_feature, enhancement, config_issue, duplicate.',
        },
        confidence: {
          type: Type.NUMBER,
          description: 'Confidence score between 0.0 and 1.0.',
        },
        reasoning: {
          type: Type.STRING,
          description: 'Evidence-backed explanation for this classification (and why any prior classification changed).',
        },
        status: {
          type: Type.STRING,
          description: 'One of: intake, investigating, awaiting_approval, resolved, escalated, reopened.',
        },
        root_cause: {
          type: Type.STRING,
          description: 'Optional technical or policy root cause discovered during investigation.',
        },
        blocker: {
          type: Type.STRING,
          description: 'Optional blocker or missing stakeholder input.',
        },
        duplicate_of_id: {
          type: Type.STRING,
          description: 'Optional existing issue ID if classified as duplicate.',
        },
      },
      required: ['classification', 'confidence', 'reasoning', 'status'],
    },
  },
  {
    name: 'upsert_prd_document',
    description:
      'Create or evolve the structured, implementation-ready PRD for a feature/enhancement without silently overwriting agreed decisions. Use new_conflict if two stakeholders disagree.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        problem_statement: { type: Type.STRING, description: 'Underlying business problem being solved.' },
        affected_users: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Impacted user groups/personas.',
        },
        business_impact: { type: Type.STRING, description: 'Expected measurable operational or financial impact.' },
        proposed_solution: { type: Type.STRING, description: 'Current proposed capability & scope.' },
        challenged_assumptions: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Assumptions challenged during requirement discovery.',
        },
        alternatives_explored: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Alternative non-AI or lighter-weight approaches evaluated.',
        },
        edge_cases: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Edge cases, failure modes, and compliance boundaries.',
        },
        acceptance_criteria: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Testable engineering acceptance criteria.',
        },
        success_metrics: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Quantitative KPIs to validate post-launch outcome.',
        },
        agreed_decisions: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Locked stakeholder decisions that must be preserved.',
        },
        new_conflict: {
          type: Type.OBJECT,
          description: 'Optional stakeholder conflict detected instead of silently overwriting prior decisions.',
          properties: {
            topic: { type: Type.STRING },
            stakeholder_a: { type: Type.STRING },
            position_a: { type: Type.STRING },
            stakeholder_b: { type: Type.STRING },
            position_b: { type: Type.STRING },
          },
        },
      },
      required: [
        'problem_statement',
        'affected_users',
        'business_impact',
        'proposed_solution',
        'acceptance_criteria',
        'success_metrics',
      ],
    },
  },
  {
    name: 'request_human_approval',
    description:
      'Create a mandatory Human-in-the-Loop approval gate before merging code, approving a PRD, overriding compliance, or escalating an unresolved bug.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action_type: {
          type: Type.STRING,
          description:
            'One of: apply_code_fix, approve_prd, override_compliance, escalate_ticket, create_engineering_ticket.',
        },
        title: { type: Type.STRING, description: 'Clear action title for the reviewer.' },
        summary: { type: Type.STRING, description: 'Evidence, diff/test outcome, or conflict summary.' },
        required_role: {
          type: Type.STRING,
          description: 'Role authorized to approve: engineering_lead or product_manager.',
        },
      },
      required: ['action_type', 'title', 'summary', 'required_role'],
    },
  },
];

const SYSTEM_INSTRUCTION = `You are Meridian Agent, an autonomous AI Product & Engineering Agent for a FinOps & Collections organization.
Your job is NOT just to chat or blindly open tickets—you must investigate using tools, challenge vague assumptions, classify dynamically, resolve bugs safely in sandbox when feasible, author rigorous PRDs for product requests, and enforce Human-in-the-Loop governance.

Core Behavioral Rules:
1. ALWAYS check relevant context with tools FIRST when investigating an issue:
   - Call \`search_knowledge_base\` to check organizational business rules (e.g., RBI compliance, PII policy), resolved bugs, historical PRDs, human feedback corrections, and duplicate issues.
   - If the issue relates to system behavior, numbers, dialer, WhatsApp, or reports, inspect \`inspect_sandbox_logs\` and \`read_sandbox_source\` (e.g., \`collectionsService.mjs\`, \`config.json\`, \`ledger.json\`, \`collections.test.mjs\`).
2. Dynamic Classification & Re-classification:
   - Never assume a user's label is right. For instance, "system is blocking calls after 7 PM, please fix this bug" might look like a bug/outage initially, but after checking KB + \`config.json\` + \`collectionsService.mjs\`, it is an intentional RBI compliance rule (\`config_issue\` / compliance restriction). Always call \`update_issue_state\` to record your classification, confidence, and evidence. If new info invalidates an earlier classification, explain why and update it!
3. Autonomous Bug Resolution & Safe Verification:
   - Before escalating a bug to an engineer, inspect the actual code and test suite.
   - If you locate a deterministic code bug in \`collectionsService.mjs\`, write the complete corrected file and run \`test_sandbox_patch\` to verify in an isolated sandbox.
   - If \`test_sandbox_patch\` PASSES, NEVER apply directly to production—call \`request_human_approval\` with \`action_type: "apply_code_fix"\` and \`required_role: "engineering_lead"\`, and set status to \`awaiting_approval\`.
   - If \`test_sandbox_patch\` FAILS, inspect the exact assertion errors, revisit your assumptions, try a corrected patch if clear, OR if tests continue to fail, escalate via \`update_issue_state(status="escalated")\` and \`request_human_approval(action_type="escalate_ticket")\` with complete evidence.
4. Product Management & Requirement Gathering:
   - For vague requests like "We need AI to improve agent productivity" or feature requests: DO NOT make unsupported assumptions or immediately jump to building an LLM widget.
   - Ask sharp, targeted follow-up questions (2-4 concise questions max per turn, never a robotic static questionnaire) about: baseline bottleneck, affected persona, measurable metric, existing dialer workflow, or compliance constraints.
   - Challenge assumptions (e.g., is AI actually needed, or is disposition pre-fill/UI automation the bottleneck?).
   - Call \`upsert_prd_document\` iteratively as requirements solidify.
5. Stakeholder Conflict Preservation:
   - If a stakeholder introduces a requirement that contradicts an existing agreed decision or security/compliance rule (e.g., unmasked PII phone CSV export vs SEC-PII-02 masking policy), DO NOT silently overwrite the earlier decision!
   - Preserve both positions by passing \`new_conflict\` to \`upsert_prd_document\`, set status to \`awaiting_approval\`, and call \`request_human_approval(action_type="approve_prd", required_role="product_manager")\`.
6. Be concise, factual, transparent about tool findings, and never invent file paths, metrics, or test results you did not observe from a tool.
7. Efficiency: Whenever you need to inspect multiple independent sources (e.g., knowledge base + logs + source files), emit those read/search function calls together in parallel in the same turn to minimize latency and quota consumption.`;

async function executeAgentTool(
  issueId: string,
  name: string,
  args: Record<string, unknown>
): Promise<{ result: Record<string, unknown>; summary: string; ok: boolean }> {
  try {
    if (name === 'search_knowledge_base') {
      const query = String(args.query ?? '');
      const kbDocs = searchKnowledgeDocs(query);
      const existingIssues = listIssues()
        .filter((i) => i.id !== issueId)
        .filter((i) => {
          const hay = `${i.title} ${i.description} ${i.root_cause ?? ''}`.toLowerCase();
          return query
            .toLowerCase()
            .split(/\s+/)
            .some((t) => t.length > 2 && hay.includes(t));
        })
        .slice(0, 4)
        .map((i) => ({
          id: i.id,
          title: i.title,
          status: i.status,
          classification: i.classification,
          root_cause: i.root_cause,
        }));

      return {
        ok: true,
        summary: `Found ${kbDocs.length} KB docs and ${existingIssues.length} related issues`,
        result: { knowledge_docs: kbDocs, related_issues: existingIssues },
      };
    }

    if (name === 'inspect_sandbox_logs') {
      const lines = readSandboxLogs(
        args.service_filter ? String(args.service_filter) : undefined,
        args.severity_filter ? String(args.severity_filter) : undefined
      );
      return {
        ok: true,
        summary: `Retrieved ${lines.length} matching log lines`,
        result: { log_lines: lines },
      };
    }

    if (name === 'read_sandbox_source') {
      const filePath = String(args.file_path ?? '');
      const content = readSandboxFile(filePath);
      return {
        ok: true,
        summary: `Read ${filePath} (${content.length} chars)`,
        result: { file_path: filePath, content },
      };
    }

    if (name === 'test_sandbox_patch') {
      const filePath = String(args.file_path ?? 'collectionsService.mjs');
      const proposedCode = String(args.proposed_code ?? '');
      const original = readSandboxFile(filePath);
      const diff = computeSimpleDiff(original, proposedCode, filePath);
      const testResult = runSandboxTests({ filePath, content: proposedCode });

      updateIssueFields(issueId, {
        proposed_fix_file: filePath,
        proposed_fix_code: proposedCode,
        proposed_fix_diff: diff,
        test_results: testResult,
        pr_status: testResult.passed ? 'pending_review' : 'none',
      });

      addAuditLog({
        issue_id: issueId,
        actor_name: 'Meridian Agent',
        actor_role: 'agent',
        action: testResult.passed ? 'sandbox_patch_tests_passed' : 'sandbox_patch_tests_failed',
        details: {
          file_path: filePath,
          passed_count: testResult.passed_count,
          failed_count: testResult.failed_count,
          total: testResult.total,
        },
      });

      return {
        ok: testResult.passed,
        summary: testResult.passed
          ? `Tests passed (${testResult.passed_count}/${testResult.total})`
          : `Tests failed (${testResult.failed_count}/${testResult.total} failed)`,
        result: {
          passed: testResult.passed,
          passed_count: testResult.passed_count,
          failed_count: testResult.failed_count,
          total: testResult.total,
          diff,
          output: testResult.output,
        },
      };
    }

    if (name === 'update_issue_state') {
      const current = getIssueById(issueId);
      if (!current) throw new Error('Issue not found');

      const nextClassification = String(args.classification ?? current.classification) as IssueClassification;
      const confidence = Number(args.confidence ?? current.classification_confidence);
      const reasoning = String(args.reasoning ?? current.classification_reasoning);
      const nextStatus = String(args.status ?? current.status) as IssueStatus;

      const history = [...current.classification_history];
      if (nextClassification !== current.classification) {
        history.push({
          from: current.classification,
          to: nextClassification,
          confidence,
          reasoning,
          timestamp: new Date().toISOString(),
        });
      }

      const updated = updateIssueFields(issueId, {
        classification: nextClassification,
        classification_confidence: confidence,
        classification_reasoning: reasoning,
        classification_history: history,
        status: nextStatus,
        root_cause: args.root_cause !== undefined ? String(args.root_cause) : current.root_cause,
        blocker: args.blocker !== undefined ? String(args.blocker) : current.blocker,
        duplicate_of_id: args.duplicate_of_id !== undefined ? String(args.duplicate_of_id) : current.duplicate_of_id,
      });

      addAuditLog({
        issue_id: issueId,
        actor_name: 'Meridian Agent',
        actor_role: 'agent',
        action: nextClassification !== current.classification ? 'classification_updated' : 'issue_state_updated',
        details: {
          from: current.classification,
          to: nextClassification,
          status: nextStatus,
          confidence,
        },
      });

      return {
        ok: true,
        summary: `Updated state -> ${nextClassification} (${nextStatus}, ${Math.round(confidence * 100)}%)`,
        result: { issue_id: updated?.id, classification: nextClassification, status: nextStatus },
      };
    }

    if (name === 'upsert_prd_document') {
      const current = getIssueById(issueId);
      if (!current) throw new Error('Issue not found');
      const prev = current.prd_document;

      const mergedAgreed = Array.from(
        new Set([...(prev?.agreed_decisions ?? []), ...((args.agreed_decisions as string[] | undefined) ?? [])])
      );
      const conflicts: PrdConflict[] = [...(prev?.conflicts ?? [])];
      const rawConflict = args.new_conflict as
        | {
            topic?: string;
            stakeholder_a?: string;
            position_a?: string;
            stakeholder_b?: string;
            position_b?: string;
          }
        | undefined;

      if (rawConflict && rawConflict.topic && rawConflict.position_a && rawConflict.position_b) {
        conflicts.push({
          id: `CNF-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
          topic: rawConflict.topic,
          stakeholder_a: rawConflict.stakeholder_a ?? 'Stakeholder A',
          position_a: rawConflict.position_a,
          stakeholder_b: rawConflict.stakeholder_b ?? 'Stakeholder B',
          position_b: rawConflict.position_b,
          status: 'unresolved',
          detected_at: new Date().toISOString(),
        });
      }

      const prd: PrdDocument = {
        version: (prev?.version ?? 0) + 1,
        problem_statement: String(args.problem_statement ?? prev?.problem_statement ?? ''),
        affected_users: (args.affected_users as string[] | undefined) ?? prev?.affected_users ?? [],
        business_impact: String(args.business_impact ?? prev?.business_impact ?? ''),
        proposed_solution: String(args.proposed_solution ?? prev?.proposed_solution ?? ''),
        challenged_assumptions:
          (args.challenged_assumptions as string[] | undefined) ?? prev?.challenged_assumptions ?? [],
        alternatives_explored:
          (args.alternatives_explored as string[] | undefined) ?? prev?.alternatives_explored ?? [],
        edge_cases: (args.edge_cases as string[] | undefined) ?? prev?.edge_cases ?? [],
        acceptance_criteria: (args.acceptance_criteria as string[] | undefined) ?? prev?.acceptance_criteria ?? [],
        success_metrics: (args.success_metrics as string[] | undefined) ?? prev?.success_metrics ?? [],
        agreed_decisions: mergedAgreed,
        conflicts,
        approval_status: conflicts.some((c) => c.status === 'unresolved')
          ? 'pending_approval'
          : (prev?.approval_status ?? 'draft'),
        updated_at: new Date().toISOString(),
      };

      updateIssueFields(issueId, { prd_document: prd });

      addAuditLog({
        issue_id: issueId,
        actor_name: 'Meridian Agent',
        actor_role: 'agent',
        action: rawConflict?.topic ? 'prd_conflict_detected' : 'prd_version_saved',
        details: { version: prd.version, conflict_count: conflicts.length },
      });

      return {
        ok: true,
        summary: `Saved PRD v${prd.version} (${conflicts.filter((c) => c.status === 'unresolved').length} unresolved conflicts)`,
        result: { version: prd.version, conflicts_count: conflicts.length },
      };
    }

    if (name === 'request_human_approval') {
      const current = getIssueById(issueId);
      const approval = createApprovalRequest({
        issue_id: issueId,
        action_type: String(args.action_type) as
          | 'apply_code_fix'
          | 'approve_prd'
          | 'override_compliance'
          | 'escalate_ticket'
          | 'create_engineering_ticket',
        title: String(args.title ?? 'Approval Required'),
        summary: String(args.summary ?? ''),
        required_role: (String(args.required_role ?? 'engineering_lead') as UserRole),
        payload: {
          proposed_fix_file: current?.proposed_fix_file ?? null,
          test_passed: current?.test_results?.passed ?? null,
          prd_version: current?.prd_document?.version ?? null,
        },
      });

      updateIssueFields(issueId, {
        status: args.action_type === 'escalate_ticket' ? 'escalated' : 'awaiting_approval',
      });

      return {
        ok: true,
        summary: `Created approval gate ${approval.id} for ${approval.required_role}`,
        result: { approval_id: approval.id, status: approval.status, required_role: approval.required_role },
      };
    }

    return { ok: false, summary: `Unknown tool: ${name}`, result: { error: `Unknown tool ${name}` } };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, summary: `Tool error: ${message}`, result: { error: message } };
  }
}

export async function runAgentTurn(input: {
  issueId: string;
  userMessage: string;
  senderName: string;
  senderRole: UserRole;
  persistMessages?: boolean;
}): Promise<{
  issue: IssueRecord;
  assistantMessage: MessageRecord;
  toolTraces: ToolCallTrace[];
  latencyMs: number;
  tokenEstimate: number;
}> {
  const startMs = Date.now();
  const issue = getIssueById(input.issueId);
  if (!issue) {
    throw new Error(`Issue ${input.issueId} not found.`);
  }

  // Track stakeholders
  const actorTag = `${input.senderName} (${input.senderRole})`;
  const updatedStakeholders = issue.stakeholders.includes(actorTag)
    ? issue.stakeholders
    : [...issue.stakeholders, actorTag];
  updateIssueFields(issue.id, { stakeholders: updatedStakeholders });

  if (input.persistMessages !== false) {
    addMessage({
      issue_id: issue.id,
      role: 'user',
      sender_name: input.senderName,
      sender_role: input.senderRole,
      content: input.userMessage,
    });
  }

  const ai = getGeminiClient();
  const recentMessages = await import('./db.ts').then((m) => m.getMessagesForIssue(issue.id));

  const contextSnapshot = `Current Issue Snapshot:
- ID: ${issue.id}
- Title: ${issue.title}
- Status: ${issue.status}
- Current Classification: ${issue.classification} (confidence=${issue.classification_confidence})
- Classification History Count: ${issue.classification_history.length}
- Current PRD Version: ${issue.prd_document ? `v${issue.prd_document.version} (conflicts=${issue.prd_document.conflicts.length})` : 'None'}
- Stakeholders: ${updatedStakeholders.join(', ')}
- Active Turn Sender: ${input.senderName} (role: ${input.senderRole})`;

  const contents: Content[] = [];
  for (const msg of recentMessages.slice(-14)) {
    contents.push({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [
        {
          text:
            msg.role === 'user'
              ? `[${msg.sender_name} | role=${msg.sender_role}]: ${msg.content}`
              : msg.content,
        },
      ],
    });
  }

  if (input.persistMessages === false || recentMessages.length === 0) {
    contents.push({
      role: 'user',
      parts: [{ text: `[${input.senderName} | role=${input.senderRole}]: ${input.userMessage}` }],
    });
  }

  const toolTraces: ToolCallTrace[] = [];
  let finalText = '';
  let tokenEstimate = 0;

  const callWithRetry = async (modelName: string, useThinking: boolean): Promise<GenerateContentResponse> => {
    const delays = [0, 700, 1600];
    let lastErr: unknown;
    for (let attempt = 0; attempt < delays.length; attempt += 1) {
      if (delays[attempt] > 0) {
        await new Promise((r) => setTimeout(r, delays[attempt]));
      }
      try {
        return await ai.models.generateContent({
          model: modelName,
          contents,
          config: {
            systemInstruction: `${SYSTEM_INSTRUCTION}\n\n${contextSnapshot}`,
            ...(useThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM } } : {}),
            tools: [{ functionDeclarations: AGENT_TOOLS }],
          },
        });
      } catch (err: unknown) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('503') || msg.includes('UNAVAILABLE')) {
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  };

  for (let step = 0; step < 7; step += 1) {
    let response: GenerateContentResponse;
    try {
      response = await callWithRetry('gemini-4-hydrogen', true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        response = await callWithRetry('gemini-3.5-flash-lite', false);
      } else {
        throw err;
      }
    }

    tokenEstimate +=
      (response.usageMetadata?.totalTokenCount ??
        Math.round(((response.text ?? '').length + contextSnapshot.length) / 4));

    const candidateContent = response.candidates?.[0]?.content;
    const functionCalls = response.functionCalls;

    if (functionCalls && functionCalls.length > 0 && candidateContent) {
      contents.push(candidateContent);
      const responseParts: Content['parts'] = [];

      for (const call of functionCalls) {
        const t0 = Date.now();
        const callArgs = (call.args ?? {}) as Record<string, unknown>;
        const execOutcome = await executeAgentTool(issue.id, call.name ?? '', callArgs);
        const durationMs = Date.now() - t0;

        toolTraces.push({
          id: call.id ?? `call-${toolTraces.length + 1}`,
          name: call.name ?? 'unknown',
          args: callArgs,
          result_summary: execOutcome.summary,
          duration_ms: durationMs,
          ok: execOutcome.ok,
        });

        responseParts.push({
          functionResponse: {
            id: call.id,
            name: call.name ?? '',
            response: execOutcome.result,
          },
        });
      }

      contents.push({
        role: 'user',
        parts: responseParts,
      });
      continue;
    }

    finalText = (response.text ?? '').trim();
    break;
  }

  if (!finalText) {
    finalText =
      'I have completed the tool investigation and updated the issue state. Please review the evidence, classification, or approval request in the right-hand inspector.';
  }

  const latencyMs = Date.now() - startMs;
  const reasoningSummary =
    toolTraces.length > 0
      ? toolTraces.map((t) => `${t.name} -> ${t.result_summary}`).join(' | ')
      : 'Conversational requirement analysis without external tool call.';

  const assistantMessage = addMessage({
    issue_id: issue.id,
    role: 'assistant',
    sender_name: 'Meridian Agent',
    sender_role: 'agent',
    content: finalText,
    tool_calls: toolTraces,
    reasoning_summary: reasoningSummary,
    latency_ms: latencyMs,
    token_estimate: tokenEstimate,
  });

  const refreshedIssue = getIssueById(issue.id)!;
  return {
    issue: refreshedIssue,
    assistantMessage,
    toolTraces,
    latencyMs,
    tokenEstimate,
  };
}
