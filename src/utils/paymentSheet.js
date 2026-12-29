// Converts payments between the app's records and the "Payment" Google Sheet.
// The sheet has human headers (Unique Number, To Payment, Payment Status ...) plus extra camelCase
// columns the script appends (id, paymentNo, sourceType ...). Both are read and written here so a
// record survives a sheet round-trip unchanged.
import { emiPaymentReference, normalizePaymentStatus } from './emiWorkflow.js';
import { isChallanPayment } from './challanWorkflow.js';

const norm = value => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

const read = (row, ...names) => {
  for (const name of names) {
    const exact = row[name];
    if (exact !== undefined && exact !== null && String(exact).trim() !== '') return String(exact).trim();
    const key = Object.keys(row).find(k => norm(k) === norm(name));
    const value = key === undefined ? undefined : row[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return String(value).trim();
  }
  return '';
};

const isEmi = p => p.sourceType === 'EMI';

// One key per real payment: repairs by repair number (their id differs between devices), EMI by id.
export const paymentKey = p => {
  if (isChallanPayment(p) && p.challanNo) return `C:${p.vehicleId || ''}:${p.challanNo}`;
  if (p.repairNo && !isEmi(p)) return `R:${p.repairNo}`;
  const reference = isEmi(p) ? emiPaymentReference(p) : '';
  return /^EMI-\d+-\d+$/i.test(reference) ? `E:${reference.toUpperCase()}` : `I:${p.id || p.paymentNo || ''}`;
};

export const mapSheetRowToPayment = (row) => {
  if (!row || typeof row !== 'object') return null;
  const record = {};
  // camelCase columns written by the app come back as-is
  for (const [k, v] of Object.entries(row)) {
    if (/^[a-z][A-Za-z0-9]*$/.test(k) && v !== '' && v !== null && v !== undefined) record[k] = v;
  }
  delete record._row;
  const unique = read(row, 'Unique Number');
  const sourceType = record.sourceType || (/^EMI-/i.test(unique) ? 'EMI' : record.challanNo || /^CH-/i.test(unique) ? 'Challan' : '');
  const installmentRef = sourceType === 'EMI' ? emiPaymentReference({ ...record, uniqueNo: unique }) : '';
  const installment = /^(EMI-\d+)-(\d+)$/i.exec(installmentRef);
  const paymentStatus = normalizePaymentStatus(read(row, 'Payment Status', 'paymentStatus'));
  const mapped = {
    ...record,
    sourceType,
    repairNo: record.repairNo || (/^REP-/i.test(unique) ? unique : ''),
    emiNo: record.emiNo || (sourceType === 'EMI' ? installment?.[1] || unique : ''),
    vehicleId: read(row, 'Vehicle Id', 'vehicleId'),
    firmName: read(row, 'Firm Name', 'firmName'),
    vehicleName: read(row, 'Vehicle Name', 'vehicleName'),
    billAmount: read(row, 'Bill Amount', 'billAmount'),
    billImage: read(row, 'Bill Image', 'billImage'),
    paymentStatus,
    paymentDate: read(row, 'Date Of payment', 'paymentDate') || (paymentStatus === 'Payment Completed' ? read(row, 'Actual', 'paidAt') : ''),
    vehiclePayNo: read(row, 'Vehicle Pay Number', 'vehiclePayNo'),
  };
  if (installment) {
    mapped.paymentNo = installmentRef;
    mapped.installmentNo = Number(installment[2]);
    mapped.id = record.id || `pay_${installmentRef}`;
  }
  if (isChallanPayment(mapped)) {
    mapped.challanNo = record.challanNo || unique;
    mapped.paymentNo = record.paymentNo || mapped.challanNo;
    mapped.id = record.id || `pay_challan_${mapped.challanNo}`;
  }
  const toPayment = read(row, 'To Payment');
  if (toPayment) {
    if (sourceType === 'EMI') mapped.hypothecationBank = mapped.hypothecationBank || toPayment;
    else mapped.garageName = mapped.garageName || toPayment;
  }
  if (!mapped.sourceType) delete mapped.sourceType;
  return (mapped.id || mapped.repairNo) ? mapped : null;
};

export const mapPaymentToSheet = (payment, cars = [], vehiclePayNo = '') => {
  const car = cars.find(c => c.vehicleId === payment.vehicleId) || {};
  const emi = isEmi(payment);
  return {
    ...payment,
    'Timestamp': payment.timestamp || payment.createdAt || '',
    'Vehicle Pay Number': payment.vehiclePayNo || vehiclePayNo || '',
    'Unique Number': emi ? emiPaymentReference(payment) : (payment.challanNo || payment.repairNo || ''),
    'Vehicle Id': payment.vehicleId || '',
    'Firm Name': payment.firmName || car.firmName || '',
    'To Payment': emi ? (payment.hypothecationBank || car.hypothecationBank || '') : (payment.garageName || ''),
    'Vehicle Name': payment.vehicleName || payment.carName || car.carName || '',
    'Date Of payment': payment.paymentDate || '',
    'Bill Amount': payment.billAmount || '',
    'Bill Image': typeof payment.billImage === 'object' ? (payment.billImage?.url || '') : (payment.billImage || ''),
    'Payment Status': normalizePaymentStatus(payment.paymentStatus) || 'Payment Pending',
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

// Only backfill rows acknowledged by the sheet. Send the number alone, preserving
// payment status, amount, dates, formulas and the existing row identity.
export const vehiclePayNumberUpdates = (sheetRows, payments) => {
  const updates = [];
  const saved = new Map(payments.map(payment => [paymentKey(payment), payment]));
  for (const row of sheetRows) {
    if (read(row, 'Vehicle Pay Number')) continue;
    const mapped = mapSheetRowToPayment(row);
    if (!mapped) continue;
    const payment = saved.get(paymentKey(mapped));
    const number = payment?.vehiclePayNo;
    if (!number) continue;
    const field = ['id', 'paymentNo', 'repairNo', 'Unique Number'].find(field => read(row, field));
    if (!field) continue;
    const value = read(row, field);
    // A loan number is shared by many installments and must never identify a row.
    if (field === 'Unique Number' && /^EMI-\d+$/i.test(value)) continue;
    updates.push({ action: 'update', sheetName: 'Payment', keyField: field, keyValue: value, data: { 'Vehicle Pay Number': number } });
  }
  return updates;
};
