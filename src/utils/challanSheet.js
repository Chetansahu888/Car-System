import { createTimestamp, toInputDate, parseAnyDate } from './dateUtils.js';
import { normalizePaymentStatus } from './emiWorkflow.js';
import { isChallanSubmitted } from './challanWorkflow.js';

const fileUrl = file => typeof file === 'string' ? file : file?.url || '';
export const challanPaymentStatus = value => {
  const status = normalizePaymentStatus(value);
  return status === 'Payment Completed' ? 'Paid' : status === 'Payment Pending' || status.toLowerCase() === 'done' || !status ? 'Pending' : status;
};

export const mapChallanToSheet = ch => ({
  'Timestamps': ch.timestamp || ch.createdAt || createTimestamp(),
  'Challan No': ch.challanNo || '',
  'Vehicle ID': ch.vehicleId || '',
  'Car Name': ch.carName || '',
  'Firm Name': ch.firmName || '',
  'Reg. No.': ch.registrationNo || '',
  'Fuel': ch.fuelType || '',
  'Date of Challan': ch.dateOfChallan || '',
  'Owner': ch.owner || '',
  'Reason of Challan': ch.reasonOfChallan || '',
  'Who is Driver': ch.driverName || '',
  'Driver Mobile': ch.driverMobile || '',
  'Location / Authority': ch.location || '',
  'Challan Status': isChallanSubmitted(ch) ? 'Completed' : 'Pending',
  'Remarks': ch.remarks || '',
  'Actual': isChallanSubmitted(ch) ? ch.actualDate || '' : '',
  'Challan Copy': fileUrl(ch.documentUrl),
  'Amount': ch.challanAmount ?? '',
  'Payment Status': challanPaymentStatus(ch.paymentStatus) === 'Paid' ? 'Paid' : isChallanSubmitted(ch) ? 'Done' : challanPaymentStatus(ch.paymentStatus),
  'Payment Copy': fileUrl(ch.paymentReceipt),
  'Challan Amount': ch.challanAmount ?? '',
  'Payment Date': ch.paymentDate || '',
  'Transaction ID': ch.transactionId || '',
  // Legacy sheets can retain an existing ID column; it is never added to the new layout.
  'Challan ID': ch.id || '',
});

export const mapSheetRowToChallan = (row, index = 0) => {
  if (!row || typeof row !== 'object') return null;
  const get = (...names) => {
    for (const name of names) {
      const direct = row[name];
      if (direct !== undefined && direct !== null && String(direct).trim() !== '') return String(direct).trim();
      const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const key = Object.keys(row).find(key => key.toLowerCase().replace(/[^a-z0-9]/g, '') === normalized
        && row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '');
      if (key) return String(row[key]).trim();
    }
    return '';
  };
  const id = get('Challan ID', 'id');
  const challanNo = get('Challan No', 'challanNo', 'Challan Number');
  const vehicleId = get('Vehicle ID', 'vehicleId');
  const registrationNo = get('Reg. No.', 'Reg No', 'registrationNo', 'Registration No.');
  if (!id && !challanNo && !vehicleId && !registrationNo) return null;
  const timestamp = get('Timestamps', 'Timestamp', 'createdAt');
  const sheetPaymentStatus = get('Payment Status', 'paymentStatus');
  const stage = get('Challan Status', 'challanStatus') || 'Pending';
  const submitted = isChallanSubmitted({ challanStatus: stage, paymentStatus: sheetPaymentStatus });
  return {
    id: id || `ch_sheet_${challanNo || `${vehicleId || registrationNo}_${index + 1}`}`,
    _sheetKeyField: id ? 'Challan ID' : 'Challan No',
    challanNo: challanNo || id,
    vehicleId, registrationNo, timestamp, createdAt: timestamp,
    carName: get('Car Name', 'carName', 'NAME OF CAR / Vehicle'),
    firmName: get('Firm Name', 'firmName'),
    fuelType: get('Fuel', 'fuelType', 'Fuel Type'),
    owner: get('Owner', 'Name Of The Owner'),
    challanStatus: submitted ? 'Completed' : stage,
    plannedDate: get('Planned', 'plannedDate'),
    actualDate: submitted ? get('Actual', 'actualDate') : '',
    delay: get('Delay', 'delay'),
    dateOfChallan: get('Date of Challan', 'dateOfChallan', 'date'),
    reasonOfChallan: get('Reason of Challan', 'reasonOfChallan', 'reason'),
    driverName: get('Who is Driver', 'Driver Name', 'driverName', 'driver'),
    driverMobile: get('Driver Mobile', 'driverMobile'),
    challanAmount: get('Amount', 'Challan Amount', 'challanAmount'),
    location: get('Location / Authority', 'location', 'authority'),
    paymentStatus: challanPaymentStatus(sheetPaymentStatus),
    paymentDate: get('Payment Date', 'paymentDate'),
    transactionId: get('Transaction ID', 'transactionId'),
    documentUrl: get('Challan Copy', 'Challan Document', 'documentUrl', 'document'),
    paymentReceipt: get('Payment Copy', 'Payment Copy / Receipt', 'Payment Receipt', 'paymentReceipt'),
    remarks: get('Remarks', 'remarks'),
  };
};

const challanKey = ch => ch.challanNo ? JSON.stringify([ch.vehicleId || '', ch.challanNo]) : ch.id;

const sheetAcknowledgesChallan = (local, remote) => {
  if (challanPaymentStatus(remote.paymentStatus) === 'Paid') return true;
  const wanted = mapChallanToSheet(local);
  const received = mapChallanToSheet(remote);
  return Object.entries(wanted).every(([field, value]) => {
    if (['Challan ID', 'Timestamps'].includes(field) || value === '' || value === undefined || value === null) return true;
    const actual = received[field];
    if (['Date of Challan', 'Payment Date'].includes(field)) return toInputDate(value) === toInputDate(actual);
    if (field === 'Actual') return parseAnyDate(value)?.getTime() === parseAnyDate(actual)?.getTime();
    if (['Amount', 'Challan Amount'].includes(field)) return Number(value) === Number(actual);
    if (['Challan Copy', 'Payment Copy'].includes(field) && String(value).startsWith('data:') && /^https?:\/\//.test(String(actual))) return true;
    return String(value).trim() === String(actual ?? '').trim();
  });
};

// An older GET response must not remove a form that was just saved. Only local
// writes awaiting sheet acknowledgement are retained; acknowledged deletions stay deleted.
export const mergeChallanSheetRecords = (localRecords, sheetRecords) => {
  const merged = new Map(sheetRecords.map(ch => [challanKey(ch), ch]));
  localRecords.forEach(local => {
    const key = challanKey(local);
    const oldKey = local._sheetOriginalNo ? challanKey({ ...local, challanNo: local._sheetOriginalNo }) : key;
    const remote = merged.get(key) || merged.get(oldKey);
    if (local._pendingSheetWrite && (!remote || !sheetAcknowledgesChallan(local, remote))) {
      if (oldKey !== key) merged.delete(oldKey);
      merged.set(key, { ...remote, ...local });
    } else if (remote) {
      merged.delete(oldKey);
      merged.set(key, { ...remote, id: local.id });
    }
  });
  return [...merged.values()];
};
