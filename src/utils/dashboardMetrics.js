import { differenceInCalendarDays } from 'date-fns';
import { parseAnyDate } from './dateUtils.js';
import { normalizePaymentStatus } from './emiWorkflow.js';

export const moneyValue = value => {
  const amount = Number(String(value ?? '').replace(/[₹,\s]/g, ''));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
};
const key = value => String(value ?? '').trim().toLowerCase();
const registration = value => key(value).replace(/[^a-z0-9]/g, '');
const monthKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

// Historical paid amounts require a payment date, never a creation date.
export function buildPaymentTrend(payments, monthCount, now) {
  const months = Array.from({ length: monthCount }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth() - monthCount + i + 1, 1);
    return { key: monthKey(date), label: date.toLocaleDateString('en-IN', { month: 'short' }), fullLabel: date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }), paid: 0, pending: 0, paidCount: 0, pendingCount: 0 };
  });
  const byMonth = new Map(months.map(month => [month.key, month]));
  const result = { months, paidTotal: 0, pendingTotal: 0, paidCount: 0, pendingCount: 0, undatedCount: 0 };
  payments.forEach(payment => {
    const status = normalizePaymentStatus(payment.paymentStatus);
    if (!['Payment Completed', 'Payment Pending'].includes(status)) return;
    const type = status === 'Payment Completed' ? 'paid' : 'pending';
    const amount = moneyValue(payment.billAmount ?? payment.amount);
    result[`${type}Total`] += amount;
    result[`${type}Count`]++;
    const date = type === 'paid'
      ? parseAnyDate(payment.paymentDate || payment.paidAt)
      : parseAnyDate(payment.createdAt || payment.timestamp || payment.date);
    if (!date) { result.undatedCount++; return; }
    const month = byMonth.get(monthKey(date));
    if (month) { month[type] += amount; month[`${type}Count`]++; }
  });
  return result;
}

// Follow the insurance page's active-cover rules; count each vehicle once.
export function buildInsuranceSummary(cars, insurance, now) {
  const policies = [...insurance].reverse();
  const names = new Map();
  cars.forEach(car => names.set(key(car.carName), (names.get(key(car.carName)) || 0) + 1));
  const rows = cars.map(car => {
    const policy = policies.find(p => key(car.vehicleId) && key(p.vehicleId) === key(car.vehicleId))
      || policies.find(p => registration(car.registrationNo) && registration(p.registrationNo) === registration(car.registrationNo))
      || policies.find(p => !p.vehicleId && !p.registrationNo && key(car.carName) && names.get(key(car.carName)) === 1 && key(p.carName) === key(car.carName));
    const ends = policy ? [
      policy.hasOwnDamage !== 'No' && (policy.odEndDate || policy.renewalDate || policy.validityDate),
      policy.hasThirdParty !== 'No' && policy.tpEndDate,
      policy.hasPaCover !== 'No' && policy.paEndDate,
    ].filter(Boolean).map(parseAnyDate).filter(Boolean) : [];
    const dueDate = ends.length ? new Date(Math.min(...ends.map(date => date.getTime()))) : null;
    const days = dueDate ? differenceInCalendarDays(dueDate, now) : null;
    const status = !policy ? 'missing' : days === null ? 'unknown' : days < 0 ? 'expired' : days <= 7 ? 'due' : 'active';
    return { car, policy, dueDate, days, status };
  });
  const categories = [
    { id: 'active', label: 'Active', color: '#2e7d36' },
    { id: 'due', label: 'Renewal due', color: '#b4cf78' },
    { id: 'expired', label: 'Expired', color: '#d49368' },
    { id: 'missing', label: 'Not added', color: '#e0b552' },
    { id: 'unknown', label: 'Date not available', color: '#b8c6b5' },
  ].map(category => ({ ...category, value: rows.filter(row => row.status === category.id).length }));
  const counts = Object.fromEntries(categories.map(category => [category.id, category.value]));
  return { rows, categories, counts, coverage: cars.length ? Math.round((counts.active + counts.due) / cars.length * 100) : 0 };
}

export function buildRepairStages(repairs, offers, deliveries) {
  const delivered = new Set(deliveries.filter(d => d.deliveryStatus === 'Delivery Submitted' || d.deliveredAt || d.actualDate3).map(d => d.repairNo));
  const stages = [
    { id: 'offer', label: 'Awaiting vendor offer', path: '/vendor-offers', color: '#a5bd7b', value: 0 },
    { id: 'approval', label: 'Awaiting approval', path: '/approvals', color: '#d3b56c', value: 0 },
    { id: 'delivery', label: 'Ready for delivery', path: '/delivery', color: '#628c61', value: 0 },
    { id: 'closed', label: 'Delivered / completed', path: '/delivery', color: '#244e35', value: 0 },
  ];
  repairs.forEach(repair => {
    const offer = offers.find(item => item.repairNo === repair.repairNo);
    const complete = repair.actualDate3 || delivered.has(repair.repairNo) || ['Delivered', 'Delivery Submitted', 'Payment Completed'].includes(repair.repairStatus);
    const approved = repair.actualDate2 || repair.repairStatus === 'Approved' || offer?.approvalStatus === 'Approved';
    const index = complete ? 3 : approved ? 2 : offer?.approvalStatus === 'Pending' ? 1 : 0;
    stages[index].value++;
  });
  return stages;
}

export function buildFirmDistribution(cars) {
  const groups = new Map();
  cars.forEach(car => {
    const label = car.firmName?.trim() || 'Unassigned';
    const entry = groups.get(key(label)) || { label, value: 0 };
    entry.value++;
    groups.set(key(label), entry);
  });
  return [...groups.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}
