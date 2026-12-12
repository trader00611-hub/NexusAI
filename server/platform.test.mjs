import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeSimpleDiff,
  readSandboxFile,
  resolveSandboxFile,
  runSandboxTests,
} from './sandboxRunner.ts';

test('resolveSandboxFile blocks directory traversal outside sandbox', () => {
  assert.throws(() => resolveSandboxFile('../../server.ts'), /Access denied/);
  assert.throws(() => resolveSandboxFile('../db.ts'), /Access denied/);
});

test('runSandboxTests detects seeded collections calculation bug in isolated temp dir', () => {
  const current = readSandboxFile('collectionsService.mjs');
  const buggyCode = current
    .replace('toIstDateString(tx.timestampUtc)', 'tx.timestampUtc.slice(0, 10)')
    .replace("tx.status === 'SETTLED'", "tx.status !== 'CANCELLED_LEGACY'");

  const res = runSandboxTests({ filePath: 'collectionsService.mjs', content: buggyCode });
  assert.equal(res.passed, false);
  assert.equal(res.failed_count, 2);
  assert.equal(res.passed_count, 3);
});

test('runSandboxTests verifies fixed collections calculation passes 5/5 in temp dir without mutating disk', () => {
  const beforeDisk = fs.readFileSync(path.resolve(process.cwd(), 'server/sandbox/collectionsService.mjs'), 'utf8');
  const fixedCode = beforeDisk
    .replace('tx.timestampUtc.slice(0, 10)', 'toIstDateString(tx.timestampUtc)')
    .replace("tx.status !== 'CANCELLED_LEGACY'", "tx.status === 'SETTLED'");

  const res = runSandboxTests({ filePath: 'collectionsService.mjs', content: fixedCode });
  assert.equal(res.passed, true);
  assert.equal(res.passed_count, 5);
  assert.equal(res.failed_count, 0);

  const afterDisk = fs.readFileSync(path.resolve(process.cwd(), 'server/sandbox/collectionsService.mjs'), 'utf8');
  assert.equal(afterDisk, beforeDisk);
});

test('computeSimpleDiff generates readable line-level patch diff', () => {
  const diff = computeSimpleDiff('const a = 1;\n', 'const a = 2;\n', 'sample.mjs');
  assert.ok(diff.includes('--- a/sample.mjs'));
  assert.ok(diff.includes('- 1: const a = 1;'));
  assert.ok(diff.includes('+ 1: const a = 2;'));
});
