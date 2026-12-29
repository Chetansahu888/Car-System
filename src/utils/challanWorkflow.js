import { normalizePaymentStatus } from './emiWorkflow.js';

export const isChallanPayment = payment => String(payment?.sourceType || '').toLowerCase() === 'challan';
export const isChallanSubmitted = challan =>
  ['completed', 'complete', 'submitted', 'senttopayment'].includes(String(challan?.challanStatus || '').toLowerCase().replace(/[^a-z]/g, ''))
  || String(challan?.paymentStatus || '').trim().toLowerCase() === 'done'
  || normalizePaymentStatus(challan?.paymentStatus) === 'Payment Completed';

export const createChallanPayment = (challan, timestamp) => {
  if (!challan.challanNo || !challan.vehicleId) throw new Error('Save the challan number and vehicle before submitting.');
  const amount = Number(String(challan.challanAmount || '').replace(/[^0-9.-]/g, ''));
  if (!(amount > 0)) throw new Error('Enter a valid challan amount before submitting.');
  return {
    id: `pay_challan_${challan.challanNo}`, paymentNo: challan.challanNo, sourceType: 'Challan',
    challanNo: challan.challanNo, vehicleId: challan.vehicleId, vehicleName: challan.carName,
    firmName: challan.firmName || '', garageName: challan.location || 'Traffic Challan',
    billAmount: String(amount), billImage: typeof challan.documentUrl === 'string' ? challan.documentUrl : challan.documentUrl?.url || '',
    dateOfChallan: challan.dateOfChallan || '', reasonOfChallan: challan.reasonOfChallan || '',
    driverName: challan.driverName || '', driverMobile: challan.driverMobile || '', location: challan.location || '',
    readyAt: isChallanSubmitted(challan) ? challan.actualDate || timestamp : timestamp, workflowStatus: 'Completed',
    paymentStatus: normalizePaymentStatus(challan.paymentStatus) === 'Payment Completed' ? 'Payment Completed' : 'Payment Pending',
    paymentDate: challan.paymentDate || '', paymentReceipt: challan.paymentReceipt || '',
    transactionId: challan.transactionId || '', timestamp, createdAt: timestamp,
  };
};

// Rebuild submitted tasks on another browser and apply confirmed payments once.
export const reconcileChallanPayments = (challans, payments) => {
  const result = [...payments];
  const updatedChallans = challans.map(challan => {
    let payment = result.find(p => isChallanPayment(p) && p.challanNo === challan.challanNo && p.vehicleId === challan.vehicleId);
    if (!payment && isChallanSubmitted(challan) && challan.challanNo && Number(challan.challanAmount) > 0) {
      payment = createChallanPayment(challan, challan.actualDate || challan.timestamp || '');
      result.push(payment);
    }
    if (!payment) return challan;
    const updated = { ...challan, challanStatus: 'Completed', actualDate: isChallanSubmitted(challan) ? challan.actualDate || payment.readyAt || '' : payment.readyAt || '' };
    if (normalizePaymentStatus(payment.paymentStatus) === 'Payment Completed') {
      updated.paymentStatus = 'Paid';
      updated.paymentDate = payment.paymentDate || payment.paidAt || challan.paymentDate || '';
      updated.paymentReceipt = payment.paymentReceipt || challan.paymentReceipt || '';
      updated.transactionId = payment.transactionId || challan.transactionId || '';
    }
    return Object.keys(updated).every(key => updated[key] === challan[key]) ? challan : updated;
  });
  return { challans: updatedChallans, payments: result };
};
