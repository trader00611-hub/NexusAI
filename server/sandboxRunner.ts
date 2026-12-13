import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TestSuiteResult } from '../src/types.ts';

export const SANDBOX_DIR = path.resolve(process.cwd(), 'server', 'sandbox');

export const ORIGINAL_COLLECTIONS_SERVICE = `/**
 * Meridian Sandbox — Collections, Dialer Compliance & Reporting Microservice
 * Note: This module intentionally contains a seeded calculation bug in
 * \`calculateDailyCollections\` for autonomous investigation and test-driven fixing.
 */

export function toIstDateString(utcIsoString) {
  const date = new Date(utcIsoString);
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(date.getTime() + istOffsetMs);
  return istDate.toISOString().slice(0, 10);
}

/**
 * BUGGY IMPLEMENTATION (for Scenario 1 & Scenario 5 demonstration):
 * 1) Does not filter for status === 'SETTLED' (accidentally sums REVERSED & FAILED).
 * 2) Uses raw UTC slice(0, 10) instead of IST business date boundary.
 */
export function calculateDailyCollections(records, targetDateIst) {
  let totalAmount = 0;
  let transactionCount = 0;

  for (const tx of records) {
    const recordDate = tx.timestampUtc.slice(0, 10);
    if (recordDate === targetDateIst && tx.status !== 'CANCELLED_LEGACY') {
      totalAmount += Number(tx.amount);
      transactionCount += 1;
    }
  }

  return {
    dateIst: targetDateIst,
    totalAmount,
    transactionCount,
  };
}

/**
 * Intentional RBI Compliance Guard (Scenario 3: 7 PM Dialer Restriction).
 * Policy Ref: RBI-COL-2024-7PM
 */
export function canPlaceCustomerCall(hourIst, config = { compliance_call_cutoff_hour: 19, compliance_call_start_hour: 9 }) {
  const start = config.compliance_call_start_hour ?? 9;
  const cutoff = config.compliance_call_cutoff_hour ?? 19;

  if (hourIst < start || hourIst >= cutoff) {
    return {
      allowed: false,
      policyRef: 'RBI-COL-2024-7PM',
      reason: \`Outbound borrower calls are restricted outside \${start}:00–\${cutoff}:00 IST per RBI Fair Practices compliance.\`,
    };
  }

  return {
    allowed: true,
    policyRef: 'RBI-COL-2024-7PM',
    reason: 'Within permitted calling window.',
  };
}

export function generateCollectionReportCsv(records, maskPii = true) {
  const header = 'tx_id,borrower_phone,amount,status,timestamp_utc';
  const rows = records.map((tx) => {
    const phone = maskPii
      ? \`XXXXXX\${String(tx.borrowerPhone || '').slice(-4)}\`
      : String(tx.borrowerPhone || '');
    return \`\${tx.id},\${phone},\${tx.amount},\${tx.status},\${tx.timestampUtc}\`;
  });
  return [header, ...rows].join('\\n');
}

export function getAgentWrapUpMetrics(calls) {
  if (!calls.length) return { avgHandleSec: 0, avgWrapUpSec: 0 };
  const totalHandle = calls.reduce((acc, c) => acc + c.handleSec, 0);
  const totalWrap = calls.reduce((acc, c) => acc + c.wrapUpSec, 0);
  return {
    avgHandleSec: Math.round(totalHandle / calls.length),
    avgWrapUpSec: Math.round(totalWrap / calls.length),
  };
}
`;

export function resolveSandboxFile(relativePath: string): string {
  const cleaned = relativePath.replace(/^\/+/, '').replace(/^server\/sandbox\//, '');
  const resolved = path.resolve(SANDBOX_DIR, cleaned);
  if (!resolved.startsWith(SANDBOX_DIR + path.sep)) {
    throw new Error('Access denied: path must remain inside sandbox directory.');
  }
  return resolved;
}

export function listSandboxFiles(): Array<{ name: string; size: number }> {
  const entries = fs.readdirSync(SANDBOX_DIR, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => ({
      name: e.name,
      size: fs.statSync(path.join(SANDBOX_DIR, e.name)).size,
    }));
}

export function readSandboxFile(relativePath: string): string {
  const resolved = resolveSandboxFile(relativePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Sandbox file not found: ${relativePath}`);
  }
  return fs.readFileSync(resolved, 'utf8');
}

export function readSandboxLogs(serviceFilter?: string, severityFilter?: string): string[] {
  const logContent = readSandboxFile('app.log');
  const lines = logContent.split('\n').filter((line) => line.trim().length > 0);
  return lines.filter((line) => {
    const matchService = !serviceFilter || line.toLowerCase().includes(serviceFilter.toLowerCase());
    const matchSeverity = !severityFilter || line.toUpperCase().includes(severityFilter.toUpperCase());
    return matchService && matchSeverity;
  });
}

export function computeSimpleDiff(oldText: string, newText: string, fileName: string): string {
  const oldLines = oldText.split('\n');
  const newLines = newText.split('\n');
  const out: string[] = [`--- a/${fileName}`, `+++ b/${fileName}`];
  const maxLen = Math.max(oldLines.length, newLines.length);

  for (let i = 0; i < maxLen; i += 1) {
    const a = oldLines[i];
    const b = newLines[i];
    if (a === b) continue;
    if (a !== undefined) out.push(`- ${i + 1}: ${a}`);
    if (b !== undefined) out.push(`+ ${i + 1}: ${b}`);
  }

  return out.join('\n');
}

function parseNodeTestOutput(rawOutput: string): { total: number; passedCount: number; failedCount: number; passed: boolean } {
  const passMatches = rawOutput.match(/^ok \d+/gm) ?? [];
  const failMatches = rawOutput.match(/^not ok \d+/gm) ?? [];
  const totalMatch = rawOutput.match(/# tests (\d+)/);
  const passSumMatch = rawOutput.match(/# pass (\d+)/);
  const failSumMatch = rawOutput.match(/# fail (\d+)/);

  const total = totalMatch ? Number(totalMatch[1]) : passMatches.length + failMatches.length;
  const passedCount = passSumMatch ? Number(passSumMatch[1]) : passMatches.length;
  const failedCount = failSumMatch ? Number(failSumMatch[1]) : failMatches.length;

  return {
    total,
    passedCount,
    failedCount,
    passed: failedCount === 0 && total > 0,
  };
}

export function runSandboxTests(candidatePatch?: { filePath: string; content: string }): TestSuiteResult {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meridian-sandbox-'));
  try {
    fs.cpSync(SANDBOX_DIR, tempDir, { recursive: true });
    let targetFile = 'collectionsService.mjs';

    if (candidatePatch) {
      const cleaned = candidatePatch.filePath.replace(/^\/+/, '').replace(/^server\/sandbox\//, '');
      const tempTarget = path.resolve(tempDir, cleaned);
      if (!tempTarget.startsWith(tempDir + path.sep)) {
        throw new Error('Invalid candidate patch path.');
      }
      targetFile = cleaned;
      fs.writeFileSync(tempTarget, candidatePatch.content, 'utf8');
    }

    let rawOutput = '';
    const childEnv = { ...process.env };
    delete childEnv.NODE_TEST_CONTEXT;
    try {
      rawOutput = execFileSync(process.execPath, ['--test', '--test-reporter=tap', path.join(tempDir, 'collections.test.mjs')], {
        encoding: 'utf8',
        timeout: 8000,
        env: childEnv,
      });
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      rawOutput = `${e.stdout ?? ''}\n${e.stderr ?? ''}\n${e.message ?? ''}`.trim();
    }

    const stats = parseNodeTestOutput(rawOutput);
    return {
      passed: stats.passed,
      total: stats.total,
      passed_count: stats.passedCount,
      failed_count: stats.failedCount,
      target_file: targetFile,
      output: rawOutput,
      ran_at: new Date().toISOString(),
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

export function applyApprovedSandboxPatch(filePath: string, content: string): TestSuiteResult {
  const resolved = resolveSandboxFile(filePath);
  if (path.basename(resolved) === 'collections.test.mjs') {
    throw new Error('Modifying test files via autonomous patch is disallowed for safety.');
  }
  const verifyResult = runSandboxTests({ filePath, content });
  if (!verifyResult.passed) {
    throw new Error('Refusing to merge patch: test suite failed verification.');
  }
  fs.writeFileSync(resolved, content, 'utf8');
  return verifyResult;
}

export function resetSandboxToDefault(): TestSuiteResult {
  const target = resolveSandboxFile('collectionsService.mjs');
  fs.writeFileSync(target, ORIGINAL_COLLECTIONS_SERVICE, 'utf8');
  return runSandboxTests();
}
