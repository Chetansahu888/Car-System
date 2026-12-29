import { calcEmiDetails, formatDate, toInputDate, parseAnyDate } from './dateUtils.js';
import { paymentReference, emiPaymentReference } from './emiWorkflow.js';

const present = value => value !== undefined && value !== null && value !== '';
const key = value => String(value ?? '').trim().toLowerCase();
const same = (a, b) => present(a) && present(b) && key(a) === key(b);
const first = (...values) => values.find(present);

export const paymentSource = payment => {
  const type = key(payment.sourceType || payment.paymentType || payment.module);
  const reference = String(payment.sourceNo || payment.uniqueNo || paymentReference(payment));
  if (/insurance|renewal/.test(type) || payment.insuranceId || payment.renewalId || /^(REINS|INS)-/i.test(reference)) return 'Insurance';
  if (/emi/.test(type) || payment.emiNo || /^EMI-/i.test(reference)) return 'EMI';
  if (/claim|accident/.test(type) || payment.claimNo || /^CLM-/i.test(reference)) return 'Accident / Claim';
  if (/challan/.test(type) || payment.challanNo) return 'Challan';
  if (/fastag/.test(type) || payment.fastagId) return 'Fastag';
  if (/repair|delivery/.test(type) || payment.repairNo || /^REP-/i.test(reference)) return 'Repair';
  if (/purchase/.test(type)) return 'Purchase Car';
  return payment.sourceType || 'Payment';
};

export const documentUrl = value => {
  const url = typeof value === 'object' ? value?.url : value;
  return typeof url === 'string' && /^(https?:\/\/|data:(?:image\/[^;,]+|application\/pdf);base64,)/i.test(url) ? url : '';
};

export const fieldLabel = name => ({
  kmAtTimeOfRepair: 'KM at Time of Repair', repairWorkDone: 'Repair Work Done',
  reasonForRepair: 'Reason for Repair', typesOfRepair: 'Types of Repair',
  hypothecationBank: 'Hypothecation Bank', paidEmiAmount: 'Paid So Far',
  remainingLoanAmount: 'Balance Left', emiNo: 'EMI No', insuranceId: 'Insurance ID',
  copyOfInsurance: 'Insurance Policy Copy', photoOfOffer: 'Vendor Offer Copy',
  billImage: 'Bill Copy', documentUrl: 'Document', paymentReceipt: 'Payment Receipt',
  tpPolicyNo: 'TP Policy Number', basePaidAmount: 'Previously Paid Amount',
}[name] || name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()));

const hidden = new Set(['id', '_row', 'avatarColor', 'basePaidEmis', 'basePaidAmount']);
export const detailFields = record => {
  const fields = [];
  const visit = (value, name, label) => {
    if (!present(value) || documentUrl(value)) return;
    if (Array.isArray(value)) {
      if (value.every(v => typeof v !== 'object' && !documentUrl(v))) {
        if (value.length) fields.push({ label, value: value.join(', ') });
      } else value.forEach((v, i) => visit(v, name, `${label} ${i + 1}`));
    } else if (typeof value === 'object') {
      Object.entries(value).forEach(([k, v]) => { if (!hidden.has(k)) visit(v, k, `${label} / ${fieldLabel(k)}`); });
    } else {
      const display = typeof value === 'boolean' ? (value ? 'Yes' : 'No')
        : (/date|paidAt|createdAt|updatedAt|timestamp|readyAt|approvedAt|deliveredAt/i.test(name) ? formatDate(value) : String(value));
      fields.push({ label, value: display });
    }
  };
  Object.entries(record).forEach(([name, value]) => { if (!hidden.has(name)) visit(value, name, fieldLabel(name)); });
  return fields;
};

export const collectDocuments = records => {
  const documents = new Map();
  const visit = (value, label) => {
    const url = documentUrl(value);
    if (url) { if (!documents.has(url)) documents.set(url, { label, url, name: value?.name || label }); return; }
    if (Array.isArray(value)) value.forEach((v, i) => visit(v, `${label} ${i + 1}`));
    else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => visit(v, fieldLabel(k)));
  };
  records.forEach(record => visit(record, 'Document'));
  return [...documents.values()];
};

const money = v => (present(v) && !isNaN(Number(v)) ? `₹${Number(v).toLocaleString('en-IN')}` : v);
const pick = (sources, keys) => {
  for (const s of sources) for (const k of keys) if (s && present(s[k])) return s[k];
  return undefined;
};

// Only the fields that explain WHY this payment is being made, per source page.
// Each spec entry: [label, keys[], format?]  format: 'date' | 'money' | 'km'
const PURPOSE_SPECS = {
  Repair: {
    title: 'Repair Details',
    fields: [
      ['Repair No', ['repairNo']],
      ['Garage', ['garageName', 'garage']],
      ['Reason for Repair', ['reasonForRepair']],
      ['Repair Type', ['repairType']],
      ['Repair Work Done', ['repairWorkDone']],
      ['K.M at the Time of Repair', ['kmAtTimeOfRepair'], 'km'],
      ['Vehicle Received Back On', ['dateVehicleReceived'], 'date'],
      ['Parts Amount', ['partsAmount'], 'money'],
      ['Service Amount', ['serviceAmount'], 'money'],
      ['Insurance Claimed', ['insuranceClaimed']],
      ['Insurance Amount (If Claimed)', ['insuranceAmount'], 'money'],
      ['Bill Amount', ['billAmount'], 'money'],
    ],
    docs: [['Bill Copy', ['billImage']]],
  },
  EMI: {
    title: 'EMI Details',
    fields: [
      ['EMI No', ['emiNo']],
      ['Bank', ['hypothecationBank', 'garageName']],
      ['EMI Due Date', ['dueDate', 'emiDueDate'], 'date'],
      ['EMI Amount (This Payment)', ['billAmount', 'amount'], 'money'],
      ['Loan Amount', ['loanAmount'], 'money'],
      ['Monthly EMI', ['monthlyEmiAmount', 'emiAmount'], 'money'],
      ['EMI Start Date', ['emiStartDate'], 'date'],
      ['Last EMI Date', ['lastEmiDate'], 'date'],
      ['Total EMIs', ['totalEmis']],
      ['EMIs Paid', ['paidEmis']],
      ['EMIs Remaining', ['remainingEmis']],
      ['Balance Loan Amount', ['remainingLoanAmount'], 'money'],
    ],
    docs: [],
  },
  Insurance: {
    title: 'Insurance Details',
    fields: [
      ['Insurance ID', ['insuranceId']],
      ['Renewal ID', ['renewalId']],
      ['Insurance Company', ['nameOfCompany']],
      ['Date of Insurance', ['dateOfInsurance', 'date'], 'date'],
      ['OD Policy Start', ['odStartDate'], 'date'],
      ['OD Policy End', ['odEndDate'], 'date'],
      ['IDV Value', ['idvValue'], 'money'],
      ['Own Damage Premium', ['basicPremium'], 'money'],
      ['Add-On Premium', ['addOnPremium'], 'money'],
      ['TP Policy No', ['tpPolicyNo']],
      ['TP Policy End', ['tpEndDate'], 'date'],
      ['3rd Party Premium', ['thirdPartyPremium'], 'money'],
      ['PA Premium', ['paPremium'], 'money'],
      ['Total GST Amount', ['taxAmount'], 'money'],
      ['Total Premium Amount', ['totalPremiumAmount', 'totalPremiumToBePaid', 'billAmount'], 'money'],
    ],
    docs: [['Insurance Policy Copy', ['copyOfInsurance']], ['Bill Copy', ['billImage']]],
  },
  'Accident / Claim': {
    title: 'Accident / Claim Details',
    fields: [
      ['Claim No', ['claimNo']],
      ['Repair No', ['repairNo']],
      ['Date of Accident', ['dateOfAccident'], 'date'],
      ['Accident Location', ['accidentLocation']],
      ['Reason', ['accidentReason', 'reasonForRepair']],
      ['Driver', ['driverName']],
      ['Claim Amount', ['claimAmount', 'approvedAmount'], 'money'],
      ['Bill Amount', ['billAmount', 'amount'], 'money'],
    ],
    docs: [['Bill Copy', ['billImage']], ['Document', ['documentUrl']]],
  },
  Challan: {
    title: 'Challan Details',
    fields: [
      ['Challan No', ['challanNo']],
      ['Date of Challan', ['dateOfChallan'], 'date'],
      ['Reason of Challan', ['reasonOfChallan']],
      ['Location / Authority', ['location']],
      ['Driver', ['driverName']],
      ['Challan Amount', ['challanAmount', 'billAmount', 'amount'], 'money'],
    ],
    docs: [['Challan Copy', ['documentUrl']]],
  },
  Fastag: {
    title: 'Fastag Details',
    fields: [
      ['Tag ID', ['tagId']],
      ['Issuing Bank', ['bankName']],
      ['Current Balance', ['balance'], 'money'],
      ['Recharge Amount', ['rechargeAmount', 'billAmount', 'amount'], 'money'],
    ],
    docs: [['Fastag Document', ['documentUrl']]],
  },
};

const buildPurpose = (type, sources) => {
  const spec = PURPOSE_SPECS[type] || {
    title: `${type} Details`,
    fields: [['Pay To', ['toPayment', 'payeeName', 'garageName']], ['Amount', ['billAmount', 'amount'], 'money'], ['Remarks', ['notes', 'remarks']]],
    docs: [['Bill Copy', ['billImage', 'invoice', 'invoiceFile']]],
  };
  const fields = spec.fields.map(([label, keys, fmt]) => {
    const v = pick(sources, keys);
    if (!present(v) || typeof v === 'object') return null;
    const value = fmt === 'date' ? formatDate(v) : fmt === 'money' ? money(v)
      : fmt === 'km' ? `${Number(v).toLocaleString('en-IN')} km` : String(v);
    return { label, value };
  }).filter(Boolean);
  const documents = [];
  spec.docs.forEach(([label, keys]) => {
    const url = documentUrl(pick(sources, keys));
    if (url && !documents.some(d => d.url === url)) documents.push({ label, url, name: label });
  });
  return { title: spec.title, fields, documents };
};

export const resolvePaymentDetails = (payment, data = {}) => {
  const type = paymentSource(payment);
  const repairNo = payment.repairNo || (type === 'Repair' ? payment.sourceNo || payment.uniqueNo : '');
  const repair = (data.repairs || []).find(r => same(r.repairNo, repairNo));
  const delivery = (data.deliveries || []).find(r => same(r.repairNo, repairNo));
  const offer = (data.offers || []).find(r => same(r.repairNo, repairNo));
  const vehicleId = payment.vehicleId || repair?.vehicleId || delivery?.vehicleId;
  const car = (data.cars || []).find(r => same(r.vehicleId, vehicleId));
  const records = [{ label: 'Payment', record: payment }];
  let source;
  let purposeSources;
  if (type === 'Repair') {
    source = { ...repair, ...delivery };
    if (repair) records.push({ label: 'Repair Details', record: repair });
    if (offer) records.push({ label: 'Vendor Offer / Approval', record: offer });
    if (delivery) records.push({ label: 'Delivery / Repair Bill', record: delivery });
    const claim = (data.claims || []).find(r => same(r.repairNo, repairNo));
    if (claim) records.push({ label: 'Linked Insurance Claim', record: claim });
    purposeSources = [payment, delivery, repair];
  } else if (type === 'EMI') {
    // A different loan on the same vehicle must not supply this payment's details.
    if (car && (!payment.emiNo || same(car.emiNo, payment.emiNo))) {
      source = car;
      const emi = calcEmiDetails(car);
      const emiRecord = {
        emiNo: car.emiNo, hypothecationBank: car.hypothecationBank,
        loanAmount: emi.loanAmount, monthlyEmiAmount: emi.emiAmount,
        emiStartDate: car.emiStartDate, lastEmiDate: car.lastEmiDate,
        dateOfReleaseHypothecation: car.dateOfReleaseHypothecation,
        totalEmis: emi.totalEmis, paidEmis: emi.paidEmis, remainingEmis: emi.remainingEmis,
        paidEmiAmount: emi.paidAmount, remainingLoanAmount: emi.remainingAmount,
        tenureProgress: `${emi.totalEmis > 0 ? Math.min(100, Math.round(emi.paidEmis / emi.totalEmis * 100)) : 0}%`,
        nextEmiDate: toInputDate(emi.nextEmiDate),
      };
      records.push({ label: 'EMI / Loan Details', record: emiRecord });
      purposeSources = [payment, emiRecord, car];
    }
  } else if (type === 'Insurance') {
    const reference = payment.insuranceId || payment.sourceNo || payment.uniqueNo;
    const renewalId = payment.renewalId;
    const ins = (data.insurance || []).find(r => same(r.insuranceId, reference) || same(r.id, payment.sourceId));
    const renewals = (data.renewals || []).filter(r => renewalId ? same(r.renewalId, renewalId) || same(r['Renewal Insurance ID'], renewalId) : false);
    source = ins || renewals[0];
    if (ins) records.push({ label: 'Insurance Policy / Premium / Coverage', record: ins });
    renewals.forEach((record, i) => records.push({ label: `Insurance Renewal Cover ${i + 1}`, record }));
    purposeSources = [payment, renewals[0], ins];
  } else {
    const settings = {
      'Accident / Claim': ['claims', 'claimNo'], Challan: ['challans', 'challanNo'], Fastag: ['fastags', 'fastagId'],
    }[type];
    if (settings) {
      const [list, field] = settings;
      const reference = payment[field] || payment.sourceNo || payment.uniqueNo;
      source = (data[list] || []).find(r => same(r[field], reference) || same(r.id, payment.sourceId));
    } else if (type === 'Purchase Car') source = car;
    if (source) records.push({ label: `${type} Details`, record: source });
  }
  if (car) records.push({ label: 'Vehicle Details', record: car });
  if (payment.sourceDetails && typeof payment.sourceDetails === 'object') records.push({ label: 'Original Entry Details', record: payment.sourceDetails });
  const extra = payment.sourceDetails && typeof payment.sourceDetails === 'object' ? payment.sourceDetails : null;
  const purpose = buildPurpose(type, [...(purposeSources || [payment, source]), extra]);
  const uniqueNo = type === 'EMI' ? emiPaymentReference(payment) : first(payment.uniqueNo, payment.sourceNo, payment.renewalId, payment.insuranceId, payment.repairNo, payment.claimNo, payment.challanNo, payment.fastagId, payment.sourceId, paymentReference(payment));
  const bill = first(payment.billImage, payment.invoice, payment.invoiceFile, source?.billImage, source?.copyOfInsurance);
  return {
    type, purpose, records, documents: collectDocuments(records.map(r => r.record)),
    vehiclePayNo: payment.vehiclePayNo || data.vehiclePayNumbers?.get(vehiclePayKey(payment)) || '',
    uniqueNo, vehicleId: vehicleId || source?.vehicleId || '',
    firmName: first(car?.firmName, payment.firmName, repair?.firmName, source?.firmName),
    toPayment: first(payment.toPayment, payment.payeeName, payment.garageName, source?.garageName, source?.garage, source?.hypothecationBank, source?.nameOfCompany),
    vehicleName: first(payment.vehicleName, payment.carName, car?.carName, source?.carName),
    paymentDate: first(payment.paymentDate, payment.paidAt),
    billAmount: first(payment.billAmount, payment.amount, source?.billAmount, source?.totalPremiumAmount),
    billImage: documentUrl(bill),
    sourceFound: !!source && Object.keys(source).length > 0,
  };
};

// One stable key per payable item: a repair keeps its number whether the row comes
// from the delivery (pending) or the payment record (history); others use their own id.
export const vehiclePayKey = item => String(item?.repairNo || item?.id || paymentReference(item) || '').trim().toLowerCase();

// Record timestamps are written by createTimestamp() / Google Sheets as M/D/YYYY HH:mm:ss.
const parseTimestamp = v => {
  const m = typeof v === 'string' && v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return new Date(+m[3], +m[1] - 1, +m[2], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  return parseAnyDate(v);
};

const createdTime = item => {
  for (const v of [item?.createdAt, item?.timestamp, item?.submittedAt, item?.deliveredAt, item?.paidAt]) {
    const d = parseTimestamp(v);
    if (d) return d.getTime();
  }
  return Number.MAX_SAFE_INTEGER;
};

/**
 * Assigns sequential Vehicle Pay Numbers (VPAY-0001, VPAY-0002, ...) to every payable item
 * (pending + completed), oldest first, so a number does not change when a payment completes.
 * Returns a Map of vehiclePayKey -> number.
 */
export const assignVehiclePayNumbers = items => {
  const earliest = new Map();
  const saved = new Map();
  let lastNumber = 0;
  items.forEach(item => {
    const k = vehiclePayKey(item);
    if (!k) return;
    earliest.set(k, Math.min(earliest.get(k) ?? Number.MAX_SAFE_INTEGER, createdTime(item)));
    const number = item.vehiclePayNo || item['Vehicle Pay Number'];
    const match = /^VPAY-(\d+)$/i.exec(String(number || '').trim());
    if (match) {
      if (!saved.has(k)) saved.set(k, String(number).trim());
      lastNumber = Math.max(lastNumber, Number(match[1]));
    }
  });
  const ordered = [...earliest.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0], undefined, { numeric: true }));
  return new Map(ordered.map(([k]) => [k, saved.get(k) || `VPAY-${String(++lastNumber).padStart(4, '0')}`]));
};

export const buildPendingPaymentRows =(payments, deliveries, repairs) => {
  const rows = payments.filter(p => p.paymentStatus !== 'Payment Completed');
  const knownRepairs = new Set(payments.map(p => p.repairNo).filter(Boolean));
  deliveries.filter(d => (d.deliveryStatus === 'Delivery Submitted' || d.deliveredAt || d.actualDate3) && !knownRepairs.has(d.repairNo)).forEach(delivery => {
    const repair = repairs.find(r => same(r.repairNo, delivery.repairNo));
    rows.push({ ...repair, ...delivery, paymentStatus: 'Payment Pending' });
  });
  return rows;
};
