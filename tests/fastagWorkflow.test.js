import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  FASTAG_COLUMN_ORDER,
  mapFastagToSheet,
  mapSheetRowToFastag,
  selectLatestFastags,
  computeFastagDelayDays,
  getFastagExpiryState,
  mergeFastagSheetRecords,
  isFastagRenewed,
} from '../src/utils/fastagSheet.js';

const createFakeSheet = (name = 'Fastag', initialRows = []) => {
  const data = initialRows.map(r => [...r]);
  const formulas = initialRows.map(r => r.map(() => ''));
  const formats = initialRows.map(r => r.map(() => ''));
  let maxCols = Math.max(26, ...data.map(r => r.length));
  let maxRows = Math.max(50, data.length);

  const ensureSize = (r, c) => {
    while (data.length < r) {
      data.push([]);
      formulas.push([]);
      formats.push([]);
    }
    if (r > maxRows) maxRows = r;
    if (c > maxCols) maxCols = c;
  };

  return {
    data,
    formulas,
    formats,
    getName: () => name,
    getLastRow: () => {
      for (let r = data.length - 1; r >= 0; r--) {
        if ((data[r] || []).some(v => v !== '' && v !== null && v !== undefined)
          || (formulas[r] || []).some(f => f !== '')) {
          return r + 1;
        }
      }
      return 0;
    },
    getLastColumn: () => {
      let max = 0;
      for (let r = 0; r < data.length; r++) {
        for (let c = (data[r] || []).length - 1; c >= 0; c--) {
          if ((data[r][c] !== '' && data[r][c] !== null && data[r][c] !== undefined) || (formulas[r] && formulas[r][c])) {
            if (c + 1 > max) max = c + 1;
            break;
          }
        }
      }
      return max;
    },
    getMaxColumns: () => maxCols,
    getMaxRows: () => maxRows,
    insertColumnsAfter: (_col, count) => { maxCols += count; },
    insertRowsAfter: (_row, count) => { maxRows += count; },
    deleteRow: (rowIndex) => {
      data.splice(rowIndex - 1, 1);
      formulas.splice(rowIndex - 1, 1);
      formats.splice(rowIndex - 1, 1);
    },
    getRange: (row, col, numRows = 1, numCols = 1) => ({
      getValues: () => Array.from({ length: numRows }, (_, r) =>
        Array.from({ length: numCols }, (_, c) => data[row - 1 + r]?.[col - 1 + c] ?? '')
      ),
      getValue: () => data[row - 1]?.[col - 1] ?? '',
      getFormulas: () => Array.from({ length: numRows }, (_, r) =>
        Array.from({ length: numCols }, (_, c) => formulas[row - 1 + r]?.[col - 1 + c] ?? '')
      ),
      getFormula: () => formulas[row - 1]?.[col - 1] ?? '',
      setValues: (vals) => {
        ensureSize(row + numRows - 1, col + numCols - 1);
        for (let r = 0; r < vals.length; r++) {
          for (let c = 0; c < vals[r].length; c++) {
            data[row - 1 + r][col - 1 + c] = vals[r][c];
          }
        }
      },
      setValue: (val) => {
        ensureSize(row, col);
        data[row - 1][col - 1] = val;
      },
      setFormula: (f) => {
        ensureSize(row, col);
        formulas[row - 1][col - 1] = f;
        data[row - 1][col - 1] = f;
      },
      setNumberFormat: (fmt) => {
        ensureSize(row, col);
        formats[row - 1][col - 1] = fmt;
      },
      setFontWeight: () => {},
      setBackground: () => {},
      setFontColor: () => {},
      clearContent: () => {
        if (data[row - 1]) data[row - 1][col - 1] = '';
      },
    }),
    getDataRange: function () {
      const lr = Math.max(this.getLastRow(), 1);
      const lc = Math.max(this.getLastColumn(), 1);
      return this.getRange(1, 1, lr, lc);
    },
  };
};

const loadAppsScript = (sheets) => {
  const ss = {
    getName: () => 'Test Spreadsheet',
    getSheetByName: (name) => sheets.find(s => s.getName() === name) || null,
    getSheets: () => sheets,
    insertSheet: (name) => {
      const s = createFakeSheet(name);
      sheets.push(s);
      return s;
    },
  };
  const context = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    Session: { getScriptTimeZone: () => 'Asia/Kolkata' },
    Utilities: { formatDate: () => '12/29/2027 18:10:00' },
  });
  vm.runInContext(fs.readFileSync('google-apps-script/Code.gs', 'utf8'), context);
  context.createJsonResponse = v => v;
  context.formatCustomTimestamp = () => '12/29/2026 18:06:38';
  return context;
};

const sampleFastag = {
  vehicleId: 'CAR-0002',
  carName: 'ASHOK LEYLAND',
  firmName: 'PMMPL',
  registrationNo: 'CG - 04 - NT - 2527',
  fuelType: 'Diesel',
  owner: 'M/S PASSARY MINERALS MADHYA PVT. LTD',
  tagId: '34161FA47726045',
  bankName: 'ICICI Bank Fastag',
  linkedMobile: '9876543210',
  vehicleClass: 'VC4 - Car / Jeep / Van',
  walletId: 'WLT-CG-04-NT-2527',
  balance: '500',
  lowBalanceLimit: '200',
  fastagStatus: 'Active',
  activationDate: '2026-12-29',
  expiryDate: '2027-12-29',
  documentUrl: 'https://drive.google.com/file/d/abc/view',
  remarks: 'Initial setup',
};

test('blank Fastag sheet gets Row 6 headers and Planned=Expiry Date with blank Actual', () => {
  const sheet = createFakeSheet('Fastag');
  const ctx = loadAppsScript([sheet]);

  const res = ctx.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'add',
        sheetName: 'Fastag Details', // legacy caller name resolves to existing "Fastag" tab
        data: mapFastagToSheet(sampleFastag),
      }),
    },
  });

  assert.equal(res.status, 'success');
  assert.equal(res.action, 'added');
  assert.equal(res.row, 7);

  // Row 6 headers match exact Add Fastag modal + Planned/Actual/Delay order
  const headers = sheet.data[5].slice(0, FASTAG_COLUMN_ORDER.length);
  assert.deepEqual(headers, FASTAG_COLUMN_ORDER);

  const plannedCol = headers.indexOf('Planned');
  const actualCol = headers.indexOf('Actual');
  const delayCol = headers.indexOf('Delay');
  const expiryCol = headers.indexOf('Expiry Date');

  assert.equal(Object.prototype.toString.call(sheet.data[6][expiryCol]), '[object Date]');
  assert.equal(Object.prototype.toString.call(sheet.data[6][plannedCol]), '[object Date]');
  assert.equal(sheet.data[6][plannedCol].getFullYear(), 2027);
  assert.equal(sheet.data[6][plannedCol].getMonth(), 11);
  assert.equal(sheet.data[6][plannedCol].getDate(), 29);
  assert.equal(sheet.data[6][actualCol] ?? '', '');
  assert.match(sheet.formulas[6][delayCol], /^=IF\(OR\(ISBLANK\(T7\),ISBLANK\(U7\)\),"",INT\(U7\)-INT\(T7\)\)$/);
});

test('quick balance edit updates open Fastag row without filling Actual or duplicating rows', () => {
  const sheet = createFakeSheet('Fastag');
  const ctx = loadAppsScript([sheet]);

  ctx.doPost({
    postData: {
      contents: JSON.stringify({ action: 'add', sheetName: 'Fastag', data: mapFastagToSheet(sampleFastag) }),
    },
  });
  const res = ctx.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'update',
        sheetName: 'Fastag',
        keyField: 'Vehicle ID',
        keyValue: 'CAR-0002',
        data: mapFastagToSheet({ ...sampleFastag, balance: '1250', expiryDate: '2028-01-15' }),
      }),
    },
  });

  assert.equal(res.status, 'success');
  assert.equal(res.action, 'updated');
  assert.equal(res.row, 7);
  assert.equal(sheet.getLastRow(), 7);

  const headers = sheet.data[5];
  assert.equal(sheet.data[6][headers.indexOf('Current Balance')], '1250');
  assert.equal(sheet.data[6][headers.indexOf('Planned')].getFullYear(), 2028);
  assert.equal(sheet.data[6][headers.indexOf('Planned')].getMonth(), 0);
  assert.equal(sheet.data[6][headers.indexOf('Planned')].getDate(), 15);
  assert.equal(sheet.data[6][headers.indexOf('Actual')] ?? '', '');
});

test('renew_fastag records Actual on old Planned expiry row and creates next Planned cycle row', () => {
  const sheet = createFakeSheet('Fastag');
  const ctx = loadAppsScript([sheet]);

  ctx.doPost({
    postData: {
      contents: JSON.stringify({ action: 'add', sheetName: 'Fastag', data: mapFastagToSheet(sampleFastag) }),
    },
  });

  const renewRes = ctx.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'renew_fastag',
        sheetName: 'Fastag',
        keyField: 'Vehicle ID',
        keyValue: 'CAR-0002',
        data: {
          ...mapFastagToSheet({ ...sampleFastag, balance: '1500', remarks: 'Renewed yearly' }),
          'Actual': '12/31/2027 14:25:30',
          'New Expiry Date': '2028-12-29',
          'New Timestamp': '12/31/2027 14:25:30',
        },
      }),
    },
  });

  assert.equal(renewRes.status, 'success');
  assert.equal(renewRes.action, 'renewed');
  assert.equal(renewRes.renewedRow, 7);
  assert.equal(renewRes.nextRow, 8);

  const headers = sheet.data[5];
  const plannedCol = headers.indexOf('Planned');
  const actualCol = headers.indexOf('Actual');
  const delayCol = headers.indexOf('Delay');

  // Row 7 keeps old Planned = 2027-12-29 and gets exact Actual datetime 12/31/2027 14:25:30
  assert.equal(sheet.data[6][plannedCol].getFullYear(), 2027);
  const actualDt = sheet.data[6][actualCol];
  assert.equal(Object.prototype.toString.call(actualDt), '[object Date]');
  assert.equal(actualDt.getFullYear(), 2027);
  assert.equal(actualDt.getMonth(), 11);
  assert.equal(actualDt.getDate(), 31);
  assert.equal(actualDt.getHours(), 14);
  assert.equal(actualDt.getMinutes(), 25);
  assert.equal(actualDt.getSeconds(), 30);
  assert.equal(sheet.formats[6][actualCol], 'M/d/yyyy HH:mm:ss');
  assert.match(sheet.formulas[6][delayCol], /INT\(U7\)-INT\(T7\)/);

  // Row 8 is the new active cycle with Planned = 2028-12-29 and blank Actual
  assert.equal(sheet.data[7][plannedCol].getFullYear(), 2028);
  assert.equal(sheet.data[7][headers.indexOf('Expiry Date')].getFullYear(), 2028);
  assert.equal(sheet.data[7][headers.indexOf('Current Balance')], '1500');
  assert.equal(sheet.data[7][actualCol] ?? '', '');
  assert.match(sheet.formulas[7][delayCol], /INT\(U8\)-INT\(T8\)/);
});

test('selectLatestFastags prefers open cycle over renewed history and preserves delay/expiry state', () => {
  const row1 = mapSheetRowToFastag({
    _row: 7,
    'Vehicle ID': 'CAR-0002',
    'Reg. No.': 'CG - 04 - NT - 2527',
    'Fastag Tag ID / RFID EPC No.': '34161FA47726045',
    'Expiry Date': '2027-12-29',
    'Planned': '2027-12-29',
    'Actual': '12/31/2027 14:25:30',
  }, 0);
  const row2 = mapSheetRowToFastag({
    _row: 8,
    'Vehicle ID': 'CAR-0002',
    'Reg. No.': 'CG - 04 - NT - 2527',
    'Fastag Tag ID / RFID EPC No.': '34161FA47726045',
    'Expiry Date': '2028-12-29',
    'Planned': '2028-12-29',
    'Actual': '',
  }, 1);

  assert.equal(isFastagRenewed(row1), true);
  assert.equal(row1.delay, 2);
  assert.equal(isFastagRenewed(row2), false);

  const latest = selectLatestFastags([row1, row2]);
  assert.equal(latest.length, 1);
  assert.equal(latest[0].expiryDate, '2028-12-29');
  assert.equal(latest[0].actualDate, '');

  assert.equal(computeFastagDelayDays('2027-12-29', '2027-12-27'), -2);
  assert.equal(computeFastagDelayDays('2027-12-29', '2027-12-29'), 0);
  assert.equal(getFastagExpiryState(row2, new Date(2028, 11, 20)).state, 'due_soon');
  assert.equal(getFastagExpiryState(row2, new Date(2029, 0, 2)).state, 'expired');
});

test('mergeFastagSheetRecords keeps pending renewal until sheet acknowledges Actual', () => {
  const local = [
    {
      ...sampleFastag,
      id: 'local_1',
      plannedDate: '2027-12-29',
      actualDate: '12/31/2027 14:25:30',
      _pendingSheetWrite: true,
    },
  ];
  const staleRemote = [
    mapSheetRowToFastag({
      _row: 7,
      ...mapFastagToSheet({ ...sampleFastag, plannedDate: '2027-12-29', actualDate: '' }),
    }, 0),
  ];

  const merged = mergeFastagSheetRecords(local, staleRemote);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].actualDate, '12/31/2027 14:25:30');
});

test('existing user formulas in Planned and Delay are never overwritten', () => {
  const sheet = createFakeSheet('Fastag');
  const ctx = loadAppsScript([sheet]);
  ctx.doPost({
    postData: {
      contents: JSON.stringify({ action: 'add', sheetName: 'Fastag', data: mapFastagToSheet(sampleFastag) }),
    },
  });

  const headers = sheet.data[5];
  const plannedCol = headers.indexOf('Planned') + 1;
  const delayCol = headers.indexOf('Delay') + 1;
  sheet.getRange(7, plannedCol).setFormula('=EDATE(P7,12)');
  sheet.getRange(7, delayCol).setFormula('=IF(U7="","",U7-T7)');

  ctx.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'update',
        sheetName: 'Fastag',
        keyField: 'Vehicle ID',
        keyValue: 'CAR-0002',
        data: mapFastagToSheet({ ...sampleFastag, balance: '999', expiryDate: '2030-01-01' }),
      }),
    },
  });

  assert.equal(sheet.formulas[6][plannedCol - 1], '=EDATE(P7,12)');
  assert.equal(sheet.formulas[6][delayCol - 1], '=IF(U7="","",U7-T7)');
});
