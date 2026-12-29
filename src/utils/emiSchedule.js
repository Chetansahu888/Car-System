import { addMonths, format } from 'date-fns';
import { calcEmiDetails, daysUntil, parseAnyDate } from './dateUtils.js';
import { isEmiPayment } from './emiWorkflow.js';

export const emiGroupKey = car => JSON.stringify([car.vehicleId, car.emiNo || '']);

export const filterEmiSchedule = (rows, mode) => rows.filter(row => {
  if (mode === 'all') return true;
  if (mode === 'paid') return row.paid;
  if (mode === 'sent') return Boolean(row.payment);
  return !row.paid && !row.payment;
});

// Build a view from saved records; opening a schedule never creates payment rows.
export const buildEmiSchedule = (car, payments = []) => {
  const emi = calcEmiDetails(car);
  const start = parseAnyDate(car.emiStartDate);
  const matching = payments.filter(p => isEmiPayment(p) && p.vehicleId === car.vehicleId && p.emiNo === car.emiNo);
  const byInstallment = new Map();
  matching.forEach(payment => {
    const number = Number(payment.installmentNo);
    if (!Number.isInteger(number) || number < 1) return;
    const existing = byInstallment.get(number);
    if (!existing || payment.paymentStatus === 'Payment Completed') byInstallment.set(number, payment);
  });
  const total = Math.max(0, Math.floor(emi.totalEmis || 0), Math.floor(emi.paidEmis || 0), ...byInstallment.keys());
  return Array.from({ length: total }, (_, index) => {
    const installmentNo = index + 1;
    const payment = byInstallment.get(installmentNo);
    const paid = payment?.paymentStatus === 'Payment Completed' || (!payment && installmentNo <= emi.paidEmis);
    const dueDate = payment?.dueDate || (start ? format(addMonths(start, index), 'yyyy-MM-dd') : '');
    const status = paid ? 'Paid' : payment ? 'Sent to Payment' : daysUntil(dueDate) < 0 ? 'Overdue' : 'Pending';
    return {
      installmentNo, dueDate, amount: payment?.billAmount ?? emi.emiAmount,
      payment, paid, status,
      canProcess: !paid && !payment && !car.emiReadyForPayment && installmentNo === emi.paidEmis + 1,
    };
  });
};

// Keep separate loans on the same vehicle separate, including archived payment records.
export const groupEmiPayments = (payments, cars) => {
  const groups = new Map();
  payments.forEach(payment => {
    const key = emiGroupKey(payment);
    if (!groups.has(key)) {
      const saved = cars.find(car => emiGroupKey(car) === key);
      groups.set(key, {
        key,
        car: saved || {
          vehicleId: payment.vehicleId, emiNo: payment.emiNo, carName: payment.vehicleName,
          firmName: payment.firmName, hypothecationBank: payment.garageName || payment.hypothecationBank,
          emiAmount: payment.billAmount,
        },
        payments: [],
      });
    }
    groups.get(key).payments.push(payment);
  });
  return [...groups.values()];
};
