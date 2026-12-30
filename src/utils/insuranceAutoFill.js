// utils/insuranceAutoFill.js
// Pure helpers for normalizing AI-extracted motor insurance policy JSON and applying it safely to the Insurance form.

const ADD_ON_KEYS = [
  'depreciationReimbursement',
  'engineSecure',
  'consumableExpenses',
  'personalBelonging',
  'roadsideAssistance',
  'keyReplacement',
  'returnToInvoice',
  'emergencyTransportHotel',
];

export const normalizeRegNo = (value) =>
  String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export const matchVehicleFromPolicy = (cars = [], parsed = {}) => {
  const targetReg = normalizeRegNo(parsed?.registrationNo);
  if (targetReg) {
    const exact = cars.find(c => normalizeRegNo(c.registrationNo || c.regNo) === targetReg);
    if (exact) return exact;
  }
  const targetEngine = normalizeRegNo(parsed?.engineNo);
  if (targetEngine && targetEngine.length >= 6) {
    const byEngine = cars.find(c => normalizeRegNo(c.engineNo) === targetEngine);
    if (byEngine) return byEngine;
  }
  const targetChassis = normalizeRegNo(parsed?.chassisNo);
  if (targetChassis && targetChassis.length >= 6) {
    const byChassis = cars.find(c => normalizeRegNo(c.chassisNo) === targetChassis);
    if (byChassis) return byChassis;
  }
  return null;
};

const toIsoDate = (value) => {
  if (!value) return '';
  const str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return '';
};

const toNumStr = (value) => {
  if (value === undefined || value === null || value === '') return '';
  const cleaned = String(value).replace(/[^0-9.-]/g, '');
  if (!cleaned || isNaN(Number(cleaned))) return '';
  const num = Number(cleaned);
  return Number.isInteger(num) ? String(num) : String(Math.round(num * 100) / 100);
};

const toYesNo = (value, fallback = undefined) => {
  if (value === true) return 'Yes';
  if (value === false) return 'No';
  const s = String(value ?? '').trim().toLowerCase();
  if (['yes', 'y', 'true', '1', 'included', 'opted'].includes(s)) return 'Yes';
  if (['no', 'n', 'false', '0', 'not included', 'not opted'].includes(s)) return 'No';
  return fallback;
};

export const normalizeParsedPolicy = (raw = {}) => {
  if (!raw || typeof raw !== 'object') return {};
  const hasOwnDamage = toYesNo(raw.hasOwnDamage);
  const hasThirdParty = toYesNo(raw.hasThirdParty);
  const hasPaCover = toYesNo(raw.hasPaCover);
  const claimedLastYear = toYesNo(raw.claimedLastYear);
  const cashlessPolicy = toYesNo(raw.cashlessPolicy);
  const ncbAmtStr = toNumStr(raw.premiumOfNcb);
  const policyInclusiveOfNcb = (Number(ncbAmtStr) > 0) ? 'Yes' : toYesNo(raw.policyInclusiveOfNcb);

  const normalized = {
    nameOfCompany: String(raw.nameOfCompany || '').trim(),
    policyNo: String(raw.policyNo || raw.tpPolicyNo || '').trim(),
    registrationNo: String(raw.registrationNo || '').trim(),
    engineNo: String(raw.engineNo || '').trim(),
    chassisNo: String(raw.chassisNo || '').trim(),
    vehicleName: String(raw.vehicleName || '').trim(),
    date: toIsoDate(raw.policyStartDate || raw.odStartDate || raw.tpStartDate || raw.date),
    hasOwnDamage,
    odTenure: toNumStr(raw.odTenure),
    odStartDate: toIsoDate(raw.odStartDate),
    odEndDate: toIsoDate(raw.odEndDate),
    hasThirdParty,
    tpTenure: toNumStr(raw.tpTenure),
    tpPolicyNo: String(raw.tpPolicyNo || raw.policyNo || '').trim(),
    tpStartDate: toIsoDate(raw.tpStartDate),
    tpEndDate: toIsoDate(raw.tpEndDate),
    tppdLimit: toNumStr(raw.tppdLimit),
    hasPaCover,
    paTenure: toNumStr(raw.paTenure),
    paCoverType: String(raw.paCoverType || '').trim(),
    paSumInsured: toNumStr(raw.paSumInsured),
    paPremium: toNumStr(raw.paPremium),
    paStartDate: toIsoDate(raw.paStartDate),
    paEndDate: toIsoDate(raw.paEndDate),
    idvValue: toNumStr(raw.idvValue),
    basicPremium: toNumStr(raw.basicPremium),
    addOnPremium: toNumStr(raw.addOnPremium),
    thirdPartyPremium: toNumStr(raw.thirdPartyPremium),
    premiumOfNcb: ncbAmtStr,
    taxAmount: toNumStr(raw.taxAmount),
    totalPremiumAmount: toNumStr(raw.totalPremiumAmount),
    claimedLastYear,
    policyInclusiveOfNcb,
    cashlessPolicy,
    notes: String(raw.notes || '').trim(),
  };

  for (const key of ADD_ON_KEYS) {
    if (typeof raw[key] === 'boolean') normalized[key] = raw[key];
    else if (toYesNo(raw[key]) !== undefined) normalized[key] = toYesNo(raw[key]) === 'Yes';
  }

  return normalized;
};

export const applyParsedPolicyToForm = (currentForm, rawParsed, matchedCar = null) => {
  const parsed = normalizeParsedPolicy(rawParsed);
  const next = { ...currentForm };

  if (matchedCar) {
    next.vehicleId = matchedCar.vehicleId;
    next.carName = matchedCar.carName || next.carName;
  }

  const copyIfPresent = (field, target = field) => {
    const val = parsed[field];
    if (val !== undefined && val !== null && val !== '') next[target] = val;
  };

  [
    'nameOfCompany', 'date', 'hasOwnDamage', 'odTenure', 'odStartDate', 'odEndDate',
    'hasThirdParty', 'tpTenure', 'tpPolicyNo', 'tpStartDate', 'tpEndDate', 'tppdLimit',
    'hasPaCover', 'paTenure', 'paCoverType', 'paSumInsured', 'paPremium', 'paStartDate', 'paEndDate',
    'idvValue', 'basicPremium', 'addOnPremium', 'thirdPartyPremium', 'premiumOfNcb',
    'taxAmount', 'totalPremiumAmount', 'claimedLastYear', 'policyInclusiveOfNcb', 'cashlessPolicy',
  ].forEach(f => copyIfPresent(f));

  if (parsed.totalPremiumAmount) next.totalPremiumToBePaid = parsed.totalPremiumAmount;

  for (const key of ADD_ON_KEYS) {
    if (typeof parsed[key] === 'boolean') next[key] = parsed[key];
  }

  // If a cover is explicitly "No", clear its dates so stray reminders never fire.
  if (parsed.hasOwnDamage === 'No') {
    next.odStartDate = '';
    next.odEndDate = '';
  }
  if (parsed.hasThirdParty === 'No') {
    next.tpStartDate = '';
    next.tpEndDate = '';
  }
  if (parsed.hasPaCover === 'No') {
    next.paStartDate = '';
    next.paEndDate = '';
  }

  return next;
};

// Verify that extracted component premiums actually sum to the printed policy total.
export const checkPolicyMath = (form = {}) => {
  const num = v => {
    const n = Number(String(v ?? '').replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  };
  const printedTotal = num(form.totalPremiumAmount || form.totalPremiumToBePaid);
  if (!(printedTotal > 0)) return { ok: true, computedTotal: 0, printedTotal: 0, diff: 0, message: '' };

  const od = form.hasOwnDamage !== 'No' ? num(form.basicPremium) : 0;
  const addOn = form.hasOwnDamage !== 'No' ? num(form.addOnPremium) : 0;
  const ncb = form.hasOwnDamage !== 'No' ? num(form.premiumOfNcb) : 0;
  const tp = form.hasThirdParty !== 'No' ? num(form.thirdPartyPremium) : 0;
  const pa = form.hasPaCover !== 'No' ? num(form.paPremium) : 0;
  const gst = num(form.taxAmount);
  const computedTotal = Math.round(Math.max(0, od + addOn - ncb) + tp + pa + gst);
  const diff = Math.round(computedTotal - printedTotal);

  if (Math.abs(diff) <= 5) {
    return { ok: true, computedTotal, printedTotal, diff, message: '' };
  }
  return {
    ok: false,
    computedTotal,
    printedTotal,
    diff,
    message: `Breakdown mismatch: OD + Add-On − NCB + TP + PA + GST = ₹${computedTotal.toLocaleString('en-IN')}, but Policy Total is ₹${Math.round(printedTotal).toLocaleString('en-IN')} (diff: ₹${Math.abs(diff).toLocaleString('en-IN')}). Please verify Basic OD & Add-On Premium from Page 2.`,
  };
};

// Keep only the first N pages (schedule + premium breakdown) for faster AI extraction.
// The full original PDF is still attached to the form for Drive storage.
export const trimPdfForParsing = async (arrayBuffer, maxPages = 3) => {
  const { PDFDocument } = await import('pdf-lib');
  const srcDoc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
  const totalPages = srcDoc.getPageCount();
  if (totalPages <= maxPages) {
    return { bytes: new Uint8Array(arrayBuffer), totalPages, sentPages: totalPages, trimmed: false };
  }
  const outDoc = await PDFDocument.create();
  const indices = Array.from({ length: maxPages }, (_, i) => i);
  const copied = await outDoc.copyPages(srcDoc, indices);
  copied.forEach(page => outDoc.addPage(page));
  const bytes = await outDoc.save();
  return { bytes, totalPages, sentPages: maxPages, trimmed: true };
};

export const bytesToDataUrl = (bytes, mimeType = 'application/pdf') => {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
};
