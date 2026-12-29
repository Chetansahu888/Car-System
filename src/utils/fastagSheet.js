import { addYears, format } from 'date-fns';
import { createTimestamp, parseAnyDate, toInputDate } from './dateUtils.js';

export const FASTAG_SHEET_NAME = 'Fastag';

// Exact column order matching the Add Fastag modal + vehicle master details + Planned/Actual/Delay.
export const FASTAG_COLUMN_ORDER = [
  'Timestamp',
  'Vehicle ID',
  'Car Name',
  'Firm Name',
  'Reg. No.',
  'Fuel',
  'Owner',
  'Fastag Tag ID / RFID EPC No.',
  'Issuing Bank / Provider',
  'Linked Mobile Number',
  'Vehicle Class',
  'Wallet / Customer Account ID',
  'Current Balance',
  'Low Balance Warning Threshold',
  'Fastag Status',
  'Activation Date',
  'Expiry Date',
  'Barcode Document',
  'Remarks',
  'Planned',
  'Actual',
  'Delay',
];

const norm = value => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

const fileUrl = file => (typeof file === 'string' ? file : file?.url || '');

const hasValue = value => value !== undefined && value !== null && String(value).trim() !== '';

export const isFastagRenewed = ft => hasValue(ft?.actualDate || ft?.Actual);

export const getFastagPlannedDate = ft => ft?.plannedDate || ft?.expiryDate || '';

export const getDefaultRenewalExpiryDate = (ft) => {
  const base = parseAnyDate(ft?.expiryDate || ft?.plannedDate) || new Date();
  return format(addYears(base, 1), 'yyyy-MM-dd');
};

export const getFastagExpiryState = (ft, referenceDate = new Date()) => {
  if (!ft) return { state: 'missing', label: 'Not Added', daysLeft: null };
  const target = parseAnyDate(getFastagPlannedDate(ft));
  if (!target) return { state: 'no_expiry', label: 'No Expiry', daysLeft: null };
  const todayMid = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const targetMid = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const daysLeft = Math.round((targetMid - todayMid) / 86400000);
  if (daysLeft < 0) return { state: 'expired', label: `Expired (${Math.abs(daysLeft)}d ago)`, daysLeft };
  if (daysLeft <= 30) return { state: 'due_soon', label: daysLeft === 0 ? 'Expires Today' : `Due in ${daysLeft}d`, daysLeft };
  return { state: 'valid', label: `Valid (${daysLeft}d)`, daysLeft };
};

export const computeFastagDelayDays = (plannedDate, actualDate) => {
  const planned = parseAnyDate(plannedDate);
  const actual = parseAnyDate(actualDate);
  if (!planned || !actual) return '';
  const pMid = new Date(planned.getFullYear(), planned.getMonth(), planned.getDate());
  const aMid = new Date(actual.getFullYear(), actual.getMonth(), actual.getDate());
  return Math.round((aMid - pMid) / 86400000);
};

export const mapFastagToSheet = (ft) => {
  const expiry = ft?.expiryDate || '';
  const planned = ft?.plannedDate || expiry || '';
  const actual = ft?.actualDate || '';
  return {
    'Timestamp': ft?.timestamp || ft?.createdAt || createTimestamp(),
    'Vehicle ID': ft?.vehicleId || '',
    'Car Name': ft?.carName || '',
    'Firm Name': ft?.firmName || '',
    'Reg. No.': ft?.registrationNo || '',
    'Fuel': ft?.fuelType || '',
    'Owner': ft?.owner || '',
    'Fastag Tag ID / RFID EPC No.': ft?.tagId || '',
    'Issuing Bank / Provider': ft?.bankName || '',
    'Linked Mobile Number': ft?.linkedMobile || '',
    'Vehicle Class': ft?.vehicleClass || 'VC4 - Car / Jeep / Van',
    'Wallet / Customer Account ID': ft?.walletId || '',
    'Current Balance': ft?.balance ?? '0',
    'Low Balance Warning Threshold': ft?.lowBalanceLimit ?? '200',
    'Fastag Status': ft?.fastagStatus || 'Active',
    'Activation Date': ft?.activationDate || '',
    'Expiry Date': expiry,
    'Barcode Document': fileUrl(ft?.documentUrl),
    'Remarks': ft?.remarks || '',
    'Planned': planned,
    'Actual': actual,
    'Delay': ft?.delay !== undefined && ft?.delay !== '' ? ft.delay : computeFastagDelayDays(planned, actual),
  };
};

export const mapSheetRowToFastag = (row, index = 0) => {
  if (!row || typeof row !== 'object') return null;
  const get = (...keys) => {
    for (const k of keys) {
      if (hasValue(row[k])) return String(row[k]).trim();
      const target = norm(k);
      for (const [rk, rv] of Object.entries(row)) {
        if (norm(rk) === target && hasValue(rv)) return String(rv).trim();
      }
    }
    return '';
  };

  const vehicleId = get('Vehicle ID', 'vehicleId', 'VEHICLE ID');
  const regNo = get('Reg. No.', 'Reg. No', 'Reg No', 'registrationNo', 'REGISTRATION NO.');
  const tagId = get('Fastag Tag ID / RFID EPC No.', 'Fastag Tag ID', 'Tag ID', 'tagId', 'TAG ID');
  if (!vehicleId && !regNo && !tagId) return null;

  const timestamp = get('Timestamp', 'Timestamps', 'timestamp', 'createdAt');
  const expiryRaw = get('Expiry Date', 'Tag Expiry Date', 'expiryDate');
  const plannedRaw = get('Planned', 'Planned Date', 'plannedDate');
  const actualRaw = get('Actual', 'Actual Date', 'actualDate');
  const activationRaw = get('Activation Date', 'Activation / Registration Date', 'activationDate');
  const delayRaw = get('Delay', 'delay');
  const sheetRow = Number(row._row) || index + 1;

  const expiryDate = expiryRaw ? toInputDate(expiryRaw) || expiryRaw : '';
  const plannedDate = plannedRaw ? toInputDate(plannedRaw) || plannedRaw : expiryDate;
  const activationDate = activationRaw ? toInputDate(activationRaw) || activationRaw : '';
  const computedDelay = actualRaw && plannedDate ? computeFastagDelayDays(plannedDate, actualRaw) : '';

  return {
    id: get('id', 'Fastag ID') || `FT-${vehicleId || regNo || index}-${sheetRow}`,
    _row: Number(row._row) || undefined,
    vehicleId: vehicleId || '',
    carName: get('Car Name', 'carName', 'NAME OF CAR / Vehicle'),
    firmName: get('Firm Name', 'firmName'),
    registrationNo: regNo,
    fuelType: get('Fuel', 'fuelType', 'FUEL TYPE'),
    owner: get('Owner', 'owner', 'Name Of The Owner'),
    tagId: tagId || '',
    bankName: get('Issuing Bank / Provider', 'Issuing Bank', 'bankName', 'bank'),
    linkedMobile: get('Linked Mobile Number', 'Linked Mobile', 'linkedMobile', 'mobile'),
    vehicleClass: get('Vehicle Class', 'vehicleClass') || 'VC4 - Car / Jeep / Van',
    walletId: get('Wallet / Customer Account ID', 'Wallet ID', 'walletId'),
    balance: get('Current Balance', 'Balance', 'balance') || '0',
    lowBalanceLimit: get('Low Balance Warning Threshold', 'Low Balance Limit', 'lowBalanceLimit') || '200',
    fastagStatus: get('Fastag Status', 'fastagStatus', 'status') || 'Active',
    activationDate,
    expiryDate,
    plannedDate,
    actualDate: actualRaw,
    delay: delayRaw !== '' ? delayRaw : computedDelay,
    documentUrl: get('Barcode Document', 'Fastag Document', 'documentUrl', 'document'),
    remarks: get('Remarks', 'remarks'),
    timestamp: timestamp || '',
    createdAt: timestamp || '',
  };
};

const vehicleKey = ft => norm(ft?.vehicleId) || norm(ft?.registrationNo) || norm(ft?.tagId) || ft?.id;

const cycleKey = ft => {
  const vk = vehicleKey(ft);
  const planned = toInputDate(ft?.plannedDate || ft?.expiryDate || '');
  const actual = hasValue(ft?.actualDate) ? 'renewed' : 'open';
  const tag = norm(ft?.tagId);
  return `${vk}|${tag}|${planned}|${actual}`;
};

const sortByCycleOrder = (a, b) => {
  const rowA = Number(a?._row) || 0;
  const rowB = Number(b?._row) || 0;
  if (rowA && rowB && rowA !== rowB) return rowA - rowB;
  const timeA = parseAnyDate(a?.timestamp || a?.createdAt)?.getTime() || 0;
  const timeB = parseAnyDate(b?.timestamp || b?.createdAt)?.getTime() || 0;
  return timeA - timeB;
};

// Returns one active/latest record per vehicle while keeping all renewal cycles in storage.
// Open cycle (Actual blank) wins over an older renewed cycle.
export const selectLatestFastags = (records = []) => {
  const groups = new Map();
  records.forEach(ft => {
    if (!ft) return;
    const key = vehicleKey(ft);
    if (!key) return;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(ft);
  });

  const latest = [];
  groups.forEach(group => {
    const ordered = [...group].sort(sortByCycleOrder);
    const openRows = ordered.filter(ft => !isFastagRenewed(ft));
    const chosen = openRows.length ? openRows[openRows.length - 1] : ordered[ordered.length - 1];
    latest.push(chosen);
  });
  return latest;
};

export const getVehicleFastagHistory = (records = [], carOrVehicleId) => {
  const targetVehicleId = typeof carOrVehicleId === 'string' ? norm(carOrVehicleId) : norm(carOrVehicleId?.vehicleId);
  const targetRegNo = typeof carOrVehicleId === 'string' ? '' : norm(carOrVehicleId?.registrationNo);
  return records
    .filter(ft => {
      if (!ft) return false;
      const vid = norm(ft.vehicleId);
      const reg = norm(ft.registrationNo);
      return (targetVehicleId && vid && vid === targetVehicleId) || (targetRegNo && reg && reg === targetRegNo);
    })
    .sort((a, b) => sortByCycleOrder(b, a));
};

const sheetAcknowledgesFastag = (local, remote) => {
  if (!remote) return false;
  if (hasValue(local.actualDate) && !hasValue(remote.actualDate)) return false;
  const pairs = [
    ['tagId', local.tagId, remote.tagId],
    ['bankName', local.bankName, remote.bankName],
    ['linkedMobile', local.linkedMobile, remote.linkedMobile],
    ['walletId', local.walletId, remote.walletId],
    ['balance', Number(local.balance || 0), Number(remote.balance || 0)],
    ['fastagStatus', local.fastagStatus, remote.fastagStatus],
    ['expiryDate', toInputDate(local.expiryDate), toInputDate(remote.expiryDate)],
    ['plannedDate', toInputDate(local.plannedDate || local.expiryDate), toInputDate(remote.plannedDate || remote.expiryDate)],
    ['remarks', local.remarks, remote.remarks],
  ];
  return pairs.every(([, wanted, got]) => {
    if (wanted === '' || wanted === undefined || wanted === null) return true;
    return String(wanted).trim() === String(got ?? '').trim();
  });
};

// Keeps freshly saved / renewed Fastag rows from disappearing during an older GET sync.
export const mergeFastagSheetRecords = (localRecords = [], sheetRecords = []) => {
  const merged = new Map();
  const keyFor = (ft, idx) => (ft._row ? `row:${ft._row}` : `${cycleKey(ft)}:${idx}`);

  sheetRecords.forEach((ft, idx) => {
    merged.set(keyFor(ft, idx), ft);
  });

  localRecords.forEach((local, idx) => {
    if (!local?._pendingSheetWrite) return;
    const matchEntry = [...merged.entries()].find(([, remote]) => {
      const sameVehicle = vehicleKey(remote) === vehicleKey(local);
      if (!sameVehicle) return false;
      if (hasValue(local.actualDate)) {
        return toInputDate(remote.plannedDate || remote.expiryDate) === toInputDate(local.plannedDate || local.expiryDate);
      }
      return !isFastagRenewed(remote) && toInputDate(remote.plannedDate || remote.expiryDate) === toInputDate(local.plannedDate || local.expiryDate);
    });

    if (matchEntry) {
      const [mKey, remote] = matchEntry;
      if (!sheetAcknowledgesFastag(local, remote)) {
        merged.set(mKey, { ...remote, ...local, _row: remote._row || local._row });
      }
    } else {
      merged.set(`pending:${local.id || idx}`, local);
    }
  });

  return [...merged.values()].sort(sortByCycleOrder);
};
