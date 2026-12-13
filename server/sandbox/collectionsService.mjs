/**
 * Meridian Sandbox — Collections, Dialer Compliance & Reporting Microservice
 * Note: This module intentionally contains a seeded calculation bug in
 * `calculateDailyCollections` for autonomous investigation and test-driven fixing.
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
      reason: `Outbound borrower calls are restricted outside ${start}:00–${cutoff}:00 IST per RBI Fair Practices compliance.`,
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
      ? `XXXXXX${String(tx.borrowerPhone || '').slice(-4)}`
      : String(tx.borrowerPhone || '');
    return `${tx.id},${phone},${tx.amount},${tx.status},${tx.timestampUtc}`;
  });
  return [header, ...rows].join('\n');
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
