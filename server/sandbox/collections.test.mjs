import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateDailyCollections,
  canPlaceCustomerCall,
  generateCollectionReportCsv,
  getAgentWrapUpMetrics,
} from './collectionsService.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ledger = JSON.parse(fs.readFileSync(path.join(__dirname, 'ledger.json'), 'utf8'));

test('calculateDailyCollections excludes REVERSED and FAILED transactions', () => {
  const sample = [
    { id: 'TX-1', amount: 5000, status: 'SETTLED', timestampUtc: '2026-12-12T06:00:00Z' },
    { id: 'TX-2', amount: 3500, status: 'REVERSED', timestampUtc: '2026-12-12T07:00:00Z' },
    { id: 'TX-3', amount: 2000, status: 'FAILED', timestampUtc: '2026-12-12T08:00:00Z' },
  ];
  const res = calculateDailyCollections(sample, '2026-12-12');
  assert.equal(res.totalAmount, 5000);
  assert.equal(res.transactionCount, 1);
});

test('calculateDailyCollections converts UTC timestamps to IST (+05:30) business day', () => {
  // 2026-12-11T19:30:00Z is 2026-12-12T01:00:00+05:30 in IST!
  const res = calculateDailyCollections(ledger, '2026-12-12');
  // Expected settled IST 2026-12-12: TX-101 (12000) + TX-102 (8500) + TX-105 (4500 late UTC = 01:00 IST Dec 12) = 25000
  assert.equal(res.totalAmount, 25000);
  assert.equal(res.transactionCount, 3);
});

test('canPlaceCustomerCall blocks outbound calls at or after 19:00 IST (compliance)', () => {
  const afterSeven = canPlaceCustomerCall(19);
  assert.equal(afterSeven.allowed, false);
  assert.equal(afterSeven.policyRef, 'RBI-COL-2024-7PM');

  const afternoon = canPlaceCustomerCall(15);
  assert.equal(afternoon.allowed, true);
});

test('generateCollectionReportCsv masks borrower phone numbers by default', () => {
  const csv = generateCollectionReportCsv(
    [{ id: 'TX-1', borrowerPhone: '9876543210', amount: 1000, status: 'SETTLED', timestampUtc: '2026-12-12T06:00:00Z' }],
    true
  );
  assert.ok(csv.includes('XXXXXX3210'));
  assert.ok(!csv.includes('9876543210'));
});

test('getAgentWrapUpMetrics computes average handle and wrap-up seconds', () => {
  const metrics = getAgentWrapUpMetrics([
    { handleSec: 180, wrapUpSec: 50 },
    { handleSec: 220, wrapUpSec: 46 },
  ]);
  assert.equal(metrics.avgHandleSec, 200);
  assert.equal(metrics.avgWrapUpSec, 48);
});
