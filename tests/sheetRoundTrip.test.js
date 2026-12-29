// Regression tests for bugs found when testing against the live Google Sheet (Nov 2026).
// Rows below are copied from what the sheet actually returned.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parseAnyDate, daysUntil } from '../src/utils/dateUtils.js';
import { generateEmiNo } from '../src/utils/idGenerator.js';
import { mapSheetRowToPayment, mapPaymentToSheet, mergeSheetPayments, vehiclePayNumberUpdates } from '../src/utils/paymentSheet.js';
import { resolvePaymentDetails, assignVehiclePayNumbers, vehiclePayKey } from '../src/utils/paymentDetails.js';
import { buildGooglePaymentFormUrl, normalizePaymentStatus, getPaymentHistory, applyEmiPayments } from '../src/utils/emiWorkflow.js';
import { buildEmiSchedule, filterEmiSchedule } from '../src/utils/emiSchedule.js';

const loadAppsScript = () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync('google-apps-script/Code.gs', 'utf8'), context);
  return context;
};

test('sheet Completed with Actual moves EMI to paid history and enables the next installment', () => {
  const car = { vehicleId: 'CAR-0008', emiNo: 'EMI-0001', loanAmount: 720000, emiAmount: 15000, totalEmis: 48, paidEmis: 0, paidEmiAmount: 0, emiStartDate: '2026-12-11' };
  const pending = { id: 'pay_EMI-0001-0001', paymentNo: 'EMI-0001-0001', sourceType: 'EMI', emiNo: 'EMI-0001', vehicleId: car.vehicleId, installmentNo: 1, basePaidEmis: 0, basePaidAmount: 0, billAmount: 15000, paymentStatus: 'Payment Pending', workflowStatus: 'Completed' };
  const row = { ...pending, 'Payment Status': 'Completed', Actual: '12/29/2026', 'Date Of payment': '' };
  const merged = mergeSheetPayments([pending], [row]);
  assert.equal(merged[0].paymentStatus, 'Payment Completed', 'normal sheet status overrides stale internal Pending');
  assert.equal(merged[0].paymentDate, '12/29/2026');
  assert.equal(getPaymentHistory(merged).length, 1);
  const updated = applyEmiPayments([car], merged)[0];
  assert.equal(updated.paidEmis, 1);
  assert.equal(updated.paidEmiAmount, '15000');
  const schedule = buildEmiSchedule(updated, merged);
  assert.equal(filterEmiSchedule(schedule, 'pending').length, 47);
  assert.equal(schedule[1].canProcess, true);
  assert.equal(schedule[1].dueDate, '2027-01-11');
  assert.deepEqual(applyEmiPayments([updated], mergeSheetPayments(merged, [row])), [updated]);
});

test('payment status aliases are recognized without mistaking EMI submission for paid confirmation', () => {
  for (const status of ['Completed', ' completed ', 'PAID', 'Payment Completed']) assert.equal(normalizePaymentStatus(status), 'Payment Completed');
  const pending = mapSheetRowToPayment({ id: 'pending1', paymentStatus: 'Payment Pending', workflowStatus: 'Completed', Actual: '12/29/2026' });
  assert.equal(pending.paymentStatus, 'Payment Pending');
  assert.equal(pending.paymentDate, '');
  assert.equal(getPaymentHistory([pending]).length, 0);
});

test('Apps Script recognizes Completed, preserves confirmation on retry and carries Actual as paid date', () => {
  const ctx = loadAppsScript();
  const normalized = ctx.normalizePaymentData({ paymentStatus: 'Payment Pending', 'Payment Status': 'Completed', Actual: '12/29/2026' });
  assert.equal(normalized.paymentStatus, 'Payment Completed');
  assert.equal(normalized['Payment Status'], 'Payment Completed');
  assert.equal(normalized['Date Of payment'], '12/29/2026');
  const sheet = makePaymentSheet([{ id: 'paid1', 'Payment Status': 'Completed', Actual: '12/29/2026' }]);
  ctx.upsertPaymentRow(sheet, 6, paymentHeaders, ctx.normalizePaymentData({ id: 'paid1', paymentStatus: 'Payment Pending' }), 'id', 'paid1');
  assert.equal(sheet.rows()[0]['Payment Status'], 'Completed');
  assert.equal(sheet.rows()[0].Actual, '12/29/2026');
});

const paymentHeaders = ['Timestamp', 'Vehicle Pay Number', 'Unique Number', 'Vehicle Id', 'Firm Name', 'To Payment',
  'Vehicle Name', 'Date Of payment', 'Bill Amount', 'Bill Image', 'Planned', 'Actual', 'Delay', 'Payment Status',
  'id', 'paymentNo', 'sourceType', 'emiNo', 'installmentNo', 'createdAt'];

const makePaymentSheet = (records = []) => {
  const grid = Array.from({ length: 5 }, () => paymentHeaders.map(() => ''));
  grid.push([...paymentHeaders]);
  records.forEach(record => grid.push(paymentHeaders.map(header => record[header] ?? '')));
  const row = r => { while (grid.length < r) grid.push(paymentHeaders.map(() => '')); return grid[r - 1]; };
  const sheet = {
    getDataRange: () => ({ getValues: () => grid.map(values => [...values]) }),
    getLastRow: () => grid.length,
    getMaxRows: () => 1000,
    getRange: (r, c, nr = 1, nc = 1) => ({
      getFormulas: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => {
        const value = row(r + i)[c + j - 1];
        return typeof value === 'string' && value.startsWith('=') ? value : '';
      })),
      setValue: value => { row(r)[c - 1] = value; },
    }),
    rows: () => grid.slice(6).map(values => Object.fromEntries(paymentHeaders.map((header, i) => [header, values[i]]))),
  };
  return sheet;
};

test('Apps Script maps older EMI payloads into normal Payment columns and corrects loan-only Unique Number', () => {
  const ctx = loadAppsScript();
  const normalized = ctx.normalizePaymentData({
    id: 'pay_EMI-0001-0001', sourceType: 'EMI', emiNo: 'EMI-0001', installmentNo: 1,
    'Unique Number': 'EMI-0001', vehiclePayNo: 'VPAY-0004', vehicleId: 'CAR-0008',
    firmName: 'Purab', garageName: 'Test Bank', vehicleName: 'Test Car', billAmount: '15000',
    paymentStatus: 'Payment Pending', timestamp: '12/29/2026 10:00:00',
  });
  assert.equal(normalized['Unique Number'], 'EMI-0001-0001');
  assert.equal(normalized['Vehicle Pay Number'], 'VPAY-0004');
  assert.equal(normalized['Vehicle Id'], 'CAR-0008');
  assert.equal(normalized['Firm Name'], 'Purab');
  assert.equal(normalized['To Payment'], 'Test Bank');
  assert.equal(normalized['Bill Amount'], '15000');
  assert.equal(normalized['Payment Status'], 'Payment Pending');
  assert.equal(normalized.Timestamp, '12/29/2026 10:00:00');
  assert.equal(normalized.id, 'pay_EMI-0001-0001');
});

test('Apps Script Payment retries update the same row and preserve paid status, IDs and formulas', () => {
  const ctx = loadAppsScript();
  const sheet = makePaymentSheet([{
    id: 'original-id', 'Unique Number': 'EMI-0001-0001', 'Vehicle Pay Number': 'VPAY-0004',
    'Payment Status': 'Payment Completed', 'Date Of payment': '2026-12-29',
    Planned: '=A7+1', Delay: '=L7-K7', 'Bill Image': '=HYPERLINK("receipt")',
  }]);
  const data = ctx.normalizePaymentData({ id: 'retry-id', paymentNo: 'EMI-0001-0001',
    emiNo: 'EMI-0001', vehiclePayNo: 'VPAY-9999', paymentStatus: 'Payment Pending', billAmount: '15000', billImage: 'replacement' });
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal(ctx.upsertPaymentRow(sheet, 6, paymentHeaders, data, 'id', 'retry-id').action, 'updated');
  }
  assert.equal(sheet.rows().length, 1);
  const saved = sheet.rows()[0];
  assert.equal(saved.id, 'original-id');
  assert.equal(saved['Vehicle Pay Number'], 'VPAY-0004');
  assert.equal(saved['Payment Status'], 'Payment Completed');
  assert.equal(saved['Date Of payment'], '2026-12-29');
  assert.equal(saved.Planned, '=A7+1');
  assert.equal(saved.Delay, '=L7-K7');
  assert.equal(saved['Bill Image'], '=HYPERLINK("receipt")');
});

test('Apps Script saves each EMI installment separately using normal Payment columns', () => {
  const ctx = loadAppsScript();
  const sheet = makePaymentSheet();
  for (const n of [1, 2]) {
    const data = ctx.normalizePaymentData({ 'Unique Number': `EMI-0001-000${n}`, 'Vehicle Id': 'CAR-0008', 'Bill Amount': '15000' });
    assert.equal(ctx.upsertPaymentRow(sheet, 6, paymentHeaders, data).action, 'added');
  }
  assert.deepEqual(sheet.rows().map(record => record['Unique Number']), ['EMI-0001-0001', 'EMI-0001-0002']);
  assert.deepEqual(sheet.rows().map(record => record['Bill Amount']), ['15000', '15000']);
});

test('Apps Script leaves ambiguous duplicate Payment rows unchanged', () => {
  const ctx = loadAppsScript();
  const sheet = makePaymentSheet([{ 'Unique Number': 'EMI-0001-0001' }, { 'Unique Number': 'EMI-0001-0001' }]);
  const before = JSON.stringify(sheet.rows());
  const result = ctx.upsertPaymentRow(sheet, 6, paymentHeaders, ctx.normalizePaymentData({ 'Unique Number': 'EMI-0001-0001', 'Bill Amount': '15000' }));
  assert.equal(result.status, 'error');
  assert.equal(JSON.stringify(sheet.rows()), before);
});

test('Apps Script keeps repair payments in their existing normal row', () => {
  const ctx = loadAppsScript();
  const sheet = makePaymentSheet([{ 'Unique Number': 'REP-0002', 'To Payment': 'Original Garage', Actual: '12/28/2026 10:00:00' }]);
  const data = ctx.normalizePaymentData({ repairNo: 'REP-0002', garageName: 'Original Garage', billAmount: '8654', paymentStatus: 'Payment Completed', paymentDate: '2026-12-29' });
  assert.equal(ctx.upsertPaymentRow(sheet, 6, paymentHeaders, data, 'repairNo', 'REP-0002').action, 'updated');
  assert.equal(sheet.rows().length, 1);
  assert.equal(sheet.rows()[0]['Payment Status'], 'Payment Completed');
  assert.equal(sheet.rows()[0]['Bill Amount'], '8654');
  assert.equal(sheet.rows()[0].Actual, '12/28/2026 10:00:00');
});

test('VPAY assignments retain saved numbers when older records arrive', () => {
  const saved = { id: 'pay1', vehiclePayNo: 'VPAY-0004', timestamp: '12/29/2026 10:00:00' };
  const older = { id: 'pay2', timestamp: '12/01/2026 10:00:00' };
  const numbers = assignVehiclePayNumbers([older, saved]);
  assert.equal(numbers.get(vehiclePayKey(saved)), 'VPAY-0004');
  assert.equal(numbers.get(vehiclePayKey(older)), 'VPAY-0005');
  assert.equal(mapPaymentToSheet(saved)['Vehicle Pay Number'], 'VPAY-0004');
});

test('VPAY backfill updates only blank acknowledged cells and stops after sheet acknowledgement', () => {
  const rows = [{ id: 'pay1', repairNo: 'REP-0001', 'Vehicle Pay Number': '', 'Bill Amount': 8654, 'Payment Status': 'Payment Completed' }];
  const payments = [{ id: 'pay1', repairNo: 'REP-0001', vehiclePayNo: 'VPAY-0001' }, { id: 'local-only', vehiclePayNo: 'VPAY-0002' }];
  const updates = vehiclePayNumberUpdates(rows, payments);
  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0], { action: 'update', sheetName: 'Payment', keyField: 'id', keyValue: 'pay1', data: { 'Vehicle Pay Number': 'VPAY-0001' } });
  assert.equal(rows[0]['Payment Status'], 'Payment Completed');
  assert.equal(vehiclePayNumberUpdates([{ ...rows[0], vehiclePayNo: 'VPAY-0001' }], payments).length, 1, 'an internal value must also reach the normal Vehicle Pay Number column');
  assert.deepEqual(vehiclePayNumberUpdates([{ ...rows[0], 'Vehicle Pay Number': 'VPAY-0099' }], payments), []);
});

test('Apps Script allocates a missing VPAY on save without replacing existing saved numbers', () => {
  const ctx = loadAppsScript();
  const sheet = makePaymentSheet([{ id: 'pay1', 'Vehicle Pay Number': 'VPAY-0004' }]);
  const data = ctx.normalizePaymentData({ id: 'pay2', repairNo: 'REP-0002', billAmount: 8654 });
  ctx.upsertPaymentRow(sheet, 6, paymentHeaders, data, 'id', 'pay2');
  assert.equal(sheet.rows()[1]['Vehicle Pay Number'], 'VPAY-0005');
  ctx.upsertPaymentRow(sheet, 6, paymentHeaders, ctx.normalizePaymentData({ id: 'pay1', vehiclePayNo: 'VPAY-9999' }), 'id', 'pay1');
  assert.equal(sheet.rows()[0]['Vehicle Pay Number'], 'VPAY-0004');
});

test('sheet dates (M/D/YYYY HH:mm:ss) are month-first even when the day is 12 or less', () => {
  const d = parseAnyDate('12/5/2026 00:00:00');
  assert.equal(d.getMonth(), 11);
  assert.equal(d.getDate(), 5);
  const ts = parseAnyDate('1/2/2030 13:04:58');
  assert.equal(ts.getMonth(), 0);
  assert.equal(ts.getDate(), 2);
});

test('typed Indian dates without seconds stay day-first', () => {
  const d = parseAnyDate('05/12/2026');
  assert.equal(d.getMonth(), 11);
  assert.equal(d.getDate(), 5);
});

test('insurance ending in 5 days is not shown as expired after a sheet reload', () => {
  const end = new Date();
  end.setDate(end.getDate() + 5);
  const sheetValue = `${end.getMonth() + 1}/${end.getDate()}/${end.getFullYear()} 00:00:00`;
  assert.equal(daysUntil(sheetValue), 5);
});

test('a new EMI number skips numbers already used by unlinked sheet rows', () => {
  // live sheet: EMI-0001 / EMI-0002 had an empty Vehicle ID, so no car carried them
  const cars = [{ vehicleId: 'CAR-0008' }, { vehicleId: 'CAR-0009' }];
  const known = ['EMI-0001', 'EMI-0002'].map(emiNo => ({ emiNo }));
  assert.equal(generateEmiNo([...cars, ...known]), 'EMI-0003');
});

test('FMS / Claims delete keeps formulas and Planned / Delay columns', () => {
  const ctx = loadAppsScript();
  const headers = ['Timestamp', 'Car Repair No.', 'Planned 1', 'Actual 1', 'Delay 1', 'Notes'];
  const cleared = [];
  const sheet = {
    getLastColumn: () => headers.length,
    getRange: (r, c) => ({
      getFormulas: () => [['', '', '=A8+1', '', '=D8-C8', '=IF(A8="","",1)']],
      clearContent: () => cleared.push(headers[c - 1]),
    }),
  };
  ctx.clearRowKeepingFormulas(sheet, 8, headers);
  assert.deepEqual(cleared, ['Timestamp', 'Car Repair No.', 'Actual 1']);
});

// Payment rows exactly as the live sheet returned them after a repair payment was saved
const sheetRepairRow = {
  _row: 12, 'Timestamp': '11/30/2026 14:47:40', 'Vehicle Pay Number': '', 'Unique Number': '', 'Vehicle Id': 'CAR-0010',
  'Firm Name': '', 'To Payment': '', 'Vehicle Name': 'ZZTEST Car 1', 'Date Of payment': '', 'Bill Amount': 8654, 'Bill Image': '',
  'Payment Status': 'Payment Completed', id: 'pay_1796030248503', repairNo: 'REP-0002', garageName: 'ZZTEST Garage 1',
};

test('Payment sheet rows are mapped to app fields (status, amount)', () => {
  const p = mapSheetRowToPayment(sheetRepairRow);
  assert.equal(p.paymentStatus, 'Payment Completed');
  assert.equal(p.billAmount, '8654');
  assert.equal(p.vehicleId, 'CAR-0010');
  assert.equal(p.repairNo, 'REP-0002');
});

test('a repair payment is not duplicated when FMS and the Payment sheet use different ids', () => {
  const fromFms = [{ id: 'pay_REP-0002', repairNo: 'REP-0002', billAmount: '8654', paymentStatus: 'Payment Pending' }];
  const merged = mergeSheetPayments(fromFms, [sheetRepairRow]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].paymentStatus, 'Payment Completed');
});

test('EMI payment keeps its id and status through the sheet', () => {
  const emi = { id: 'pay_EMI-0001-0001', paymentNo: 'EMI-0001-0001', sourceType: 'EMI', emiNo: 'EMI-0001', vehicleId: 'CAR-0011', billAmount: '10000', paymentStatus: 'Payment Pending' };
  const cars = [{ vehicleId: 'CAR-0011', firmName: 'RKL', carName: 'Car 2', hypothecationBank: 'SBI', emiNo: 'EMI-0001' }];
  const row = mapPaymentToSheet(emi, cars, 'VPAY-0004');
  assert.equal(row['Unique Number'], 'EMI-0001-0001');
  assert.equal(row['Vehicle Pay Number'], 'VPAY-0004');
  assert.equal(row['Vehicle Id'], 'CAR-0011');
  assert.equal(row['Vehicle Name'], 'Car 2');
  assert.equal(row['Bill Amount'], '10000');
  assert.equal(row['Firm Name'], 'RKL');
  assert.equal(row['To Payment'], 'SBI');
  assert.equal(row['Payment Status'], 'Payment Pending');
  const back = mergeSheetPayments([], [{ ...row, _row: 11 }]);
  assert.equal(back.length, 1);
  assert.equal(back[0].id, emi.id);
  assert.equal(back[0].paymentStatus, 'Payment Pending');
  assert.equal(back[0].firmName, 'RKL');
  assert.equal(back[0].emiNo, 'EMI-0001');
  assert.equal(back[0].installmentNo, 1);
});

test('screen, Payment sheet and Google Form use the same installment reference', () => {
  const payment = {
    id: 'pay_EMI-0001-0002', paymentNo: 'EMI-0001-0002', sourceType: 'EMI', emiNo: 'EMI-0001',
    uniqueNo: 'EMI-0001', vehicleId: 'CAR-0011', billAmount: '15000', garageName: 'SBI',
  };
  const details = resolvePaymentDetails(payment);
  const row = mapPaymentToSheet(payment);
  const form = new URL(buildGooglePaymentFormUrl(payment, { uniqueNo: details.uniqueNo, firmName: 'Purab' }));
  assert.equal(details.uniqueNo, 'EMI-0001-0002');
  assert.equal(row['Unique Number'], details.uniqueNo);
  assert.equal(form.searchParams.get('entry.1200639812'), details.uniqueNo);
  assert.equal(payment.id, 'pay_EMI-0001-0002');
  assert.equal(payment.emiNo, 'EMI-0001');
});

test('normal Payment columns restore an EMI installment and merge without duplicating the saved payment', () => {
  const saved = {
    id: 'existing-payment-id', sourceType: 'EMI', paymentNo: 'EMI-0001-0001', emiNo: 'EMI-0001',
    vehicleId: 'CAR-0011', installmentNo: 1, billAmount: '15000', basePaidEmis: 0, basePaidAmount: 0,
    paymentStatus: 'Payment Pending',
  };
  const row = {
    'Vehicle Pay Number': 'VPAY-0004', 'Unique Number': 'EMI-0001-0001',
    'Vehicle Id': 'CAR-0011', 'Firm Name': 'Purab', 'To Payment': 'SBI',
    'Vehicle Name': 'Test Car', 'Bill Amount': 15000, 'Payment Status': 'Payment Completed',
    'Date Of payment': '2026-12-29',
  };
  const merged = mergeSheetPayments([saved], [row]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, saved.id);
  assert.equal(merged[0].emiNo, 'EMI-0001');
  assert.equal(merged[0].installmentNo, 1);
  assert.equal(merged[0].basePaidAmount, 0);
  assert.equal(merged[0].paymentStatus, 'Payment Completed');
  assert.equal(merged[0].paymentDate, '2026-12-29');
  assert.equal(merged[0].hypothecationBank, 'SBI');
  assert.equal(merged[0].vehiclePayNo, 'VPAY-0004');
  assert.equal(mapSheetRowToPayment(row).id, 'pay_EMI-0001-0001');
});

test('old loan-only Unique Number rows retain their installment identity and payment status', () => {
  const row = {
    id: 'pay_EMI-0001-0002', emiNo: 'EMI-0001', sourceType: 'EMI',
    'Unique Number': 'EMI-0001', 'Payment Status': 'Payment Completed', 'Bill Amount': 15000,
  };
  const restored = mapSheetRowToPayment(row);
  assert.equal(restored.paymentNo, 'EMI-0001-0002');
  assert.equal(restored.installmentNo, 2);
  assert.equal(mapPaymentToSheet(restored)['Unique Number'], 'EMI-0001-0002');
  assert.equal(restored.id, row.id);
  assert.equal(restored.paymentStatus, 'Payment Completed');
});

test('two normal EMI payment rows stay separate and repair columns stay unchanged', () => {
  const rows = [1, 2].map(n => ({ 'Unique Number': `EMI-0001-000${n}`, 'Payment Status': 'Payment Pending', 'Vehicle Id': 'CAR-0011' }));
  const merged = mergeSheetPayments([], rows);
  assert.equal(merged.length, 2);
  assert.deepEqual(merged.map(p => p.installmentNo), [1, 2]);
  const repair = mapPaymentToSheet({ ...mapSheetRowToPayment(sheetRepairRow), timestamp: '12/29/2026 10:00:00' });
  assert.equal(repair['Unique Number'], 'REP-0002');
  assert.equal(repair['To Payment'], 'ZZTEST Garage 1');
  assert.equal(repair.Timestamp, '12/29/2026 10:00:00');
});

// Live sheet rows: EMI rows without a Vehicle ID, written a few seconds after their car
import { mergeEmiRows } from '../src/utils/emiSync.js';
const purchaseCars = [
  { vehicleId: 'CAR-0008', carName: 'cara cahj', hasEmi: true, emiStatus: 'Yes', createdAt: '11/28/2026 12:06:52' },
  { vehicleId: 'CAR-0009', carName: 'cccaaarrr', hasEmi: true, emiStatus: 'Yes', createdAt: '11/28/2026 15:25:39' },
  { vehicleId: 'CAR-0002', carName: 'ASHOK LEYLAND LTD', hasEmi: false, emiStatus: 'No', createdAt: '9/30/2026 16:30:00' },
];
const unlinkedEmiRows = [
  { 'Timestamps': '11/28/2026 12:06:56', 'EMI No': 'EMI-0001', 'Vehicle ID': '', 'HYPOTHICATION BANK': 'My bakc', 'Monthly EMI Amount (₹)': 10000 },
  { 'Timestamps': '11/28/2026 15:25:44', 'EMI No': 'EMI-0002', 'Vehicle ID': '', 'HYPOTHICATION BANK': 'Apna hai', 'Monthly EMI Amount (₹)': 15000 },
];

test('unlinked EMI rows are matched to the car saved in the same form submit', () => {
  const merged = mergeEmiRows(purchaseCars, unlinkedEmiRows, []);
  assert.equal(merged[0].emiNo, 'EMI-0001');
  assert.equal(merged[0].hypothecationBank, 'My bakc');
  assert.equal(merged[1].emiNo, 'EMI-0002');
  assert.equal(merged[1].hypothecationBank, 'Apna hai');
  assert.equal(merged[2].emiNo, undefined);
});

test('a car with "EMI on Vehicle = Yes" but no EMI sheet row gets no EMI No (not listed on Vehicle on EMI)', () => {
  // hasEmiRecord() in dataStore = checkHasEmi(car) && car.emiNo; the EMI No only comes from the EMI sheet row
  const merged = mergeEmiRows(purchaseCars, [], []);
  assert.equal(merged.filter(c => c.emiNo).length, 0);
  const withRows = mergeEmiRows(purchaseCars, unlinkedEmiRows, []);
  assert.deepEqual(withRows.filter(c => c.emiNo).map(c => c.vehicleId), ['CAR-0008', 'CAR-0009']);
});

test('EMI "Planned" date (sheet column N) is read for the Active EMI pending list', () => {
  const rows = [{ ...unlinkedEmiRows[0], 'Vehicle ID': 'CAR-0008', 'Planned': '12/6/2030 00:00:00' }];
  const [car] = mergeEmiRows([purchaseCars[0]], rows, []);
  assert.equal(car.emiPlannedDate, '2030-12-06');
});

// ── "EMI On Vehicle": one row per installment (Apps Script run against an in-memory sheet) ──
const EMI_HEADERS = ['Timestamps', 'EMI No', 'Vehicle ID', 'HYPOTHICATION BANK', 'Total Loan Amount (₹)', 'Monthly EMI Amount (₹)',
  'EMI Start Date', 'Last EMI Date', 'Next EMI Date', 'DATE OF RELEASE OF HYPOTHICATION', 'Total Tenure (Months / Total EMIs)',
  'EMIs Paid So Far (Count)', 'Amount Paid So Far (₹) (अब तक पे किया)', 'Remaining Balance to Pay (₹) (बाकी है)', 'Emi Paid',
  'Planned', 'Actual', 'Delay'];

// Minimal SpreadsheetApp sheet: row 6 = headers, data from row 7. Planned / Delay hold a formula marker.
const makeEmiSheet = (dataRows = []) => {
  const width = EMI_HEADERS.length;
  const grid = Array.from({ length: 5 }, () => Array(width).fill(''));
  grid.push([...EMI_HEADERS]);
  dataRows.forEach(r => grid.push(EMI_HEADERS.map(h => r[h] ?? '')));
  let maxRows = 1000;
  const cell = (r, c) => { while (grid.length < r) grid.push(Array(width).fill('')); return grid[r - 1]; };
  const sheet = {
    writes: [],
    getName: () => 'EMI On Vehicle',
    getLastRow: () => { for (let i = grid.length - 1; i >= 0; i--) if (grid[i].some(v => v !== '')) return i + 1; return 0; },
    getLastColumn: () => width,
    getMaxRows: () => maxRows,
    getMaxColumns: () => width,
    insertRowsAfter: (_, n) => { maxRows += n; },
    deleteRow: r => { grid.splice(r - 1, 1); },
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (cell(r + i, c + j)[c + j - 1] ?? ''))),
      setValues: values => values.forEach((row, i) => row.forEach((v, j) => {
        sheet.writes.push(EMI_HEADERS[c + j - 1]);
        cell(r + i, c + j)[c + j - 1] = v;
      })),
      setValue: v => { sheet.writes.push(EMI_HEADERS[c - 1]); cell(r, c)[c - 1] = v; },
    }),
    rows: () => grid.slice(6).filter(r => r.some(v => v !== '')).map(r => Object.fromEntries(EMI_HEADERS.map((h, i) => [h, r[i]]))),
  };
  return sheet;
};

const newLoan = {
  'Timestamps': '11/30/2026 17:25:35', 'EMI No': 'EMI-0001', 'Vehicle ID': 'CAR-0008', 'HYPOTHICATION BANK': 'md ka bank',
  'Total Loan Amount (₹)': '1500000', 'Monthly EMI Amount (₹)': '15000', 'EMI Start Date': '2026-12-11', 'Last EMI Date': '2030-12-11',
  'Total Tenure (Months / Total EMIs)': '48', 'EMIs Paid So Far (Count)': '', 'Amount Paid So Far (₹) (अब तक पे किया)': '0',
  'Remaining Balance to Pay (₹) (बाकी है)': '1500000',
};

test('a new loan is saved as one row per installment with unique EMI numbers', () => {
  const ctx = loadAppsScript();
  const sheet = makeEmiSheet();
  const res = ctx.upsertEmiLoan(sheet, 6, EMI_HEADERS, { ...newLoan });
  assert.equal(res.action, 'added');
  const rows = sheet.rows();
  assert.equal(rows.length, 48);
  assert.equal(new Set(rows.map(r => r['EMI No'])).size, 48, 'EMI No unique per row');
  assert.equal(rows[0]['EMI No'], 'EMI-0001-0001');
  assert.equal(rows[47]['EMI No'], 'EMI-0001-0048');
  assert.equal(rows[0]['Next EMI Date'], '2026-12-11');
  assert.equal(rows[1]['Next EMI Date'], '2027-01-11');
  assert.equal(rows[47]['Next EMI Date'], '2030-11-11');
  assert.ok(rows.every(r => r['Vehicle ID'] === 'CAR-0008' && r['Emi Paid'] === '' && r['Actual'] === ''));
  assert.ok(!sheet.writes.includes('Planned') && !sheet.writes.includes('Delay'), 'formula columns untouched');
});

test('submission writes Actual only; retries and payment preserve the submission time', () => {
  const ctx = loadAppsScript();
  const sheet = makeEmiSheet();
  ctx.upsertEmiLoan(sheet, 6, EMI_HEADERS, { ...newLoan });
  const data = { ...newLoan, 'EMI No': 'EMI-0001-0001', Actual: '12/22/2026 18:00:00' };
  sheet.writes.length = 0;
  assert.equal(ctx.markEmiInstallmentSubmitted(sheet, 6, EMI_HEADERS, data).status, 'success');
  assert.deepEqual(sheet.writes, ['Actual']);
  assert.equal(sheet.rows()[0]['Emi Paid'], '');
  ctx.markEmiInstallmentSubmitted(sheet, 6, EMI_HEADERS, { ...data, Actual: '12/23/2026 18:00:00' });
  ctx.markEmiInstallmentPaid(sheet, 6, EMI_HEADERS, { ...data, 'Emi Paid': '2026-12-24', Actual: '12/24/2026 18:00:00' });
  assert.equal(sheet.rows()[0].Actual, '12/22/2026 18:00:00');
  assert.equal(sheet.rows()[0]['Emi Paid'], '2026-12-24');
  assert.ok(sheet.rows().slice(1).every(row => row.Actual === '' && row['Emi Paid'] === ''));
  assert.ok(!sheet.writes.includes('Planned') && !sheet.writes.includes('Delay'));
});

test('first submission expands an unpaid legacy loan without deleting formulas or another loan', () => {
  const ctx = loadAppsScript();
  const sheet = makeEmiSheet([
    { ...newLoan, Planned: '=ARRAYFORMULA(...)', Delay: '=ARRAYFORMULA(...)' },
    { ...newLoan, 'EMI No': 'EMI-0002-0001', 'Vehicle ID': 'CAR-0009', Actual: '12/20/2026 09:00:00' },
  ]);
  const result = ctx.markEmiInstallmentSubmitted(sheet, 6, EMI_HEADERS, { ...newLoan, 'EMI No': 'EMI-0001-0001', Actual: '12/22/2026 18:00:00' });
  assert.equal(result.status, 'success');
  const rows = sheet.rows();
  assert.equal(rows.length, 49);
  assert.equal(rows[0].Actual, '12/22/2026 18:00:00');
  assert.equal(rows[0].Planned, '=ARRAYFORMULA(...)');
  assert.equal(rows[0].Delay, '=ARRAYFORMULA(...)');
  assert.equal(rows[1]['EMI No'], 'EMI-0002-0001');
  assert.equal(rows[1].Actual, '12/20/2026 09:00:00');
  assert.equal(rows[48]['EMI No'], 'EMI-0001-0048');
  assert.ok(rows.every(row => row['Emi Paid'] === ''));
  assert.ok(!sheet.writes.includes('Planned') && !sheet.writes.includes('Delay'));
});

test('submission cannot mark a different vehicle or a missing installment', () => {
  const ctx = loadAppsScript();
  const sheet = makeEmiSheet();
  ctx.upsertEmiLoan(sheet, 6, EMI_HEADERS, { ...newLoan });
  sheet.writes.length = 0;
  assert.equal(ctx.markEmiInstallmentSubmitted(sheet, 6, EMI_HEADERS, { ...newLoan, 'EMI No': 'EMI-0001-0001', 'Vehicle ID': 'CAR-0099', Actual: '12/22/2026 18:00:00' }).status, 'error');
  assert.equal(ctx.markEmiInstallmentSubmitted(sheet, 6, EMI_HEADERS, { ...newLoan, 'EMI No': 'EMI-0001-0099', Actual: '12/22/2026 18:00:00' }).status, 'error');
  assert.deepEqual(sheet.writes, []);
  const legacy = makeEmiSheet([{ ...newLoan, Planned: '=ARRAYFORMULA(...)' }]);
  assert.equal(ctx.markEmiInstallmentSubmitted(legacy, 6, EMI_HEADERS, { ...newLoan, 'EMI No': 'EMI-0001-0001', 'Vehicle ID': 'CAR-0099', Actual: '12/22/2026 18:00:00' }).status, 'error');
  assert.deepEqual(legacy.writes, [], 'a stale vehicle link must not rebuild another vehicle loan');
});

test('installment dates clamp to month end like the app (31 Jan -> 28 Feb)', () => {
  const ctx = loadAppsScript();
  const sheet = makeEmiSheet();
  ctx.upsertEmiLoan(sheet, 6, EMI_HEADERS, { ...newLoan, 'EMI Start Date': '2027-01-31', 'Total Tenure (Months / Total EMIs)': '3' });
  assert.deepEqual(sheet.rows().map(r => r['Next EMI Date']), ['2027-01-31', '2027-02-28', '2027-03-31']);
});

test('loan numbers stay unique: next loan is EMI-0002 and a taken number is never reused', () => {
  const ctx = loadAppsScript();
  const sheet = makeEmiSheet();
  ctx.upsertEmiLoan(sheet, 6, EMI_HEADERS, { ...newLoan, 'Total Tenure (Months / Total EMIs)': '2' });
  // another vehicle arrives with the same (stale) number
  const res = ctx.upsertEmiLoan(sheet, 6, EMI_HEADERS, { ...newLoan, 'Vehicle ID': 'CAR-0011', 'Total Tenure (Months / Total EMIs)': '2' });
  assert.equal(res.emiNo, 'EMI-0002');
  assert.deepEqual(sheet.rows().map(r => `${r['EMI No']}/${r['Vehicle ID']}`),
    ['EMI-0001-0001/CAR-0008', 'EMI-0001-0002/CAR-0008', 'EMI-0002-0001/CAR-0011', 'EMI-0002-0002/CAR-0011']);
});

test('"Emi Paid" is filled only on the paid installment row', () => {
  const ctx = loadAppsScript();
  const sheet = makeEmiSheet();
  ctx.upsertEmiLoan(sheet, 6, EMI_HEADERS, { ...newLoan, 'Total Tenure (Months / Total EMIs)': '3' });
  const res = ctx.markEmiInstallmentPaid(sheet, 6, EMI_HEADERS, {
    'EMI No': 'EMI-0001-0001', 'Emi Paid': '2026-12-12', 'Actual': '12/12/2026 10:00:00',
    'EMIs Paid So Far (Count)': '1', 'Amount Paid So Far (₹) (अब तक पे किया)': '15000', 'Remaining Balance to Pay (₹) (बाकी है)': '1485000',
  });
  assert.equal(res.status, 'success');
  const rows = sheet.rows();
  assert.deepEqual(rows.map(r => r['Emi Paid']), ['2026-12-12', '', '']);
  assert.equal(rows[0]['Actual'], '12/12/2026 10:00:00');
  assert.ok(rows.every(r => r['EMIs Paid So Far (Count)'] === '1' && r['Remaining Balance to Pay (₹) (बाकी है)'] === '1485000'));
});

test('an old single-row loan is rebuilt into installment rows; loan edits reach every row', () => {
  const ctx = loadAppsScript();
  const sheet = makeEmiSheet([{ ...newLoan, 'Total Tenure (Months / Total EMIs)': 4 }]);
  const res = ctx.upsertEmiLoan(sheet, 6, EMI_HEADERS, { 'EMI No': 'EMI-0001' });
  assert.equal(res.action, 'rebuilt');
  assert.deepEqual(sheet.rows().map(r => r['EMI No']), ['EMI-0001-0001', 'EMI-0001-0002', 'EMI-0001-0003', 'EMI-0001-0004']);
  assert.ok(sheet.rows().every(r => r['HYPOTHICATION BANK'] === 'md ka bank'));
  const upd = ctx.upsertEmiLoan(sheet, 6, EMI_HEADERS, { 'EMI No': 'EMI-0001', 'HYPOTHICATION BANK': 'SBI', 'Total Tenure (Months / Total EMIs)': '4', 'EMI Start Date': '2026-12-11' });
  assert.equal(upd.action, 'updated');
  assert.ok(sheet.rows().every(r => r['HYPOTHICATION BANK'] === 'SBI'));
});

test('deleting a loan removes all of its installment rows only', () => {
  const ctx = loadAppsScript();
  const sheet = makeEmiSheet();
  ctx.upsertEmiLoan(sheet, 6, EMI_HEADERS, { ...newLoan, 'Total Tenure (Months / Total EMIs)': '3' });
  ctx.upsertEmiLoan(sheet, 6, EMI_HEADERS, { ...newLoan, 'EMI No': '', 'Vehicle ID': 'CAR-0011', 'Total Tenure (Months / Total EMIs)': '2' });
  ctx.deleteEmiLoanRows(sheet, 6, EMI_HEADERS, 'EMI No', 'EMI-0001');
  assert.deepEqual(sheet.rows().map(r => r['EMI No']), ['EMI-0002-0001', 'EMI-0002-0002']);
});

test('app reads installment rows back as one loan (paid count, next date, planned)', () => {
  const rows = [1, 2, 3].map(i => ({
    'Timestamps': '11/30/2026 17:25:35', 'EMI No': `EMI-0001-000${i}`, 'Vehicle ID': 'CAR-0008', 'HYPOTHICATION BANK': 'md ka bank',
    'Monthly EMI Amount (₹)': 15000, 'Total Tenure (Months / Total EMIs)': 3, 'EMIs Paid So Far (Count)': '',
    'Next EMI Date': `2026-1${i}-11`, 'Emi Paid': i === 1 ? '12/12/2026 00:00:00' : '', 'Planned': i === 2 ? '1/7/2027 00:00:00' : '',
  }));
  const [car] = mergeEmiRows([{ vehicleId: 'CAR-0008', hasEmi: true, emiStatus: 'Yes' }], rows, []);
  assert.equal(car.emiNo, 'EMI-0001');
  assert.equal(Number(car.paidEmis), 1);
  assert.equal(car.emiPlannedDate, '2027-01-07');
  assert.deepEqual(car.emiPaidInstallments, ['EMI-0001-0001']);
});
