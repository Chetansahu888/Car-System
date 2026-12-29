// Converts payments between the app's records and the "Payment" Google Sheet.
// The sheet has human headers (Unique Number, To Payment, Payment Status ...) plus extra camelCase
// columns the script appends (id, paymentNo, sourceType ...). Both are read and written here so a
// record survives a sheet round-trip unchanged.

const norm = value => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

const read = (row, ...names) => {
  for (const name of names) {
    const key = Object.keys(row).find(k => norm(k) === norm(name));
    const value = key === undefined ? undefined : row[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return String(value).trim();
  }
  return '';
};

const isEmi = p => p.sourceType === 'EMI';

// One key per real payment: repairs by repair number (their id differs between devices), EMI by id.
export const paymentKey = p => (p.repairNo && !isEmi(p) ? `R:${p.repairNo}` : `I:${p.id || p.paymentNo || ''}`);

export const mapSheetRowToPayment = (row) => {
  if (!row || typeof row !== 'object') return null;
  const record = {};
  // camelCase columns written by the app come back as-is
  for (const [k, v] of Object.entries(row)) {
    if (/^[a-z][A-Za-z0-9]*$/.test(k) && v !== '' && v !== null && v !== undefined) record[k] = v;
  }
  delete record._row;
  const unique = read(row, 'Unique Number');
  const sourceType = record.sourceType || (/^EMI-/i.test(unique) ? 'EMI' : '');
  const mapped = {
    ...record,
    sourceType,
    repairNo: record.repairNo || (/^REP-/i.test(unique) ? unique : ''),
    emiNo: record.emiNo || (sourceType === 'EMI' ? unique : ''),
    vehicleId: read(row, 'Vehicle Id', 'vehicleId'),
    firmName: read(row, 'Firm Name', 'firmName'),
    vehicleName: read(row, 'Vehicle Name', 'vehicleName'),
    billAmount: read(row, 'Bill Amount', 'billAmount'),
    billImage: read(row, 'Bill Image', 'billImage'),
    paymentStatus: read(row, 'Payment Status', 'paymentStatus'),
    paymentDate: read(row, 'Date Of payment', 'paymentDate'),
  };
  const toPayment = read(row, 'To Payment');
  if (toPayment) {
    if (sourceType === 'EMI') mapped.hypothecationBank = mapped.hypothecationBank || toPayment;
    else mapped.garageName = mapped.garageName || toPayment;
  }
  if (!mapped.sourceType) delete mapped.sourceType;
  return (mapped.id || mapped.repairNo) ? mapped : null;
};

export const mapPaymentToSheet = (payment, cars = []) => {
  const car = cars.find(c => c.vehicleId === payment.vehicleId) || {};
  const emi = isEmi(payment);
  return {
    ...payment,
    'Unique Number': emi ? (payment.emiNo || car.emiNo || '') : (payment.repairNo || ''),
    'Vehicle Id': payment.vehicleId || '',
    'Firm Name': payment.firmName || car.firmName || '',
    'To Payment': emi ? (payment.hypothecationBank || car.hypothecationBank || '') : (payment.garageName || ''),
    'Vehicle Name': payment.vehicleName || payment.carName || car.carName || '',
    'Date Of payment': payment.paymentDate || '',
    'Bill Amount': payment.billAmount || '',
    'Bill Image': typeof payment.billImage === 'object' ? (payment.billImage?.url || '') : (payment.billImage || ''),
    'Payment Status': payment.paymentStatus || 'Payment Pending',
  };
};

// Merges Payment-sheet rows into the local list; the sheet wins for status/date.
export const mergeSheetPayments = (payments, sheetRows) => {
  const byKey = new Map(payments.map(p => [paymentKey(p), p]));
  for (const row of sheetRows) {
    const p = mapSheetRowToPayment(row);
    if (!p) continue;
    const key = paymentKey(p);
    const local = byKey.get(key) || {};
    const merged = { ...local };
    for (const [k, v] of Object.entries(p)) if (v !== '' && v !== undefined) merged[k] = v;
    if (local.id) merged.id = local.id; // keep one stable id per payment
    if (!merged.paymentStatus) merged.paymentStatus = 'Payment Pending';
    byKey.set(key, merged);
  }
  return [...byKey.values()];
};
