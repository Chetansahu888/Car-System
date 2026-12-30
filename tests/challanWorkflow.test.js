import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { mapChallanToSheet, mapSheetRowToChallan, mergeChallanSheetRecords } from '../src/utils/challanSheet.js';
import { createChallanPayment, isChallanSubmitted, reconcileChallanPayments } from '../src/utils/challanWorkflow.js';
import { mapPaymentToSheet, mapSheetRowToPayment, mergeSheetPayments } from '../src/utils/paymentSheet.js';
import { getPaymentHistory } from '../src/utils/emiWorkflow.js';
import { resolvePaymentDetails } from '../src/utils/paymentDetails.js';
import { generateChallanNo } from '../src/utils/idGenerator.js';
import { needsChallanNumberRepair, applyChallanNumberAliases, applyRemoteChallanAliases } from '../src/utils/challanNumbering.js';

const draft = {
  id: 'ch_test1', vehicleId: 'CAR-0004', carName: 'Test Car', firmName: 'Pmmpl', registrationNo: 'CG04PJ9828',
  fuelType: 'Petrol', owner: 'Test Owner', challanNo: 'CH-123456', dateOfChallan: '2026-12-29',
  reasonOfChallan: 'Wrong Parking', driverName: 'Test Driver', driverMobile: '9999999999',
  challanAmount: '1500', location: 'Test Authority', paymentStatus: 'Pending',
  documentUrl: 'https://example.test/challan.pdf', paymentReceipt: '', remarks: 'Driver responsible',
  timestamp: '12/29/2026 10:00:00', actualDate: '12/29/2026 10:00:00',
};

test('new challan numbers follow CH-0001 series while preserving older clock-generated references', () => {
  assert.equal(generateChallanNo(), 'CH-0001');
  const legacy = [{ challanNo: 'CH-665927' }, { challanNo: 'CH-123290' }];
  const before = JSON.stringify(legacy);
  assert.equal(generateChallanNo(legacy), 'CH-0001');
  assert.equal(JSON.stringify(legacy), before);
  assert.equal(generateChallanNo([...legacy, { challanNo: 'CH-0001' }]), 'CH-0002');
  assert.equal(generateChallanNo([{ challanNo: 'CH-0001' }, { challanNo: 'CH-0003' }]), 'CH-0004');
  assert.equal(generateChallanNo([{ challanNo: 'CH-9999' }, { challanNo: 'CH-10000' }]), 'CH-10001');
});

test('challan form save stays Pending even with a legacy Actual; submission and payment are separate stages', () => {
  assert.equal(isChallanSubmitted({ ...draft, challanStatus: 'Pending' }), false);
  assert.equal(isChallanSubmitted({ ...draft, challanStatus: 'Issued' }), false);
  const payment = createChallanPayment(draft, '12/29/2026 11:00:00');
  assert.equal(payment.readyAt, '12/29/2026 11:00:00', 'a premature legacy Actual must not become the submission time');
  assert.equal(payment.paymentStatus, 'Payment Pending');
  assert.equal(payment.challanNo, draft.challanNo);
  assert.equal(getPaymentHistory([payment]).length, 0);
  assert.equal(isChallanSubmitted({ ...draft, challanStatus: 'Completed' }), true);
  assert.equal(isChallanSubmitted({ ...draft, paymentStatus: 'Paid' }), true);
});

test('submitted challan restores one payable entry after refresh and confirmation retains Complete status', () => {
  const submitted = { ...draft, challanStatus: 'Completed' };
  const first = reconcileChallanPayments([submitted], []);
  assert.equal(first.payments.length, 1);
  const again = reconcileChallanPayments(first.challans, first.payments);
  assert.equal(again.payments.length, 1);
  assert.equal(again.challans[0].paymentStatus, 'Pending');
  const sheetRow = mapPaymentToSheet(first.payments[0]);
  assert.equal(sheetRow['Unique Number'], draft.challanNo);
  assert.equal(sheetRow['To Payment'], draft.location);
  const paid = mergeSheetPayments(first.payments, [{ ...sheetRow, 'Payment Status': 'Completed', Actual: '12/30/2026', transactionId: 'TXN1' }]);
  const result = reconcileChallanPayments(again.challans, paid);
  assert.equal(result.challans[0].paymentStatus, 'Paid');
  assert.equal(result.challans[0].paymentDate, '12/30/2026');
  assert.equal(result.challans[0].transactionId, 'TXN1');
  assert.equal(result.challans.filter(ch => !isChallanSubmitted(ch)).length, 0);
  assert.equal(result.challans.filter(isChallanSubmitted).length, 1);
  assert.equal(getPaymentHistory(result.payments).length, 1);
  const details = resolvePaymentDetails(result.payments[0], { challans: result.challans });
  assert.equal(details.type, 'Challan');
  assert.equal(details.uniqueNo, draft.challanNo);
});

test('normal Payment columns can restore a challan payment without changing it into a repair', () => {
  const payment = mapSheetRowToPayment({ 'Unique Number': draft.challanNo, 'Vehicle Id': draft.vehicleId, 'Payment Status': 'Completed', 'Bill Amount': '1500' });
  assert.equal(payment.sourceType, 'Challan');
  assert.equal(payment.challanNo, draft.challanNo);
  assert.equal(payment.repairNo, '');
  assert.equal(payment.paymentStatus, 'Payment Completed');
  const unrelated = { ...payment, vehicleId: 'OTHER-VEHICLE' };
  assert.equal(reconcileChallanPayments([{ ...draft, challanStatus: 'Pending' }], [unrelated]).challans[0].paymentStatus, 'Pending');
});

test('Challan sheet Done means sent to Payment, with Actual recorded, while payment confirmation stays Pending', () => {
  const sheetRow = { ...mapChallanToSheet(draft), 'Challan Status': 'Issued', 'Payment Status': 'Done', Actual: '12/29/2026 11:00:00' };
  const submitted = mapSheetRowToChallan(sheetRow);
  assert.equal(submitted.challanStatus, 'Completed');
  assert.equal(submitted.actualDate, '12/29/2026 11:00:00');
  assert.equal(submitted.paymentStatus, 'Pending');
  const restored = reconcileChallanPayments([submitted], []);
  assert.equal(restored.payments[0].paymentStatus, 'Payment Pending');
  assert.equal(restored.payments[0].readyAt, '12/29/2026 11:00:00');
  assert.equal(getPaymentHistory(restored.payments).length, 0);
  assert.equal(mapChallanToSheet(submitted)['Payment Status'], 'Done');
});

test('stale sheet refresh retains a newly saved Pending row until acknowledgement without resurrecting deleted rows', () => {
  const completed = mapSheetRowToChallan({ ...mapChallanToSheet({ ...draft, challanStatus: 'Completed' }), 'Challan No': 'CH-665927' });
  const local = { ...draft, id: 'new-local-id', challanNo: 'CH-123290', vehicleId: 'CAR-0003', challanStatus: 'Pending', actualDate: '', _pendingSheetWrite: true };
  const oldSnapshot = mergeChallanSheetRecords([completed, local], [completed]);
  assert.equal(oldSnapshot.length, 2);
  assert.equal(oldSnapshot.filter(ch => !isChallanSubmitted(ch)).length, 1);
  const acknowledgement = mapSheetRowToChallan(mapChallanToSheet(local));
  const refreshed = mergeChallanSheetRecords(oldSnapshot, [completed, acknowledgement]);
  assert.equal(refreshed.length, 2);
  assert.equal(refreshed.find(ch => ch.challanNo === local.challanNo).id, 'new-local-id');
  assert.equal(refreshed.find(ch => ch.challanNo === local.challanNo)._pendingSheetWrite, undefined);
  assert.equal(mergeChallanSheetRecords(refreshed, [completed]).length, 1, 'a later confirmed sheet deletion must not restore old acknowledged data');
});

test('an old Pending snapshot cannot undo a local Submit to Payment before the sheet acknowledges it', () => {
  const submitted = { ...draft, challanStatus: 'Completed', actualDate: '12/29/2026 11:00:00', _pendingSheetWrite: true };
  const old = mapSheetRowToChallan(mapChallanToSheet({ ...draft, challanStatus: 'Pending', actualDate: '' }));
  const merged = mergeChallanSheetRecords([submitted], [old]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].challanStatus, 'Completed');
  assert.equal(merged[0].actualDate, submitted.actualDate);
  const ack = mapSheetRowToChallan(mapChallanToSheet(submitted));
  assert.equal(mergeChallanSheetRecords(merged, [ack])[0]._pendingSheetWrite, undefined);
});

const loadScript = () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync('google-apps-script/Code.gs', 'utf8'), context);
  context.formatCustomTimestamp = () => '12/29/2026 11:00:00';
  context.createJsonResponse = value => value;
  return context;
};

const makeSheet = providedHeaders => {
  const headers = providedHeaders ? [...providedHeaders] : ['Timestamps', 'Challan ID', 'Vehicle ID', 'Car Name', 'Firm Name', 'Reg. No.', 'Fuel', 'Owner',
    'Challan Status', 'Planned', 'Actual', 'Delay', 'Challan Copy', 'Amount', 'Payment Status', 'Payment Copy'];
  const grid = Array.from({ length: 5 }, () => headers.map(() => ''));
  grid.push(headers);
  grid.push(headers.map(header => header === 'Planned' ? '=A7+1' : header === 'Delay' ? '=K7-J7' : ''));
  const row = r => { while (grid.length < r) grid.push(headers.map(() => '')); return grid[r - 1]; };
  const sheet = {
    formats: new Map(),
    getName: () => 'Challan', getLastColumn: () => headers.length, getLastRow: () => grid.length,
    getMaxColumns: () => 100, getMaxRows: () => 1000,
    getDataRange: () => ({ getValues: () => grid.map(values => [...values]) }),
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => row(r + i)[c + j - 1] ?? '')),
      getFormulas: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => {
        const value = row(r + i)[c + j - 1];
        return typeof value === 'string' && value.startsWith('=') ? value : '';
      })),
      setValue: value => { row(r)[c - 1] = value; },
      setNumberFormat: value => { sheet.formats.set(`${r}:${c}`, value); },
      setValues: values => values.forEach((values, i) => values.forEach((value, j) => { row(r + i)[c + j - 1] = value; })),
      clearContent: () => { row(r)[c - 1] = ''; },
    }),
    headers,
    rows: () => grid.slice(6).map(values => Object.fromEntries(headers.map((header, i) => [header, values[i] ?? '']))),
  };
  return sheet;
};

const screenshotHeaders = ['Timestamps', 'Challan No', 'Vehicle ID', 'Car Name', 'Firm Name', 'Reg. No.', 'Fuel',
  'Date of Challan', 'Owner', 'Reason of Challan', 'Who is Driver', 'Driver Mobile', 'Location / Authority',
  'Challan Status', 'Remarks', 'Planned', 'Actual', 'Delay', 'Challan Copy', 'Amount', 'Payment Status',
  'Payment Copy', 'Challan Amount', 'Payment Date', 'Transaction ID'];

const enableMigrationServices = ctx => {
  const ledger = new Map();
  const properties = { getProperty: key => ledger.get(key) || null, setProperty: (key, value) => ledger.set(key, value) };
  ctx.PropertiesService = { getDocumentProperties: () => properties, getScriptProperties: () => properties };
  const lock = { waitLock: () => {}, releaseLock: () => {} };
  ctx.LockService = { getDocumentLock: () => lock, getScriptLock: () => lock };
  return ledger;
};

test('old completed and Pending challan references are renumbered with their linked Payment references in place', () => {
  const ctx = loadScript();
  enableMigrationServices(ctx);
  const sheet = makeSheet(screenshotHeaders);
  const first = { ...draft, challanNo: 'CH-665927', challanStatus: 'Completed', paymentStatus: 'Paid', paymentDate: '2026-12-29', paymentReceipt: 'https://example.test/paid.pdf' };
  const second = { ...draft, challanNo: 'CH-123290', vehicleId: 'CAR-0003', timestamp: '12/29/2026 11:00:00', challanStatus: 'Pending', actualDate: '' };
  ctx.upsertChallanRow(sheet, 6, sheet.headers, mapChallanToSheet(first));
  ctx.upsertChallanRow(sheet, 6, sheet.headers, mapChallanToSheet(second));
  const paymentSheet = makeSheet(['Timestamp', 'Unique Number', 'Vehicle Id', 'Bill Amount', 'Payment Status', 'id', 'paymentNo', 'challanNo', 'sourceType', 'Payment Copy']);
  paymentSheet.getName = () => 'Payment';
  ctx.upsertPaymentRow(paymentSheet, 6, paymentSheet.headers, {
    Timestamp: first.timestamp, 'Unique Number': first.challanNo, 'Vehicle Id': first.vehicleId, 'Bill Amount': '1500',
    'Payment Status': 'Payment Completed', id: 'pay_challan_CH-665927', paymentNo: first.challanNo, challanNo: first.challanNo,
    sourceType: 'Challan', 'Payment Copy': first.paymentReceipt,
  });
  const beforeChallans = sheet.rows();
  const beforePayment = paymentSheet.rows().find(row => row.id);
  const ss = { getSheets: () => [sheet, paymentSheet] };
  const result = ctx.repairChallanNumberSeries(ss);
  assert.equal(result.aliases['CH-665927'], 'CH-0001');
  assert.equal(result.aliases['CH-123290'], 'CH-0002');
  assert.deepEqual(sheet.rows().map(ch => ch['Challan No']), ['CH-0001', 'CH-0002']);
  sheet.rows().forEach((row, index) => {
    for (const field of screenshotHeaders.filter(field => field !== 'Challan No')) assert.equal(row[field], beforeChallans[index][field], field);
  });
  const payment = paymentSheet.rows().find(row => row.id);
  assert.equal(payment['Unique Number'], 'CH-0001');
  assert.equal(payment.paymentNo, 'CH-0001');
  assert.equal(payment.challanNo, 'CH-0001');
  for (const field of ['id', 'Bill Amount', 'Payment Status', 'Payment Copy', 'Vehicle Id']) assert.equal(payment[field], beforePayment[field], field);
  assert.equal(paymentSheet.rows().filter(row => row.id).length, 1);
  assert.equal(ctx.repairChallanNumberSeries(ss).renamed, 0);
  assert.equal(ctx.normalizePaymentData({ 'Unique Number': 'CH-665927', challanNo: 'CH-665927' })['Unique Number'], 'CH-0001', 'late payment forms using the old number keep linking to the correct challan');
});

test('renumbering skips existing serials and stops before changes if one old number belongs to two vehicles', () => {
  const ctx = loadScript();
  enableMigrationServices(ctx);
  const sheet = makeSheet(screenshotHeaders);
  ctx.upsertChallanRow(sheet, 6, sheet.headers, mapChallanToSheet({ ...draft, challanNo: 'CH-0001' }));
  ctx.upsertChallanRow(sheet, 6, sheet.headers, mapChallanToSheet({ ...draft, challanNo: 'CH-665927' }));
  assert.equal(ctx.repairChallanNumberSeries({ getSheets: () => [sheet] }).aliases['CH-665927'], 'CH-0002');
  const ambiguous = makeSheet(screenshotHeaders);
  ambiguous.getRange(7, 1, 2, screenshotHeaders.length).setValues([
    screenshotHeaders.map(field => mapChallanToSheet({ ...draft, challanNo: 'CH-123290' })[field] || ''),
    screenshotHeaders.map(field => mapChallanToSheet({ ...draft, challanNo: 'CH-123290', vehicleId: 'OTHER-CAR' })[field] || ''),
  ]);
  const before = JSON.stringify(ambiguous.rows());
  assert.throws(() => ctx.repairChallanNumberSeries({ getSheets: () => [ambiguous] }), /multiple vehicles/);
  assert.equal(JSON.stringify(ambiguous.rows()), before);
});

test('server-acknowledged aliases update app references without changing IDs, amounts or statuses', () => {
  const aliases = { 'CH-665927': 'CH-0001', 'CH-123290': 'CH-0002' };
  const oldPayment = { id: 'pay_challan_CH-665927', paymentNo: 'CH-665927', challanNo: 'CH-665927', billAmount: '1500', paymentStatus: 'Payment Completed' };
  const updated = applyChallanNumberAliases(oldPayment, aliases);
  assert.equal(updated.id, oldPayment.id);
  assert.equal(updated.billAmount, '1500');
  assert.equal(updated.paymentStatus, 'Payment Completed');
  assert.equal(updated.paymentNo, 'CH-0001');
  const remote = { Challan: [{ 'Challan No': 'CH-665927' }, { 'Challan No': 'CH-123290' }], Payment: [oldPayment], FMS: [{ repairNo: 'REP-0001' }] };
  assert.equal(needsChallanNumberRepair(remote), true);
  const result = applyRemoteChallanAliases(remote, aliases);
  assert.equal(needsChallanNumberRepair(result), false);
  assert.deepEqual(result.Challan.map(ch => ch['Challan No']), ['CH-0001', 'CH-0002']);
  assert.equal(result.FMS, remote.FMS);
});

test('screenshot A:Y Challan layout saves all fields without adding an ID column or changing column order', () => {
  const ctx = loadScript();
  const sheet = makeSheet(screenshotHeaders);
  ctx.ensureChallanColumns(sheet);
  assert.deepEqual(sheet.headers, screenshotHeaders);
  const payload = mapChallanToSheet({ ...draft, paymentStatus: 'Paid', paymentReceipt: 'https://example.test/receipt.pdf', paymentDate: '2026-12-29', transactionId: 'TXN1' });
  ctx.upsertChallanRow(sheet, 6, sheet.headers, ctx.normalizeChallanData(payload));
  const readBack = mapSheetRowToChallan(sheet.rows()[0]);
  assert.equal(readBack._sheetKeyField, 'Challan No');
  assert.equal(readBack.challanNo, draft.challanNo);
  ctx.upsertChallanRow(sheet, 6, sheet.headers, ctx.normalizeChallanData({ ...payload, 'Challan ID': readBack.id }));
  assert.equal(sheet.rows().length, 1);
  assert.equal(sheet.headers.length, 25);
  const saved = sheet.rows()[0];
  assert.equal(saved['Challan No'], draft.challanNo);
  assert.equal(saved['Who is Driver'], draft.driverName);
  assert.equal(saved['Driver Mobile'], draft.driverMobile);
  assert.equal(saved.Amount, '1500');
  assert.equal(saved['Challan Amount'], '1500');
  assert.equal(saved['Payment Copy'], 'https://example.test/receipt.pdf');
  assert.equal(saved['Payment Date'], '2026-12-29');
  assert.equal(saved['Transaction ID'], 'TXN1');
  assert.equal(saved.Planned, '=A7+1');
  assert.equal(saved.Delay, '=K7-J7');
});

test('Challan No identifies edits and deletion on a sheet without internal IDs', () => {
  const ctx = loadScript();
  const sheet = makeSheet(screenshotHeaders);
  ctx.upsertChallanRow(sheet, 6, sheet.headers, mapChallanToSheet(draft));
  ctx.upsertChallanRow(sheet, 6, sheet.headers, mapChallanToSheet({ ...draft, challanNo: 'CH-CORRECTED' }), 'Challan No', draft.challanNo);
  assert.equal(sheet.rows().length, 1);
  assert.equal(sheet.rows()[0]['Challan No'], 'CH-CORRECTED');
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }) };
  const response = ctx.doPost({ postData: { contents: JSON.stringify({ action: 'delete', sheetName: 'Challan', keyField: 'Challan No', keyValue: 'CH-CORRECTED' }) } });
  assert.equal(response.status, 'success');
  assert.equal(sheet.rows()[0]['Challan No'], '');
  assert.equal(sheet.rows()[0].Planned, '=A7+1');
});

test('Challan form round trip uses the visible sheet columns and keeps notice and receipt separate', () => {
  const paymentReceipt = 'https://example.test/receipt.pdf';
  const payload = mapChallanToSheet({ ...draft, paymentStatus: 'Paid', paymentDate: '2026-12-29', transactionId: 'TXN1', paymentReceipt });
  assert.equal(payload.Amount, '1500');
  assert.equal(payload['Challan Copy'], draft.documentUrl);
  assert.equal(payload['Payment Copy'], paymentReceipt);
  assert.equal(payload.Actual, draft.actualDate);
  assert.equal(payload.Timestamps, draft.timestamp);
  assert.equal('Planned' in payload, false);
  assert.equal('Delay' in payload, false);
  const restored = mapSheetRowToChallan(payload);
  for (const field of ['id', 'vehicleId', 'carName', 'registrationNo', 'firmName', 'owner', 'fuelType', 'driverName', 'driverMobile', 'challanNo', 'dateOfChallan', 'reasonOfChallan', 'challanAmount', 'location', 'remarks', 'documentUrl']) {
    assert.equal(restored[field], draft[field], field);
  }
  assert.equal(restored.paymentReceipt, paymentReceipt);
  assert.equal(restored.paymentStatus, 'Paid');
  assert.equal(restored.transactionId, 'TXN1');
});

test('legacy Challan columns and Completed payment status remain readable', () => {
  const restored = mapSheetRowToChallan({ 'Challan ID': 'old1', 'Vehicle ID': draft.vehicleId, 'Challan Amount': 1500,
    'Challan Document': draft.documentUrl, Timestamp: draft.timestamp, 'Payment Status': 'Completed' });
  assert.equal(restored.challanAmount, '1500');
  assert.equal(restored.documentUrl, draft.documentUrl);
  assert.equal(restored.paymentStatus, 'Paid');
  assert.equal(restored.timestamp, draft.timestamp);
  assert.equal(mapSheetRowToChallan({ Planned: '2026-12-29', Delay: 0 }), null);
});

test('Apps Script appends missing Challan fields after existing columns and reuses aliases', () => {
  const ctx = loadScript();
  const sheet = makeSheet();
  const original = [...sheet.headers];
  ctx.ensureChallanColumns(sheet);
  assert.deepEqual(sheet.headers.slice(0, original.length), original);
  assert.ok(sheet.headers.includes('Who is Driver'));
  assert.ok(sheet.headers.includes('Transaction ID'));
  assert.ok(sheet.headers.includes('Remarks'));
  assert.equal(sheet.headers.includes('Challan Amount'), false);
  assert.equal(sheet.headers.includes('Challan Document'), false);
  assert.equal(sheet.headers.includes('Timestamp'), false);
  const count = sheet.headers.length;
  ctx.ensureChallanColumns(sheet);
  assert.equal(sheet.headers.length, count);
});

test('Apps Script Challan writes and retries preserve formulas, identity and original Actual', () => {
  const ctx = loadScript();
  const sheet = makeSheet();
  ctx.ensureChallanColumns(sheet);
  const data = ctx.normalizeChallanData(mapChallanToSheet({ ...draft, challanStatus: 'Completed' }));
  assert.equal(ctx.upsertChallanRow(sheet, 6, sheet.headers, data).row, 7);
  assert.equal(ctx.upsertChallanRow(sheet, 6, sheet.headers, data).action, 'updated');
  const paid = ctx.normalizeChallanData(mapChallanToSheet({ ...draft, actualDate: '12/30/2026 10:00:00', paymentStatus: 'Paid', paymentDate: '2026-12-30', paymentReceipt: 'https://example.test/receipt.pdf' }));
  ctx.upsertChallanRow(sheet, 6, sheet.headers, paid);
  ctx.upsertChallanRow(sheet, 6, sheet.headers, data);
  assert.equal(sheet.rows().length, 1);
  const saved = sheet.rows()[0];
  assert.equal(saved['Payment Status'], 'Paid');
  assert.equal(saved['Challan Copy'], draft.documentUrl);
  assert.equal(saved['Payment Copy'], 'https://example.test/receipt.pdf');
  assert.equal(saved['Payment Date'], '2026-12-30');
  assert.equal(saved.Actual, draft.actualDate);
  assert.equal(saved.Planned, '=A7+1');
  assert.equal(saved.Delay, '=K7-J7');
});

test('Apps Script leaves Actual blank for Pending form saves and fills it only on submission', () => {
  const ctx = loadScript();
  const sheet = makeSheet(screenshotHeaders);
  ctx.upsertChallanRow(sheet, 6, sheet.headers, ctx.normalizeChallanData(mapChallanToSheet({ ...draft, actualDate: '', challanStatus: 'Pending' })));
  assert.equal(sheet.rows()[0]['Challan Status'], 'Pending');
  assert.equal(sheet.rows()[0].Actual, '');
  assert.equal(sheet.rows()[0]['Payment Status'], 'Pending');
  sheet.getRange(7, screenshotHeaders.indexOf('Actual') + 1).setValue(draft.actualDate);
  ctx.upsertChallanRow(sheet, 6, sheet.headers, ctx.normalizeChallanData(mapChallanToSheet({ ...draft, challanStatus: 'Pending' })));
  assert.equal(sheet.rows()[0].Actual, '', 'saving an unsubmitted record clears only its premature Actual');
  assert.equal(sheet.rows()[0].Amount, '1500');
  assert.equal(sheet.rows()[0].Planned, '=A7+1');
  ctx.upsertChallanRow(sheet, 6, sheet.headers, ctx.normalizeChallanData(mapChallanToSheet({ ...draft, actualDate: '12/29/2026 11:00:00', challanStatus: 'Completed' })));
  assert.equal(sheet.rows()[0]['Challan Status'], 'Completed');
  assert.equal(sheet.rows()[0].Actual, '12/29/2026 11:00:00');
  assert.equal(sheet.rows()[0]['Payment Status'], 'Done');
  assert.equal(sheet.rows().length, 1);
});

test('confirm-submit writes the full timestamp into Actual Q, including when a template formula filled it earlier', () => {
  const ctx = loadScript();
  const sheet = makeSheet(screenshotHeaders);
  ctx.upsertChallanRow(sheet, 6, sheet.headers, mapChallanToSheet({ ...draft, challanNo: 'CH-0002', challanStatus: 'Pending', actualDate: '' }));
  const actualColumn = screenshotHeaders.indexOf('Actual') + 1;
  assert.equal(actualColumn, 17);
  sheet.getRange(7, actualColumn).setValue('=P7');
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }) };
  const timestamp = '12/29/2026 17:57:34';
  const data = mapChallanToSheet({ ...draft, challanNo: 'CH-0002', challanStatus: 'Completed', actualDate: timestamp });
  const submit = payload => ctx.doPost({ postData: { contents: JSON.stringify({ action: 'challan_submit', sheetName: 'Challan', keyField: 'Challan No', keyValue: 'CH-0002', data: payload }) } });
  assert.equal(submit(data).status, 'success');
  assert.equal(sheet.rows()[0].Actual, timestamp);
  assert.equal(sheet.formats.get('7:17'), 'M/d/yyyy HH:mm:ss');
  assert.equal(sheet.rows()[0]['Payment Status'], 'Done');
  assert.equal(sheet.rows()[0]['Challan Status'], 'Completed');
  assert.equal(sheet.rows()[0].Planned, '=A7+1');
  assert.equal(sheet.rows()[0].Delay, '=K7-J7');
  submit({ ...data, Actual: '12/29/2026 18:00:00' });
  assert.equal(sheet.rows()[0].Actual, timestamp, 'retries keep the first successful submission time');
  assert.equal(sheet.rows().length, 1);
});

test('older Challan Details clients use the existing Challan tab without creating another sheet', () => {
  const ctx = loadScript();
  const sheet = makeSheet();
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: name => name === 'Challan' ? sheet : null, getSheets: () => [sheet], insertSheet: () => { throw new Error('Unexpected new tab'); } }) };
  const result = ctx.doPost({ postData: { contents: JSON.stringify({ action: 'add', sheetName: 'Challan Details', data: mapChallanToSheet(draft) }) } });
  assert.equal(result.status, 'success');
  assert.equal(sheet.rows()[0]['Challan ID'], draft.id);
  assert.equal(sheet.rows()[0].Amount, '1500');
});

test('Apps Script exports both completed and new Pending sheet rows below header row 6', () => {
  const ctx = loadScript();
  const sheet = makeSheet(screenshotHeaders);
  ctx.upsertChallanRow(sheet, 6, sheet.headers, mapChallanToSheet({ ...draft, challanNo: 'CH-665927', challanStatus: 'Completed' }));
  ctx.upsertChallanRow(sheet, 6, sheet.headers, mapChallanToSheet({ ...draft, challanNo: 'CH-123290', vehicleId: 'CAR-0003', challanStatus: 'Pending', actualDate: '' }));
  const rows = Array.from(ctx.getSheetDataSmart(sheet), (row, index) => mapSheetRowToChallan(row, index));
  assert.equal(rows.length, 2);
  assert.equal(rows.filter(ch => !isChallanSubmitted(ch)).length, 1);
  assert.equal(rows.filter(isChallanSubmitted).length, 1);
  assert.equal(rows[1].challanNo, 'CH-123290');
});

test('Challan deletion clears the record while preserving Planned and Delay formulas', () => {
  const ctx = loadScript();
  const sheet = makeSheet();
  ctx.ensureChallanColumns(sheet);
  ctx.upsertChallanRow(sheet, 6, sheet.headers, mapChallanToSheet(draft));
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }) };
  const result = ctx.doPost({ postData: { contents: JSON.stringify({ action: 'delete', sheetName: 'Challan', keyField: 'Challan ID', keyValue: draft.id }) } });
  assert.equal(result.status, 'success');
  assert.equal(sheet.rows()[0]['Challan ID'], '');
  assert.equal(sheet.rows()[0].Planned, '=A7+1');
  assert.equal(sheet.rows()[0].Delay, '=K7-J7');
});

test('Challan create, sheet sync and paid update retain details and write to the correct source tab', async () => {
  const memory = new Map([['cms_seeded_v11', 'true']]);
  const posts = [];
  let remote = {};
  const context = vm.createContext({ console, URL, Date, setTimeout, clearTimeout,
    localStorage: { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: key => memory.delete(key) },
    fetch: async (_url, options = {}) => options.method === 'POST' ? (posts.push(JSON.parse(options.body)), {}) : { json: async () => ({ status: 'success', data: remote }) },
  });
  const cache = new Map();
  const load = file => {
    file = path.resolve(file);
    if (!cache.has(file)) cache.set(file, new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { context, identifier: file, initializeImportMeta: meta => { meta.env = {}; } }));
    return cache.get(file);
  };
  const module = load('src/store/dataStore.js');
  await module.link(async (specifier, parent) => {
    if (specifier.startsWith('.')) {
      const target = path.resolve(path.dirname(parent.identifier), specifier);
      return load(path.extname(target) ? target : `${target}.js`);
    }
    const actual = await import(specifier);
    return new vm.SyntheticModule(Object.keys(actual), function () { for (const key of Object.keys(actual)) this.setExport(key, actual[key]); }, { context });
  });
  await module.evaluate();
  const store = module.namespace;
  const saved = await store.addChallan(draft);
  assert.equal(posts[0].sheetName, 'Challan');
  assert.equal(saved.challanNo, 'CH-0001');
  assert.equal(posts[0].data['Challan No'], 'CH-0001');
  assert.equal(posts[0].data.Amount, '1500');
  const visibleRow = Object.fromEntries(Object.entries(posts[0].data).filter(([field]) => screenshotHeaders.includes(field)));
  remote = { Challan: [visibleRow], 'Challan Details': [{ ...posts[0].data, 'Challan ID': 'old_challan', 'Challan No': 'OLD-1' }] };
  memory.set('cms_challans', '[]');
  await store.syncAllFromSheets();
  assert.equal((await store.getChallans()).length, 2);
  const synced = (await store.getChallans()).find(ch => ch.challanNo === saved.challanNo);
  assert.equal(synced.driverName, draft.driverName);
  await store.updateChallan(synced.id, { paymentStatus: 'Paid', paymentDate: '2026-12-29', paymentReceipt: 'https://example.test/receipt.pdf' });
  assert.equal(posts.at(-1).sheetName, 'Challan');
  assert.equal(posts.at(-1).keyField, 'Challan No');
  assert.equal(posts.at(-1).keyValue, saved.challanNo);
  assert.equal(posts.at(-1).data['Payment Copy'], 'https://example.test/receipt.pdf');
  assert.equal(posts.at(-1).data['Challan Copy'], draft.documentUrl);
  await store.updateChallan('old_challan', { remarks: 'Legacy record preserved' });
  assert.equal(posts.at(-1).sheetName, 'Challan Details');
});

test('Challan save -> submit -> refresh -> external payment confirmation keeps one task and one payment', async () => {
  const memory = new Map([['cms_seeded_v11', 'true']]);
  const posts = [];
  let remote = {};
  const context = vm.createContext({ console, URL, Date, setTimeout, clearTimeout,
    localStorage: { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: key => memory.delete(key) },
    fetch: async (_url, options = {}) => options.method === 'POST' ? (posts.push(JSON.parse(options.body)), {}) : { json: async () => ({ status: 'success', data: remote }) },
  });
  const cache = new Map();
  const load = file => {
    file = path.resolve(file);
    if (!cache.has(file)) cache.set(file, new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { context, identifier: file, initializeImportMeta: meta => { meta.env = {}; } }));
    return cache.get(file);
  };
  const module = load('src/store/dataStore.js');
  await module.link(async (specifier, parent) => {
    if (specifier.startsWith('.')) {
      const target = path.resolve(path.dirname(parent.identifier), specifier);
      return load(path.extname(target) ? target : `${target}.js`);
    }
    const actual = await import(specifier);
    return new vm.SyntheticModule(Object.keys(actual), function () { for (const key of Object.keys(actual)) this.setExport(key, actual[key]); }, { context });
  });
  await module.evaluate();
  const store = module.namespace;
  const saved = await store.addChallan(draft);
  assert.equal(saved.challanNo, 'CH-0001');
  assert.equal(saved.challanStatus, 'Pending');
  assert.equal(saved.actualDate, '');
  assert.equal((await store.getPayments()).length, 0);
  assert.equal(posts.some(post => post.sheetName === 'Payment'), false);
  const submitted = await store.submitChallanForPayment(saved.id);
  await store.submitChallanForPayment(saved.id);
  assert.equal((await store.getPayments()).length, 1);
  const completed = (await store.getChallans())[0];
  assert.equal(completed.challanStatus, 'Completed');
  assert.equal(completed.paymentStatus, 'Pending');
  assert.ok(completed.actualDate);
  const actualWrite = posts.find(post => post.action === 'challan_submit');
  assert.ok(actualWrite);
  assert.equal(actualWrite.data.Actual, completed.actualDate);
  assert.equal(actualWrite.data['Payment Status'], 'Done');
  assert.equal(actualWrite.keyValue, saved.challanNo);
  assert.equal(mapChallanToSheet(completed)['Payment Status'], 'Done');
  assert.equal(submitted.paymentStatus, 'Payment Pending');
  const paymentRow = posts.find(post => post.sheetName === 'Payment').data;
  assert.equal(paymentRow['Unique Number'], saved.challanNo);
  assert.equal(paymentRow['Bill Amount'], '1500');
  assert.equal(paymentRow.sourceType, 'Challan');
  const challanRow = Object.fromEntries(Object.entries(mapChallanToSheet(completed)).filter(([field]) => screenshotHeaders.includes(field)));
  remote = { FMS: [], Challan: [challanRow], Payment: [paymentRow] };
  memory.set('cms_payments', '[]');
  memory.set('cms_challans', '[]');
  await store.syncAllFromSheets();
  assert.equal((await store.getPayments()).length, 1, 'FMS reload must retain submitted challan payments');
  assert.equal((await store.getChallans())[0].challanStatus, 'Completed');
  remote.Payment[0] = { ...paymentRow, 'Payment Status': 'Completed', Actual: '12/30/2026', transactionId: 'TXN-PAID' };
  await store.syncAllFromSheets();
  const paid = (await store.getChallans())[0];
  assert.equal(paid.paymentStatus, 'Paid');
  assert.equal(paid.challanStatus, 'Completed');
  assert.equal(paid.actualDate, completed.actualDate);
  assert.equal(paid.paymentDate, '12/30/2026');
  assert.equal(paid.transactionId, 'TXN-PAID');
  assert.equal(getPaymentHistory(await store.getPayments()).length, 1);
  assert.equal(posts.some(post => post.sheetName === 'FMS'), false, 'challan payments must not update repair workflow');
  await store.updatePayment(submitted.id, { notes: 'Receipt checked' });
  assert.equal((await store.getChallans())[0].challanStatus, 'Completed');
  await assert.rejects(store.updatePayment(submitted.id, { paymentStatus: 'Pending' }), /cannot be reopened/);
  await store.submitChallanForPayment(paid.id);
  assert.equal((await store.getPayments()).length, 1);
  assert.equal((await store.getChallans()).length, 1);
  const newPending = await store.addChallan({ ...draft, challanNo: 'CH-123290', vehicleId: 'CAR-0003', actualDate: '' });
  assert.equal(newPending.challanNo, 'CH-0002');
  await store.syncAllFromSheets();
  assert.equal((await store.getChallans()).length, 2, 'old sheet response must not remove a just-saved challan');
  assert.equal((await store.getChallans()).filter(ch => !isChallanSubmitted(ch)).length, 1);
  const visiblePendingRow = Object.fromEntries(Object.entries(mapChallanToSheet(newPending)).filter(([field]) => screenshotHeaders.includes(field)));
  remote.Challan.push(visiblePendingRow);
  await store.syncAllFromSheets();
  const acknowledgedPending = (await store.getChallans()).find(ch => ch.challanNo === newPending.challanNo);
  assert.equal(acknowledgedPending.id, newPending.id);
  assert.equal(acknowledgedPending._pendingSheetWrite, undefined);
  assert.equal((await store.getChallans()).length, 2);
  let releaseRead;
  const readGate = new Promise(resolve => { releaseRead = resolve; });
  let reads = 0;
  context.fetch = async (_url, options = {}) => {
    if (options.method === 'POST') { posts.push(JSON.parse(options.body)); return {}; }
    reads++;
    if (reads === 1) await readGate;
    return { json: async () => ({ status: 'success', data: remote }) };
  };
  const background = store.syncAllFromSheets(true);
  const fresh = store.syncAllFromSheets(false, true);
  releaseRead();
  assert.deepEqual(await Promise.all([background, fresh]), [true, true]);
  assert.equal(reads, 2, 'manual refresh waits for an active sync, then makes its own fresh request');
  const legacyPaid = { ...draft, challanNo: 'CH-665927', challanStatus: 'Completed', paymentStatus: 'Paid' };
  const legacyPayment = createChallanPayment(legacyPaid, draft.timestamp);
  remote = {
    Challan: [mapChallanToSheet(legacyPaid), mapChallanToSheet({ ...draft, id: 'legacy-pending', challanNo: 'CH-123290', vehicleId: 'CAR-0003', challanStatus: 'Pending', actualDate: '' })],
    Payment: [mapPaymentToSheet(legacyPayment)], FMS: [],
  };
  memory.set('cms_challans', JSON.stringify([legacyPaid]));
  memory.set('cms_payments', JSON.stringify([legacyPayment]));
  let repairs = 0;
  context.fetch = async (url, options = {}) => {
    if (options.method === 'POST') { posts.push(JSON.parse(options.body)); return {}; }
    if (String(url).includes('repair_challan_numbers')) {
      repairs++;
      return { json: async () => ({ status: 'success', data: { renamed: 3, aliases: { 'CH-665927': 'CH-0001', 'CH-123290': 'CH-0002' } } }) };
    }
    return { json: async () => ({ status: 'success', data: remote }) };
  };
  await store.syncAllFromSheets();
  assert.equal(repairs, 1);
  assert.deepEqual(Array.from(await store.getChallans(), ch => ch.challanNo).sort(), ['CH-0001', 'CH-0002']);
  const correctedPayment = (await store.getPayments())[0];
  assert.equal(correctedPayment.challanNo, 'CH-0001');
  assert.equal(correctedPayment.id, legacyPayment.id);
  assert.equal(correctedPayment.paymentStatus, 'Payment Completed');
  assert.equal(correctedPayment.billAmount, '1500');
});

test('deleting Challan rows from Payment and Challan sheets stays deleted without re-POSTing to Payment', async () => {
  const memory = new Map([['cms_seeded_v11', 'true']]);
  const posts = [];
  const stalePayment = createChallanPayment({ ...draft, challanNo: 'CH-0001', challanStatus: 'Completed' }, draft.timestamp);
  memory.set('cms_challans', JSON.stringify([{ ...draft, challanNo: 'CH-0001', challanStatus: 'Completed' }]));
  memory.set('cms_payments', JSON.stringify([stalePayment]));
  let remote = { FMS: [], Challan: [], Payment: [] };
  const context = vm.createContext({ console, URL, Date, setTimeout, clearTimeout,
    localStorage: { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: key => memory.delete(key) },
    fetch: async (_url, options = {}) => options.method === 'POST' ? (posts.push(JSON.parse(options.body)), {}) : { json: async () => ({ status: 'success', data: remote }) },
  });
  const cache = new Map();
  const load = file => {
    file = path.resolve(file);
    if (!cache.has(file)) cache.set(file, new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { context, identifier: file, initializeImportMeta: meta => { meta.env = {}; } }));
    return cache.get(file);
  };
  const module = load('src/store/dataStore.js');
  await module.link(async (specifier, parent) => {
    if (specifier.startsWith('.')) {
      const target = path.resolve(path.dirname(parent.identifier), specifier);
      return load(path.extname(target) ? target : `${target}.js`);
    }
    const actual = await import(specifier);
    return new vm.SyntheticModule(Object.keys(actual), function () { for (const key of Object.keys(actual)) this.setExport(key, actual[key]); }, { context });
  });
  await module.evaluate();
  const store = module.namespace;

  await store.syncAllFromSheets();
  assert.equal((await store.getChallans()).length, 0);
  assert.equal((await store.getPayments()).length, 0);
  assert.equal(posts.some(post => post.sheetName === 'Payment'), false);
});

test('upsertPaymentRow acquires and releases LockService and narrows duplicate Unique Number by Vehicle Id', () => {
  const events = [];
  const lock = { waitLock: () => events.push('lock'), releaseLock: () => events.push('release') };
  const ctx = loadScript();
  ctx.LockService = { getDocumentLock: () => lock, getScriptLock: () => lock };
  const headers = ['Timestamp', 'Vehicle Pay Number', 'Unique Number', 'Vehicle Id', 'Bill Amount', 'Payment Status'];
  const sheet = makeSheet(headers);
  sheet.getRange(7, 1, 2, headers.length).setValues([
    ['12/29/2026 10:00:00', 'VPAY-0001', 'CH-0001', 'CAR-0001', 1000, 'Payment Pending'],
    ['12/29/2026 10:05:00', 'VPAY-0002', 'CH-0001', 'CAR-0002', 2000, 'Payment Pending'],
  ]);
  const res = ctx.upsertPaymentRow(sheet, 6, headers, ctx.normalizePaymentData({
    'Unique Number': 'CH-0001',
    'Vehicle Id': 'CAR-0002',
    'Bill Amount': 2500,
    'Payment Status': 'Payment Pending',
  }), 'Unique Number', 'CH-0001');
  assert.equal(res.status, 'success');
  assert.equal(res.action, 'updated');
  assert.equal(res.row, 8);
  assert.deepEqual(events, ['lock', 'release']);
});
