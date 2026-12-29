import { formatDate } from '../../utils/dateUtils';
import { buildEmiSchedule, filterEmiSchedule } from '../../utils/emiSchedule';
import { paymentReference } from '../../utils/emiWorkflow';
import Badge from '../ui/Badge';
import './EmiInstallments.css';

const money = value => `₹${Number(value || 0).toLocaleString('en-IN')}`;

const EmiInstallments = ({ car, payments, mode = 'pending', canPay, canEditPayment, onPay, onEditPayment, onOpenPayment }) => {
  const schedule = buildEmiSchedule(car, payments);
  const rows = filterEmiSchedule(schedule, mode);
  const awaiting = schedule.find(row => row.payment && !row.paid);

  return (
    <div className="emi-installments">
      <div className="emi-schedule-heading">
        <strong>{mode === 'paid' ? 'Paid installments' : mode === 'sent' ? 'Sent to Payment' : mode === 'all' ? 'Full EMI schedule' : 'Pending installments'} ({rows.length})</strong>
        <span>{car.hypothecationBank || 'Bank not recorded'} · Start: {formatDate(car.emiStartDate)} · Tenure: {car.totalEmis || '—'} months</span>
      </div>
      {mode === 'pending' && awaiting && (
        <div className="emi-schedule-heading" role="status">
          <span>EMI #{awaiting.installmentNo} is in Sent to Payment. Confirm it in Payment to enable the next installment action.</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onOpenPayment(awaiting.payment)}>Open submitted payment</button>
        </div>
      )}
      {rows.length === 0 ? <p>No installments in this view. Check the loan tenure and EMI start date in Edit EMI Details.</p> : (
        <div className="emi-schedule-scroll">
          <table className="data-table emi-schedule-table">
            <thead><tr><th>Installment</th><th>Due date</th><th>Amount</th><th>Status</th><th>Details / Action</th></tr></thead>
            <tbody>{rows.map(row => (
              <tr key={row.installmentNo}>
                <td>EMI #{row.installmentNo}</td>
                <td>{formatDate(row.dueDate)}</td>
                <td>{money(row.amount)}</td>
                <td><Badge label={row.status} variant={row.paid ? 'success' : row.status === 'Overdue' ? 'danger' : 'warning'} /></td>
                <td>
                  {row.payment ? (
                    <details className="emi-payment-details">
                      <summary>Payment details</summary>
                      <dl>
                        <dt>Reference</dt><dd>{paymentReference(row.payment)}</dd>
                        <dt>Payment status</dt><dd>{row.payment.paymentStatus}</dd>
                        <dt>Paid date</dt><dd>{row.paid ? formatDate(row.payment.paymentDate || row.payment.paidAt) : 'Awaiting confirmation'}</dd>
                        <dt>Payment mode</dt><dd>{row.payment.paymentMode || 'Not recorded'}</dd>
                        <dt>Transaction / UTR</dt><dd>{row.payment.transactionId || row.payment.utr || 'Not recorded'}</dd>
                        <dt>Remarks</dt><dd>{row.payment.notes || '—'}</dd>
                      </dl>
                      <div className="emi-schedule-actions">
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => onOpenPayment(row.payment)}>Open Payment</button>
                        {canEditPayment && row.paid && <button type="button" className="btn btn-outline btn-sm" onClick={() => onEditPayment(row.payment)}>Edit payment details</button>}
                      </div>
                    </details>
                  ) : row.paid ? (
                    <details className="emi-payment-details"><summary>Previously recorded paid</summary><p>Included in the saved paid EMI count. Individual payment date and reference were not recorded.</p></details>
                  ) : row.canProcess && canPay ? (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onPay(car)}>Pay / Process EMI #{row.installmentNo}</button>
                  ) : <span className="emi-schedule-note">{canPay ? 'Scheduled' : 'View only'}</span>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <p className="emi-schedule-note">Payment confirmation updates the paid count, balance and next due date. Future installments stay in this schedule until processed.</p>
    </div>
  );
};

export default EmiInstallments;
