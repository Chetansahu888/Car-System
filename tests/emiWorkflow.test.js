import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createEmiPayment, applyEmiPayments, buildGooglePaymentFormUrl, getPaymentHistory, isEmiPayment } from '../src/utils/emiWorkflow.js';
import { calcEmiDetails, toInputDate } from '../src/utils/dateUtils.js';
import { buildEmiSchedule, filterEmiSchedule, groupEmiPayments } from '../src/utils/emiSchedule.js';

const car = {
  vehicleId: 'CAR-0008', emiNo: 'EMI-0001', carName: 'Test Car', hasEmi: true,
  hypothecationBank: 'Test Bank', loanAmount: 600000, emiAmount: 10000,
  totalEmis: 36, paidEmis: 1, paidEmiAmount: 10000, emiStartDate: '2026-12-02', lastEmiDate: '2029-12-02',
};

test('48 month schedule contains every installment without creating payment records', () => {
  const loan = { ...car, totalEmis: 48, paidEmis: 0, paidEmiAmount: 0, emiStartDate: '2026-01-31' };
  const payments = [];
  const before = JSON.stringify(loan);
  const schedule = buildEmiSchedule(loan, payments);
  assert.equal(schedule.length, 48);
  assert.equal(schedule.filter(row => !row.paid).length, 48);
  assert.equal(schedule.filter(row => row.canProcess).length, 1);
  assert.equal(schedule[0].installmentNo, 1);
  assert.equal(schedule[1].dueDate, '2026-02-28');
  assert.equal(schedule[2].dueDate, '2026-03-31');
  assert.equal(schedule[47].dueDate, '2029-12-31');
  assert.deepEqual(payments, []);
  assert.equal(JSON.stringify(loan), before);
});

test('submitted EMI stays unpaid until confirmation, then moves to history once', () => {
  const loan = { ...car, totalEmis: 48, paidEmis: 0, paidEmiAmount: 0 };
  const submitted = createEmiPayment(loan, '2026-12-29');
  const waiting = buildEmiSchedule({ ...loan, emiReadyForPayment: true }, [submitted]);
  assert.equal(waiting[0].status, 'Sent to Payment');
  assert.equal(waiting.filter(row => row.paid).length, 0);
  assert.equal(waiting.filter(row => row.canProcess).length, 0);
  assert.equal(filterEmiSchedule(waiting, 'pending').length, 47);
  assert.equal(filterEmiSchedule(waiting, 'pending')[0].installmentNo, 2);
  assert.equal(filterEmiSchedule(waiting, 'sent').length, 1);
  assert.equal(filterEmiSchedule(waiting, 'paid').length, 0);
  const paid = { ...submitted, paymentStatus: 'Payment Completed', paymentDate: '2026-12-29' };
  const updated = applyEmiPayments([loan], [paid])[0];
  const schedule = buildEmiSchedule(updated, [submitted, paid]);
  assert.equal(schedule.filter(row => row.paid).length, 1);
  assert.equal(schedule.filter(row => !row.paid).length, 47);
  assert.equal(schedule[0].payment.paymentDate, '2026-12-29');
  assert.equal(schedule[1].canProcess, true);
  assert.equal(schedule[1].dueDate, '2027-01-02');
  assert.equal(filterEmiSchedule(schedule, 'pending').length, 47);
  assert.equal(filterEmiSchedule(schedule, 'pending')[0].installmentNo, 2);
  assert.equal(filterEmiSchedule(schedule, 'pending')[0].canProcess, true);
  assert.equal(filterEmiSchedule(schedule, 'sent').length, 1, 'submitted payments remain visible after confirmation');
  assert.equal(filterEmiSchedule(schedule, 'paid').length, 1);
});

test('second payment joins the same vehicle group and leaves 46 pending installments', () => {
  const loan = { ...car, totalEmis: 48, paidEmis: 0, paidEmiAmount: 0 };
  const first = { ...createEmiPayment(loan, '2026-12-29'), paymentStatus: 'Payment Completed' };
  const afterFirst = applyEmiPayments([loan], [first])[0];
  const second = { ...createEmiPayment(afterFirst, '2027-01-02'), paymentStatus: 'Payment Completed' };
  const updated = applyEmiPayments([afterFirst], [first, second])[0];
  const groups = groupEmiPayments([first, second], [updated]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].payments.length, 2);
  assert.equal(buildEmiSchedule(updated, [first, second]).filter(row => row.paid).length, 2);
  assert.equal(buildEmiSchedule(updated, [first, second]).filter(row => !row.paid).length, 46);
  const submitted = createEmiPayment(updated, '2027-02-02');
  const mixed = buildEmiSchedule({ ...updated, emiReadyForPayment: true }, [first, second, submitted]);
  assert.deepEqual(filterEmiSchedule(mixed, 'sent').map(row => row.installmentNo), [1, 2, 3]);
  assert.deepEqual(filterEmiSchedule(mixed, 'sent').map(row => row.status), ['Paid', 'Paid', 'Sent to Payment']);
  assert.equal(filterEmiSchedule(mixed, 'paid').length, 2);
  assert.equal(filterEmiSchedule(mixed, 'pending').length, 45);
  assert.equal(groupEmiPayments([first, second, submitted], [updated]).length, 1);
});

test('imported paid counts remain visible without inventing payment references or dates', () => {
  const schedule = buildEmiSchedule({ ...car, totalEmis: 48, paidEmis: 12, paidEmiAmount: 120000 });
  const paid = schedule.filter(row => row.paid);
  assert.equal(paid.length, 12);
  assert.equal(schedule.filter(row => !row.paid).length, 36);
  assert.ok(paid.every(row => row.payment === undefined));
});

test('schedule separates loans on the same vehicle and preserves archived payment groups', () => {
  const first = { ...createEmiPayment(car, '2026-12-29'), paymentStatus: 'Payment Completed' };
  const other = { ...first, emiNo: 'EMI-OTHER', id: 'other' };
  const groups = groupEmiPayments([first, other], [car]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].car, car);
  assert.equal(groups[1].car.emiNo, 'EMI-OTHER');
  assert.equal(buildEmiSchedule(car, [other])[1].payment, undefined);
  assert.equal(buildEmiSchedule(groups[1].car, [other]).filter(row => row.paid).length, 1);
});

test('missing EMI start date does not fabricate installment due dates', () => {
  const schedule = buildEmiSchedule({ ...car, emiStartDate: '' });
  assert.ok(schedule.every(row => row.dueDate === ''));
});

test('completion creates an unpaid installment with a stable unique reference', () => {
  const entry = createEmiPayment(car, '2026-11-28');
  assert.equal(entry.paymentNo, 'EMI-0001-0002');
  assert.equal(entry.paymentStatus, 'Payment Pending');
  assert.equal(entry.workflowStatus, 'Completed');
  assert.equal(entry.dueDate, '2027-01-02');
  assert.equal(entry.garageName, 'Test Bank');
  assert.equal(entry.billAmount, '10000');
});

test('pending payment cannot increment paid EMIs', () => {
  const entry = createEmiPayment(car, '2026-11-28');
  assert.equal(applyEmiPayments([car], [entry])[0], car);
});

test('confirmed payment updates count and balance exactly once', () => {
  const entry = { ...createEmiPayment(car, '2026-11-28'), paymentStatus: 'Payment Completed' };
  const result = applyEmiPayments([car], [entry]);
  assert.equal(result[0].paidEmis, 2);
  assert.equal(result[0].paidEmiAmount, '20000');
  assert.equal(result[0].remainingLoanAmount, '580000');
  assert.deepEqual(applyEmiPayments(result, [entry]), result);
  assert.equal(createEmiPayment(result[0], '2026-11-28').paymentNo, 'EMI-0001-0003');
});

test('payment is isolated to its vehicle and loan', () => {
  const entry = { ...createEmiPayment(car, '2026-11-28'), paymentStatus: 'Payment Completed', emiNo: 'EMI-0002' };
  assert.equal(applyEmiPayments([car], [entry])[0], car);
});

test('vehicle summary repairs stale amounts and calculates the next unpaid installment', () => {
  const entry = { ...createEmiPayment(car, '2026-11-28'), paymentStatus: 'Payment Completed', paymentDate: '2027-01-02' };
  const stale = { ...car, paidEmis: 2, paidEmiAmount: '10000', remainingLoanAmount: '590000' };
  const [updated] = applyEmiPayments([stale], [entry]);
  const details = calcEmiDetails(updated);
  assert.equal(details.paidAmount, 20000);
  assert.equal(details.remainingAmount, 580000);
  assert.equal(details.paidEmis, 2);
  assert.equal(details.remainingEmis, 34);
  assert.equal(toInputDate(details.nextEmiDate), '2027-02-02');
  assert.equal(Math.round((details.paidEmis / details.totalEmis) * 100), 6);
  assert.equal(applyEmiPayments([updated], [entry])[0], updated, 'repeated view refresh keeps the summary stable');
});

test('EMI and repair Google Forms retain their references, payee and amount', () => {
  const emiUrl = new URL(buildGooglePaymentFormUrl(createEmiPayment(car, '2026-11-28')));
  assert.equal(emiUrl.searchParams.get('entry.1200639812'), 'EMI-0001-0002');
  assert.equal(emiUrl.searchParams.get('entry.1091308719'), 'Test Bank');
  assert.equal(emiUrl.searchParams.get('entry.1486176123'), '10000');
  const repairUrl = new URL(buildGooglePaymentFormUrl({ repairNo: 'REP-0005', garageName: 'A & B', billAmount: 500 }));
  assert.equal(repairUrl.searchParams.get('entry.1200639812'), 'REP-0005');
});

test('invalid and already settled loans cannot be queued', () => {
  assert.throws(() => createEmiPayment({ ...car, emiAmount: 0 }, ''), /monthly EMI/);
  assert.throws(() => createEmiPayment({ ...car, emiNo: '' }, ''), /EMI number/);
  assert.throws(() => createEmiPayment({ ...car, emiStartDate: '' }, ''), /start date/);
  assert.throws(() => createEmiPayment({ ...car, paidEmis: 36 }, ''), /already paid/);
});

test('loan completion depends on confirmed installments, not the end date', () => {
  assert.equal(calcEmiDetails({ ...car, paidEmis: 0, lastEmiDate: '2020-01-01' }).isCompleted, false);
  assert.equal(calcEmiDetails({ ...car, paidEmis: 36 }).isCompleted, true);
  assert.equal(toInputDate(calcEmiDetails({ ...car, emiStartDate: '2099-01-31', paidEmis: 1 }).nextEmiDate), '2099-02-28');
});

test('Apps Script adds EMI metadata to existing Payment headers without moving columns', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync('google-apps-script/Code.gs', 'utf8'), context);
  const headers = ['id', 'repairNo', 'vehicleId', 'paymentStatus'];
  const writes = [];
  context.findHeaderRowInfo = () => ({ headerRowIndex: 1, headers: [...headers] });
  const sheet = {
    getLastColumn: () => headers.length, getMaxColumns: () => 26,
    getRange: (r, c) => ({ setValue: value => { headers[c - 1] = value; writes.push({ r, c, value }); } }),
  };
  context.ensurePaymentColumns(sheet, { id: 'pay1', sourceType: 'EMI', installmentNo: 2, _row: 7 });
  assert.deepEqual(headers, ['id', 'repairNo', 'vehicleId', 'paymentStatus', 'sourceType', 'installmentNo']);
  assert.equal(writes.length, 2);
  context.ensurePaymentColumns(sheet, { sourceType: 'EMI', installmentNo: 2 });
  assert.equal(writes.length, 2);
});

test('complete → persist → refresh → confirm → next installment without duplicates', async () => {
  const memory = new Map([['cms_seeded_v11', 'true'], ['cms_cars', JSON.stringify([car])]]);
  let remote = {};
  const posts = [];
  const context = vm.createContext({
    console, URL, Date, setTimeout, clearTimeout,
    localStorage: { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: k => memory.delete(k) },
    fetch: async (_url, options = {}) => {
      if (options.method === 'POST') { posts.push(JSON.parse(options.body)); return {}; }
      return { json: async () => ({ status: 'success', data: remote }) };
    },
  });
  const cache = new Map();
  async function load(file) {
    file = path.resolve(file);
    if (cache.has(file)) return cache.get(file);
    const module = new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), {
      context, identifier: file, initializeImportMeta: meta => { meta.env = {}; },
    });
    cache.set(file, module);
    return module;
  }
  const module = await load('src/store/dataStore.js');
  await module.link(async (specifier, parent) => {
      if (specifier.startsWith('.')) {
        const target = path.resolve(path.dirname(parent.identifier), specifier);
        return load(path.extname(target) ? target : `${target}.js`);
      }
      const actual = await import(specifier);
      return new vm.SyntheticModule(Object.keys(actual), function () {
        for (const name of Object.keys(actual)) this.setExport(name, actual[name]);
      }, { context });
  });
  await module.evaluate();
  const store = module.namespace;
  const entry = await store.completeEmiForPayment(car.vehicleId);
  await store.completeEmiForPayment(car.vehicleId);
  assert.equal((await store.getPayments()).length, 1);
  assert.equal((await store.getCars())[0].paidEmis, 1);
  assert.equal(getPaymentHistory(await store.getPayments()).filter(isEmiPayment).length, 0, 'queued EMI is not payment history');
  assert.equal(posts.filter(p => p.sheetName === 'Payment').length, 1);
  const paymentRow = posts.find(p => p.sheetName === 'Payment').data;
  assert.equal(paymentRow['Unique Number'], entry.paymentNo);
  assert.match(paymentRow['Vehicle Pay Number'], /^VPAY-\d+$/);
  assert.equal(paymentRow['Vehicle Id'], car.vehicleId);
  assert.equal(paymentRow['To Payment'], car.hypothecationBank);
  assert.equal(paymentRow['Bill Amount'], entry.billAmount);
  const submissions = posts.filter(p => p.action === 'emi_installment_submitted');
  assert.equal(submissions.length, 2, 'repeat submission retries the same sheet row without duplicating Payment');
  assert.equal(submissions[0].keyValue, entry.paymentNo);
  assert.equal(submissions[0].data.Actual, entry.readyAt);
  assert.equal(submissions[0].data['Emi Paid'], undefined, 'submission is not a bank payment');
  remote = { FMS: [], Payment: [{ ...paymentRow }] };
  await store.syncAllFromSheets();
  assert.equal((await store.getPayments()).length, 1, 'FMS cannot discard EMI entries');
  remote['EMI On Vehicle'] = [{ ...store.mapEmiToSheet(car), 'EMI No': entry.paymentNo, Actual: '' }];
  await store.syncAllFromSheets();
  assert.equal(posts.filter(p => p.action === 'emi_installment_submitted').length, 3, 'sync repairs the missing Actual of an earlier pending submission');
  remote['EMI On Vehicle'][0].Actual = entry.readyAt;
  await store.syncAllFromSheets();
  assert.equal(posts.filter(p => p.action === 'emi_installment_submitted').length, 3, 'sheet acknowledgement stops submission retries');
  await store.updatePayment(entry.id, { paymentStatus: 'Payment Completed', paymentDate: '2027-01-02' });
  const paidPost = posts.find(p => p.action === 'emi_installment_paid');
  assert.equal(paidPost.data.Actual, entry.readyAt, 'payout must retain the earlier submission timestamp');
  assert.equal(paidPost.data['Emi Paid'], '2027-01-02');
  assert.equal((await store.getCars())[0].paidEmis, 2);
  assert.equal((await store.getCars())[0].remainingLoanAmount, '580000');
  const paidHistory = getPaymentHistory(await store.getPayments()).filter(isEmiPayment);
  assert.equal(paidHistory.length, 1);
  assert.equal(paidHistory[0].emiNo, 'EMI-0001');
  assert.equal(paidHistory[0].paymentNo, 'EMI-0001-0002');
  assert.equal(paidHistory[0].paymentDate, '2027-01-02');
  assert.equal(calcEmiDetails((await store.getCars())[0]).isCompleted, false, 'history is visible before the whole loan is repaid');
  await store.updatePayment(entry.id, { notes: 'Receipt verified' });
  assert.equal((await store.getCars())[0].paidEmis, 2);
  await assert.rejects(store.updatePayment(entry.id, { paymentStatus: 'Payment Pending' }), /cannot be reopened/);
  remote.Payment = await store.getPayments();
  memory.set('cms_payments', '[]');
  memory.set('cms_cars', JSON.stringify([car]));
  await store.syncAllFromSheets();
  assert.equal((await store.getPayments())[0].paymentStatus, 'Payment Completed');
  assert.equal(getPaymentHistory(await store.getPayments()).filter(isEmiPayment).length, 1, 'confirmed history survives refresh');
  assert.equal((await store.getCars())[0].paidEmis, 2, 'fresh browser replays confirmation once');
  const next = await store.completeEmiForPayment(car.vehicleId);
  assert.equal(next.paymentNo, 'EMI-0001-0003');
  assert.equal((await store.getPayments()).length, 2);
});

test('payment form opens the form of the row firm', () => {
  const formOf = firmName => new URL(buildGooglePaymentFormUrl({ repairNo: 'REP-0001', billAmount: 8654 }, { firmName, toPayment: 'demo garage' })).pathname;
  assert.match(formOf('Pmmpl'), /1FAIpQLScn8tHEUldlOM_8DKpHUfHHiRImDVjkpkhhfduaZUIxpxlJrA/);
  assert.match(formOf('Refrasynth'), /1FAIpQLSdHF5shP_liUbm1tsyOS3nrEmNUY9Y5zl4y2odXK0weaDjcpA/);
  assert.match(formOf('RKL'), /1FAIpQLScJJFvh6zchRosSzX0mU-u7-oeMaQW6iv1osE70hRDoE-uVrg/);
  assert.match(formOf('Purab'), /1FAIpQLSdLWKfGPNXK62Orndb137GPKadFiRQZS8W_MM0c11HvdR4KkA/);
  assert.match(formOf('—'), /1FAIpQLScn8tHEUldlOM_8DKpHUfHHiRImDVjkpkhhfduaZUIxpxlJrA/);
  assert.equal(buildGooglePaymentFormUrl({ repairNo: 'REP-0001' }, { firmName: 'Unknown Firm' }), '');
  const url = new URL(buildGooglePaymentFormUrl({ repairNo: 'REP-0001', garageName: 'x' }, { firmName: 'RKL', toPayment: 'demo garage', amount: 8654 }));
  assert.equal(url.searchParams.get('entry.1200639812'), 'REP-0001');
  assert.equal(url.searchParams.get('entry.1091308719'), 'demo garage');
  assert.equal(url.searchParams.get('entry.1486176123'), '8654');
});
