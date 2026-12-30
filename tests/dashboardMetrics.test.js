import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPaymentTrend, buildInsuranceSummary, buildRepairStages, buildFirmDistribution, moneyValue } from '../src/utils/dashboardMetrics.js';

const now = new Date(2026, 11, 30);

test('payment graph distinguishes dated payments from current outstanding entries and keeps undated totals', () => {
  const payments = [
    { paymentStatus: 'Paid', billAmount: '₹1,20,000', paymentDate: '2026-12-01' },
    { paymentStatus: 'Payment Pending', billAmount: 7000, timestamp: '11/28/2026 13:10:20' },
    { paymentStatus: 'Payment Completed', billAmount: 3000, createdAt: '2026-12-01' },
    { paymentStatus: 'Payment Pending', billAmount: 2000 },
    { paymentStatus: 'Cancelled', billAmount: 999999, paymentDate: '2026-12-02' },
  ];
  const before = JSON.stringify(payments);
  const result = buildPaymentTrend(payments, 6, now);
  assert.equal(result.months.length, 6);
  assert.equal(result.months.at(-1).paid, 120000);
  assert.equal(result.months.at(-2).pending, 7000);
  assert.equal(result.paidTotal, 123000);
  assert.equal(result.pendingTotal, 9000);
  assert.equal(result.undatedCount, 2);
  assert.equal(JSON.stringify(payments), before);
});

test('month ranges cross years and do not mix the same month in different years', () => {
  const result = buildPaymentTrend([{ paymentStatus: 'Paid', billAmount: 500, paymentDate: '2025-12-01' }], 12, new Date(2027, 0, 5));
  assert.equal(result.months[0].key, '2026-02');
  assert.equal(result.months.at(-1).key, '2027-01');
  assert.equal(result.months.reduce((sum, month) => sum + month.paid, 0), 0);
});

test('insurance ring counts vehicles once, ignores untaken cover dates and separates missing dates', () => {
  const cars = Array.from({ length: 5 }, (_, i) => ({ vehicleId: `V${i}`, carName: `Car ${i}` }));
  const policies = [
    { vehicleId: 'V0', renewalDate: '2026-01-01' },
    { vehicleId: 'V0', renewalDate: '2027-02-01', hasThirdParty: 'No', tpEndDate: '2025-01-01' },
    { vehicleId: 'V1', renewalDate: '2027-01-02' },
    { vehicleId: 'V2', renewalDate: '2026-12-29' },
    { vehicleId: 'V3' },
  ];
  const result = buildInsuranceSummary(cars, policies, now);
  assert.deepEqual(result.counts, { active: 1, due: 1, expired: 1, missing: 1, unknown: 1 });
  assert.equal(result.coverage, 40);
  assert.equal(result.categories.reduce((sum, category) => sum + category.value, 0), cars.length);
});

test('policy name fallback cannot cross-link two cars sharing a name', () => {
  const result = buildInsuranceSummary([{ vehicleId: 'A', carName: 'Same' }, { vehicleId: 'B', carName: 'Same' }], [{ carName: 'Same', renewalDate: '2027-02-01' }], now);
  assert.equal(result.counts.missing, 2);
});

test('repair stages are mutually exclusive, with delivery completion taking precedence', () => {
  const repairs = [0, 1, 2, 3].map(i => ({ repairNo: `R${i}` }));
  const stages = buildRepairStages(repairs, [{ repairNo: 'R1', approvalStatus: 'Pending' }, { repairNo: 'R2', approvalStatus: 'Approved' }, { repairNo: 'R3', approvalStatus: 'Approved' }], [{ repairNo: 'R3', actualDate3: '2026-12-29' }]);
  assert.deepEqual(stages.map(stage => stage.value), [1, 1, 1, 1]);
});

test('firm distribution retains unassigned vehicles and handles empty data safely', () => {
  assert.deepEqual(buildFirmDistribution([{ firmName: ' Alpha ' }, { firmName: 'alpha' }, {}]).map(group => group.value), [2, 1]);
  assert.equal(buildInsuranceSummary([], [], now).coverage, 0);
  assert.equal(buildPaymentTrend([], 6, now).paidTotal, 0);
  assert.equal(moneyValue('unavailable'), 0);
  assert.equal(moneyValue('₹15,000'), 15000);
});
