import { addMonths, format } from 'date-fns';
import { calcEmiDetails, parseAnyDate } from './dateUtils.js';

export const isEmiPayment = payment => payment.sourceType === 'EMI';
export const normalizePaymentStatus = value => {
  const status = String(value ?? '').trim();
  const key = status.toLowerCase().replace(/[^a-z]/g, '');
  if (['completed', 'paymentcompleted', 'paid', 'paymentpaid'].includes(key)) return 'Payment Completed';
  if (['pending', 'paymentpending', 'unpaid'].includes(key)) return 'Payment Pending';
  return status;
};
// Keep the loan number separate from the reference identifying one installment.
export const emiPaymentReference = payment => {
  const reference = [payment?.paymentNo, payment?.uniqueNo, payment?.sourceNo, String(payment?.id || '').replace(/^pay_/, '')]
    .find(value => /^EMI-\d+-\d+$/i.test(String(value || '')));
  if (reference) return reference;
  const installment = Number(payment?.installmentNo);
  if (payment?.emiNo && Number.isInteger(installment) && installment > 0) {
    return `${payment.emiNo}-${String(installment).padStart(4, '0')}`;
  }
  return payment?.paymentNo || payment?.emiNo || '';
};
export const paymentReference = payment => payment?.paymentNo || payment?.repairNo || payment?.id || '';
export const getPaymentHistory = payments => payments.filter(payment => normalizePaymentStatus(payment.paymentStatus) === 'Payment Completed');

export const createEmiPayment = (car, timestamp) => {
  const emi = calcEmiDetails(car);
  const paidCount = Number(car.paidEmis) || 0;
  if (!car.emiNo) throw new Error('Sync or save the EMI number before completing this entry.');
  if (!(emi.emiAmount > 0)) throw new Error('Enter a valid monthly EMI amount.');
  if (!parseAnyDate(car.emiStartDate)) throw new Error('Enter the EMI start date before completing this entry.');
  if (emi.totalEmis > 0 && paidCount >= emi.totalEmis) throw new Error('All installments are already paid.');
  const installmentNo = paidCount + 1;
  const paymentNo = `${car.emiNo}-${String(installmentNo).padStart(4, '0')}`;
  const start = parseAnyDate(car.emiStartDate);
  const dueDate = start ? format(addMonths(start, paidCount), 'yyyy-MM-dd') : '';
  return {
    id: `pay_${paymentNo}`, paymentNo, sourceType: 'EMI', emiNo: car.emiNo,
    vehicleId: car.vehicleId, vehicleName: car.carName, firmName: car.firmName || '',
    garageName: car.hypothecationBank || '', billAmount: String(emi.emiAmount),
    installmentNo, dueDate, readyAt: timestamp, workflowStatus: 'Completed',
    paymentStatus: 'Payment Pending', timestamp, createdAt: timestamp,
    basePaidEmis: paidCount, basePaidAmount: emi.paidAmount,
  };
};

// Replaying a confirmed payment must never count the same installment twice.
export const applyEmiPayments = (cars, payments) => cars.map(car => {
  const completed = payments.filter(p => isEmiPayment(p) && p.vehicleId === car.vehicleId
    && p.emiNo === car.emiNo && normalizePaymentStatus(p.paymentStatus) === 'Payment Completed');
  const latest = completed.sort((a, b) => Number(b.installmentNo) - Number(a.installmentNo))[0];
  if (!latest || Number(car.paidEmis) > Number(latest.installmentNo)) return car;
  const paidEmiAmount = Number(latest.basePaidAmount) + Number(latest.billAmount);
  if (!Number.isFinite(paidEmiAmount)) return car;
  const updated = {
    ...car, paidEmis: Number(latest.installmentNo), paidEmiAmount: String(paidEmiAmount),
    remainingLoanAmount: String(Math.max(0, calcEmiDetails(car).loanAmount - paidEmiAmount)),
    lastEmiPaidDate: latest.paymentDate || latest.paidAt || '',
  };
  return Object.keys(updated).every(key => updated[key] === car[key]) ? car : updated;
});

// Each firm has its own Google Payment Form; all share the same entry fields
// (Unique Number, Payment To, Bill Amount).
const PAYMENT_FORMS = [
  { firm: 'pmmpl', formId: '1FAIpQLScn8tHEUldlOM_8DKpHUfHHiRImDVjkpkhhfduaZUIxpxlJrA' },
  { firm: 'refrasynth', formId: '1FAIpQLSdHF5shP_liUbm1tsyOS3nrEmNUY9Y5zl4y2odXK0weaDjcpA' },
  { firm: 'rkl', formId: '1FAIpQLScJJFvh6zchRosSzX0mU-u7-oeMaQW6iv1osE70hRDoE-uVrg' },
  { firm: 'purab', formId: '1FAIpQLSdLWKfGPNXK62Orndb137GPKadFiRQZS8W_MM0c11HvdR4KkA' },
];
const DEFAULT_PAYMENT_FORM = PAYMENT_FORMS[0].formId;

// Returns the form id for a firm name, or '' when the firm has no form.
// No firm at all keeps the original (Pmmpl) form.
export const paymentFormIdForFirm = firmName => {
  const name = String(firmName ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!name) return DEFAULT_PAYMENT_FORM;
  return PAYMENT_FORMS.find(f => name === f.firm || name.startsWith(f.firm))?.formId || '';
};

export const buildGooglePaymentFormUrl = (item, { firmName, uniqueNo, toPayment, amount } = {}) => {
  const formId = firmName === undefined || firmName === '—' ? DEFAULT_PAYMENT_FORM : paymentFormIdForFirm(firmName);
  if (!formId) return '';
  const url = new URL(`https://docs.google.com/forms/d/e/${formId}/viewform`);
  url.searchParams.set('usp', 'pp_url');
  const payTo = toPayment ?? item.garageName;
  const bill = amount ?? item.billAmount;
  const reference = uniqueNo || paymentReference(item);
  if (reference) url.searchParams.set('entry.1200639812', reference);
  if (payTo && payTo !== '—') url.searchParams.set('entry.1091308719', payTo);
  if (bill) url.searchParams.set('entry.1486176123', bill);
  return url.toString();
};
