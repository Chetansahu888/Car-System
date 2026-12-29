// Regression tests for bugs found when testing against the live Google Sheet (Nov 2026).
// Rows below are copied from what the sheet actually returned.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parseAnyDate, daysUntil } from '../src/utils/dateUtils.js';
import { generateEmiNo } from '../src/utils/idGenerator.js';
import { mapSheetRowToPayment, mapPaymentToSheet, mergeSheetPayments } from '../src/utils/paymentSheet.js';

const loadAppsScript = () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync('google-apps-script/Code.gs', 'utf8'), context);
  return context;
};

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
  const row = mapPaymentToSheet(emi, cars);
  assert.equal(row['Unique Number'], 'EMI-0001');
  assert.equal(row['Firm Name'], 'RKL');
  assert.equal(row['To Payment'], 'SBI');
  assert.equal(row['Payment Status'], 'Payment Pending');
  const back = mergeSheetPayments([], [{ ...row, _row: 11 }]);
  assert.equal(back.length, 1);
  assert.equal(back[0].id, emi.id);
  assert.equal(back[0].paymentStatus, 'Payment Pending');
  assert.equal(back[0].firmName, 'RKL');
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
