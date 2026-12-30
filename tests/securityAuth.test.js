import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const loadStoreModule = async () => {
  const memory = new Map();
  const context = vm.createContext({
    console, URL, Date, setTimeout, clearTimeout,
    localStorage: {
      getItem: (k) => memory.get(k) ?? null,
      setItem: (k, v) => memory.set(k, String(v)),
      removeItem: (k) => memory.delete(k),
    },
    fetch: async () => ({ text: async () => '{}', json: async () => ({ status: 'success', data: {} }) }),
  });
  const cache = new Map();
  const load = (file) => {
    const abs = path.resolve(file);
    if (!cache.has(abs)) {
      cache.set(abs, new vm.SourceTextModule(fs.readFileSync(abs, 'utf8'), {
        context,
        identifier: abs,
        initializeImportMeta: (meta) => { meta.env = {}; },
      }));
    }
    return cache.get(abs);
  };
  const entry = load('src/store/dataStore.js');
  await entry.link(async (spec, ref) => {
    if (spec.startsWith('.')) {
      const resolved = path.resolve(path.dirname(ref.identifier), spec);
      return load(fs.existsSync(resolved) ? resolved : `${resolved}.js`);
    }
    const actual = await import(spec);
    return new vm.SyntheticModule(Object.keys(actual), function () {
      for (const k of Object.keys(actual)) this.setExport(k, actual[k]);
    }, { context });
  });
  await entry.evaluate();
  return entry.namespace;
};

const createFakeSheet = (name, rows = []) => {
  const data = rows.map(r => [...r]);
  return {
    data,
    getName: () => name,
    getLastRow: () => data.length,
    getLastColumn: () => Math.max(0, ...data.map(r => r.length)),
    getMaxRows: () => Math.max(50, data.length),
    getMaxColumns: () => Math.max(25, ...data.map(r => r.length)),
    insertRowsAfter: () => {},
    clear: () => { data.length = 0; },
    setFrozenRows: () => {},
    appendRow: (row) => { data.push([...row]); },
    deleteRow: (rowIndex) => { data.splice(rowIndex - 1, 1); },
    getRange: (row, col, numRows = 1, numCols = 1) => ({
      getValues: () => Array.from({ length: numRows }, (_, r) =>
        Array.from({ length: numCols }, (_, c) => data[row - 1 + r]?.[col - 1 + c] ?? '')
      ),
      getValue: () => data[row - 1]?.[col - 1] ?? '',
      setValues: (vals) => {
        for (let r = 0; r < vals.length; r++) {
          while (data.length < row + r) data.push([]);
          for (let c = 0; c < vals[r].length; c++) {
            data[row - 1 + r][col - 1 + c] = vals[r][c];
          }
        }
      },
      setValue: (val) => {
        while (data.length < row) data.push([]);
        data[row - 1][col - 1] = val;
      },
      setFontWeight: function () { return this; },
      setBackground: function () { return this; },
      setFontColor: function () { return this; },
      setHorizontalAlignment: function () { return this; },
      setFontSize: function () { return this; },
      setVerticalAlignment: function () { return this; },
    }),
    getDataRange: function () {
      return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn()));
    },
  };
};

const setupAppsScript = () => {
  const loginRows = [
    ['Timestamp', 'Name', 'User', 'Password', 'Role', 'Department', 'Dashboard', 'Purchase Car', 'Payment'],
    ['1/1/2026 10:00:00', 'Boss Admin', 'boss@example.com', 'S3cr3tAdmin!', 'Admin', 'Management', 'Full', 'Full', 'Full'],
    ['1/2/2026 10:00:00', 'Staff User', 'staff@example.com', 'StaffPass#99', 'User', 'Operations', 'Full', 'View', 'None'],
  ];
  const carRows = [
    ['Timestamp', 'Vehicle ID', 'Car Name'],
    ['1/1/2026 10:00:00', 'CAR-0001', 'Demo Car'],
  ];
  const loginSheet = createFakeSheet('Login Page', loginRows);
  const carSheet = createFakeSheet('Purchase Car Details', carRows);
  const sheets = [loginSheet, carSheet];

  const props = new Map();
  let uuidCounter = 0;
  const context = vm.createContext({
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getName: () => 'Test Fleet',
        getSheets: () => sheets,
        getSheetByName: (name) => sheets.find(s => s.getName() === name) || null,
        insertSheet: (name) => {
          const s = createFakeSheet(name);
          sheets.push(s);
          return s;
        },
      }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => props.get(k) ?? null,
        setProperty: (k, v) => props.set(k, String(v)),
        deleteProperty: (k) => props.delete(k),
        getProperties: () => Object.fromEntries(props.entries()),
      }),
    },
    Utilities: {
      getUuid: () => `uuid-${++uuidCounter}`,
      formatDate: () => '12/30/2026 12:00:00',
    },
    Session: { getScriptTimeZone: () => 'Asia/Kolkata' },
  });

  vm.runInContext(fs.readFileSync('google-apps-script/Code.gs', 'utf8'), context);
  context.createJsonResponse = (v) => v;
  context.formatCustomTimestamp = () => '12/30/2026 12:00:00';
  return { context, loginSheet };
};

test('doGet NEVER leaks Login Page emails or passwords', () => {
  const { context } = setupAppsScript();

  const all = context.doGet({ parameter: { action: 'get_all' } });
  assert.equal(all.status, 'success');
  assert.equal(Object.keys(all.data).some(k => /login/i.test(k)), false);
  assert.equal(JSON.stringify(all).includes('S3cr3tAdmin!'), false);
  assert.equal(JSON.stringify(all).includes('StaffPass#99'), false);
  assert.equal(all.data['Purchase Car Details'].length, 1);

  const direct = context.doGet({ parameter: { sheet: 'Login Page' } });
  assert.equal(direct.status, 'error');
  assert.equal(JSON.stringify(direct).includes('S3cr3tAdmin!'), false);

  const ping = context.doGet({ parameter: { action: 'ping' } });
  assert.equal(ping.availableSheets.some(s => /login/i.test(s)), false);
});

test('server-side login verifies password, strips password from response, and issues revocable token', () => {
  const { context } = setupAppsScript();
  const post = (body) => context.doPost({ postData: { contents: JSON.stringify(body) } });

  assert.equal(post({ action: 'login', email: 'boss@example.com', password: 'wrong' }).status, 'error');
  assert.equal(post({ action: 'login', email: 'boss@example.com', password: '' }).status, 'error');
  assert.equal(post({ action: 'login', email: 'unknown@example.com', password: 'x' }).status, 'error');

  const ok = post({ action: 'login', email: 'BOSS@example.com', password: 'S3cr3tAdmin!' });
  assert.equal(ok.status, 'success');
  assert.equal(ok.user.email, 'boss@example.com');
  assert.equal(ok.user.role, 'admin');
  assert.equal('password' in ok.user, false);
  assert.equal(ok.user.hasPassword, true);
  assert.ok(ok.token);

  const me = post({ action: 'get_me', token: ok.token });
  assert.equal(me.status, 'success');
  assert.equal('password' in me.user, false);

  post({ action: 'logout', token: ok.token });
  assert.equal(post({ action: 'get_me', token: ok.token }).status, 'unauthorized');
});

test('admin-only user management rejects unauthenticated & staff tokens and preserves blank passwords', () => {
  const { context, loginSheet } = setupAppsScript();
  const post = (body) => context.doPost({ postData: { contents: JSON.stringify(body) } });

  // Unauthenticated generic Login Page write is blocked
  assert.equal(post({ action: 'update', sheetName: 'Login Page', keyField: 'User', keyValue: 'boss@example.com', data: { Password: 'hacked' } }).status, 'unauthorized');
  assert.equal(post({ action: 'get_users' }).status, 'unauthorized');

  // Staff cannot access user management
  const staffLogin = post({ action: 'login', email: 'staff@example.com', password: 'StaffPass#99' });
  assert.equal(post({ action: 'get_users', token: staffLogin.token }).status, 'unauthorized');
  assert.equal(post({ action: 'add_user', token: staffLogin.token, data: { User: 'x@example.com', Password: 'pw' } }).status, 'unauthorized');

  // Admin can list users without passwords
  const adminLogin = post({ action: 'login', email: 'boss@example.com', password: 'S3cr3tAdmin!' });
  const list = post({ action: 'get_users', token: adminLogin.token });
  assert.equal(list.status, 'success');
  assert.equal(list.users.length, 2);
  assert.equal(JSON.stringify(list).includes('S3cr3tAdmin!'), false);
  assert.equal(JSON.stringify(list).includes('StaffPass#99'), false);

  // Add rejects blank password
  assert.equal(post({ action: 'add_user', token: adminLogin.token, data: { Name: 'NoPass', User: 'np@example.com' } }).status, 'error');

  // Update with blank password preserves existing password in sheet
  const upd = post({
    action: 'update_user',
    token: adminLogin.token,
    keyValue: 'staff@example.com',
    data: { Name: 'Staff Updated', User: 'staff@example.com', Department: 'Logistics', Password: '' },
  });
  assert.equal(upd.status, 'success');
  assert.equal(upd.user.name, 'Staff Updated');
  assert.equal('password' in upd.user, false);
  assert.equal(loginSheet.data[2][3], 'StaffPass#99');

  // Admin cannot delete self or last remaining admin
  assert.equal(post({ action: 'delete_user', token: adminLogin.token, keyValue: 'boss@example.com' }).status, 'error');

  // Admin can add & delete a user
  const added = post({
    action: 'add_user',
    token: adminLogin.token,
    data: { Name: 'Temp', User: 'temp@example.com', Password: 'TempUser#1', Role: 'User', Department: 'IT' },
  });
  assert.equal(added.status, 'success');
  assert.equal('password' in added.user, false);
  assert.equal(post({ action: 'delete_user', token: adminLogin.token, keyValue: 'temp@example.com' }).status, 'success');
});

test('client mappers never emit or fabricate plaintext passwords', async () => {
  const { mapSheetRowToUser, mapUserToSheet } = await loadStoreModule();
  const mapped = mapSheetRowToUser({ Name: 'Test', User: 'test@example.com', Password: 'Secret!' }, 0);
  assert.equal('password' in mapped, false);
  assert.equal(mapped.hasPassword, true);

  const blankPass = mapSheetRowToUser({ Name: 'NoPw', User: 'nopw@example.com' }, 1);
  assert.equal('password' in blankPass, false);
  assert.equal(blankPass.hasPassword, false);

  const toSheetWithoutPw = mapUserToSheet({ name: 'Test', email: 'test@example.com', password: '' });
  assert.equal('Password' in toSheetWithoutPw, false);

  const toSheetWithPw = mapUserToSheet({ name: 'Test', email: 'test@example.com', password: 'NewPassword123' });
  assert.equal(toSheetWithPw.Password, 'NewPassword123');
});
