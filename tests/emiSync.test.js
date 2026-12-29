import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { mergeEmiRows } from '../src/utils/emiSync.js';

const car = { vehicleId: 'CAR-0008', hasEmi: true, emiStatus: 'Yes' };
const row = {
  'EMI No': 'EMI-0001', 'HYPOTHICATION BANK': 'Test Bank',
  'Monthly EMI Amount (₹)': 10000, 'Total Loan Amount (₹)': 600000,
  'EMI Start Date': '12/2/2026 00:00:00', 'Last EMI Date': '12/2/2029 00:00:00',
};

test('Vehicle ID links independent vehicle and loan numbers', () => {
  const result = mergeEmiRows([{ vehicleId: 'CAR-0001' }, car], [{ ...row, 'Vehicle ID': car.vehicleId }]);
  assert.equal(result[0].hasEmi, undefined);
  assert.equal(result[1].hypothecationBank, 'Test Bank');
  assert.equal(result[1].emiAmount, 10000);
});

test('old single EMI vehicle recovers its unlinked loan without suffix matching', () => {
  const [result] = mergeEmiRows([car], [row]);
  assert.equal(result.emiNo, 'EMI-0001');
  assert.equal(result.emiStartDate, '2026-12-02');
  assert.equal(result.lastEmiDate, '2029-12-02');
});

test('numeric suffix cannot attach an orphan loan to a non-EMI vehicle', () => {
  const result = mergeEmiRows([{ vehicleId: 'CAR-0001' }, car], [row]);
  assert.equal(result[0].emiNo, undefined);
  assert.equal(result[1].emiNo, 'EMI-0001');
});

test('ambiguous legacy records are left unlinked', () => {
  const result = mergeEmiRows([car, { ...car, vehicleId: 'CAR-0009' }], [row]);
  assert.ok(result.every(c => c.emiNo === undefined));
  assert.equal(mergeEmiRows([car], [row, { ...row, 'EMI No': 'EMI-0002' }])[0].emiNo, undefined);
});

test('explicit vehicle references override stale cached EMI links', () => {
  const [result] = mergeEmiRows([car], [{ ...row, 'Vehicle ID': 'CAR-0009' }], [{ ...car, emiNo: 'EMI-0001' }]);
  assert.equal(result.emiNo, undefined);
});

test('cached EMI number survives purchase refresh and selects correct loan', () => {
  const [result] = mergeEmiRows([car], [row, { ...row, 'EMI No': 'EMI-0002' }], [{ ...car, emiNo: 'EMI-0001' }]);
  assert.equal(result.emiNo, 'EMI-0001');
});

test('legacy recovery never replaces a different known loan number', () => {
  const [result] = mergeEmiRows([car], [row], [{ ...car, emiNo: 'EMI-0002' }]);
  assert.equal(result.emiNo, undefined);
});

test('registration fallback ignores formatting and header case', () => {
  const [result] = mergeEmiRows([{ ...car, registrationNo: 'DL-01 AB 1234' }], [{ ...row, 'registration no.': 'dl01ab1234' }]);
  assert.equal(result.emiAmount, 10000);
});

test('zero values override old amounts and alternate headers are accepted', () => {
  const [result] = mergeEmiRows([{ ...car, paidEmis: 3, paidEmiAmount: 30000, remainingLoanAmount: 10000 }], [{
    ...row, 'Vehicle ID': car.vehicleId, 'EMIs Paid So Far (Count)': 0,
    'Amount Paid So Far (₹) (अब तक पे किया)': 0,
    'Remaining Balance to Pay (₹) (बाकी है)': 0, 'Hypothecation Bank': 'Alternative',
    'HYPOTHICATION BANK': '', 'Monthly EMI Amount (₹)': '', 'Monthly EMI (₹)': 9000,
  }]);
  assert.equal(result.paidEmis, 0);
  assert.equal(result.paidEmiAmount, 0);
  assert.equal(result.remainingLoanAmount, 0);
  assert.equal(result.hypothecationBank, 'Alternative');
  assert.equal(result.emiAmount, 9000);
});

test('duplicate explicit loan rows are not arbitrarily selected', () => {
  const [result] = mergeEmiRows([car], [{ ...row, 'Vehicle ID': car.vehicleId }, { ...row, 'Vehicle ID': car.vehicleId }]);
  assert.equal(result.emiNo, undefined);
});

test('Apps Script appends and reuses Vehicle ID without touching existing columns', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync('google-apps-script/Code.gs', 'utf8'), context);
  let headers = Array.from({ length: 14 }, (_, i) => `Column ${i + 1}`);
  const writes = [];
  const sheet = {
    getLastColumn: () => headers.length, getMaxColumns: () => 26,
    getRange: (r, c) => ({
      getValues: () => [headers],
      setValue: value => { writes.push({ r, c, value }); if (r === 6) headers[c - 1] = value; },
    }),
  };
  context.writeEmiVehicleReference(sheet, 6, 7, { 'Vehicle ID': 'CAR-0008' });
  assert.deepEqual(writes, [{ r: 6, c: 15, value: 'Vehicle ID' }, { r: 7, c: 15, value: 'CAR-0008' }]);
  writes.length = 0;
  context.writeEmiVehicleReference(sheet, 6, 8, { 'Vehicle ID': 'CAR-0009' });
  assert.deepEqual(writes, [{ r: 8, c: 15, value: 'CAR-0009' }]);
  writes.length = 0;
  context.writeEmiVehicleReference(sheet, 6, 8, {});
  assert.equal(writes.length, 0);
});

test('save → purchase refresh → EMI merge restores fields and next EMI date', async () => {
  const memory = new Map([['cms_seeded_v11', 'true']]);
  const posts = [];
  let remote = {};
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
    return module;
  }
  const module = await load('src/store/dataStore.js');
  await module.evaluate();
  const store = module.namespace;
  const original = { ...car, carName: 'Test', registrationNo: 'TEST-08', emiNo: 'EMI-0001', hypothecationBank: 'Test Bank', emiAmount: 10000, emiStartDate: '2099-12-02', lastEmiDate: '2102-12-02' };
  await store.addCar(original);
  const payload = posts.find(p => p.sheetName === 'EMI On Vehicle');
  assert.equal(payload.data['Vehicle ID'], 'CAR-0008');
  assert.equal(payload.keyValue, 'EMI-0001');
  remote = { 'Purchase Car Details': [store.mapCarToSheet(original)], 'EMI On Vehicle': [payload.data] };
  memory.set('cms_cars', '[]'); // Fresh browser has no cached EMI association.
  assert.equal(await store.syncAllFromSheets(), true);
  const [result] = await store.getCars();
  assert.equal(result.hypothecationBank, 'Test Bank');
  assert.equal(result.emiAmount, 10000);
  assert.equal(result.emiNo, 'EMI-0001');
  const dates = cache.get(path.resolve('src/utils/dateUtils.js')).namespace;
  assert.ok(dates.calcEmiDetails(result).nextEmiDate);
  // Existing deployed scripts still return legacy rows without Vehicle ID.
  remote['EMI On Vehicle'] = [{ ...row }];
  memory.set('cms_cars', '[]');
  await store.syncAllFromSheets();
  const [legacy] = await store.getCars();
  assert.equal(legacy.emiNo, 'EMI-0001');
  assert.equal(legacy.emiStartDate, '2026-12-02');
});
