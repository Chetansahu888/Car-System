import { formatDate, formatDateTime } from '../../utils/dateUtils';
import { isChallanSubmitted } from '../../utils/challanWorkflow';
import Badge from '../ui/Badge';
import { openDocument } from '../../utils/fileUtils';
import { Pencil, Trash2 } from 'lucide-react';

const dateCell = value => value ? formatDate(value) : '—';
const timeCell = value => value ? formatDateTime(value) : '—';
const amountCell = value => value !== '' && value != null ? `₹${Number(value).toLocaleString('en-IN')}` : '—';

const ChallanDetailsTable = ({ rows, showHistory, canEdit, isAdmin, sendingChallan, onSubmit, onPayment, onEdit, onDelete }) => (
  <table className="data-table" style={{ minWidth: showHistory ? 3000 : 2200 }}>
    <thead><tr>
      <th>Saved At</th><th>Challan No</th><th>Vehicle ID</th><th>Car Name</th><th>Firm Name</th><th>Reg. No.</th><th>Fuel</th>
      <th>Date of Challan</th><th>Owner</th><th>Reason of Challan / Violation</th><th>Reason Details / Location Specifics</th><th>Driver Name</th><th>Driver Mobile</th>
      <th>Traffic Authority / City / State</th><th>Challan Status</th><th>Remarks / Responsible for Payment</th>
      {showHistory && <><th>Planned</th><th>Actual</th><th>Delay</th><th>Challan Copy</th><th>Amount</th><th>Payment Status</th><th>Payment Copy</th><th>Challan Amount</th><th>Payment Date</th><th>Transaction ID</th></>}
      <th>Action</th>
    </tr></thead>
    <tbody>{rows.map(ch => {
      const submitted = isChallanSubmitted(ch);
      return (
        <tr key={ch.id}>
          <td style={{ whiteSpace: 'nowrap' }}>{timeCell(ch.timestamp || ch.createdAt)}</td>
          <td style={{ fontFamily: 'monospace', fontWeight: 800, whiteSpace: 'nowrap' }}>{ch.challanNo || '—'}</td>
          <td style={{ fontFamily: 'monospace', color: '#059669', fontWeight: 700 }}>{ch.vehicleId || '—'}</td>
          <td style={{ fontWeight: 700, minWidth: 160 }}>{ch.carName || '—'}</td>
          <td>{ch.firmName || '—'}</td><td style={{ whiteSpace: 'nowrap' }}>{ch.registrationNo || '—'}</td><td>{ch.fuelType || '—'}</td>
          <td style={{ whiteSpace: 'nowrap' }}>{dateCell(ch.dateOfChallan)}</td>
          <td style={{ minWidth: 220, maxWidth: 300, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{ch.owner || '—'}</td>
          <td style={{ minWidth: 180, maxWidth: 300, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{ch.reasonCategory || ch.reasonOfChallan || '—'}</td>
          <td style={{ minWidth: 240, maxWidth: 350, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{ch.reasonDetails || '—'}</td>
          <td>{ch.driverName || '—'}</td><td style={{ whiteSpace: 'nowrap' }}>{ch.driverMobile || '—'}</td>
          <td style={{ minWidth: 180, whiteSpace: 'normal' }}>{ch.location || '—'}</td>
          <td><Badge label={submitted ? 'Complete' : 'Pending'} variant={submitted ? 'success' : 'warning'} /></td>
          <td style={{ minWidth: 180, whiteSpace: 'normal' }}>{ch.remarks || '—'}</td>
          {showHistory && <>
            <td style={{ whiteSpace: 'nowrap' }}>{dateCell(ch.plannedDate)}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{submitted ? timeCell(ch.actualDate) : '—'}</td>
            <td>{ch.delay ?? '—'}</td>
            <td>{ch.documentUrl ? <button type="button" className="btn btn-outline btn-xs" onClick={() => openDocument(ch.documentUrl, `Challan_${ch.challanNo}`)}>View Challan Copy</button> : '—'}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{amountCell(ch.challanAmount)}</td>
            <td><Badge label={ch.paymentStatus === 'Paid' ? 'Paid' : 'Done / Sent to Payment'} variant={ch.paymentStatus === 'Paid' ? 'success' : 'info'} /></td>
            <td>{ch.paymentReceipt ? <button type="button" className="btn btn-outline btn-xs" onClick={() => openDocument(ch.paymentReceipt, `Payment_${ch.challanNo}`)}>View Payment Copy</button> : '—'}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{amountCell(ch.challanAmount)}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{dateCell(ch.paymentDate)}</td>
            <td>{ch.transactionId || '—'}</td>
          </>}
          <td>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'nowrap', width: 'max-content' }}>
              {canEdit && !submitted && <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(sendingChallan)} onClick={() => onSubmit(ch)}>{sendingChallan === ch.id ? 'Submitting...' : 'Submit to Payment'}</button>}
              {submitted && <button type="button" className="btn btn-primary btn-sm" onClick={() => onPayment(ch)}>Open Payment</button>}
              {((canEdit && !submitted) || isAdmin) && <button type="button" className="btn btn-outline btn-sm" title="Edit challan" aria-label={`Edit challan ${ch.challanNo}`} style={{ width: 30, height: 30, padding: 0, flexShrink: 0 }} onClick={() => onEdit(ch, ch.vehicle)}><Pencil size={14} /></button>}
              {canEdit && !submitted && <button type="button" className="btn btn-outline btn-sm" title="Delete challan" aria-label={`Delete challan ${ch.challanNo}`} style={{ width: 30, height: 30, padding: 0, flexShrink: 0, color: '#dc2626', borderColor: '#fecaca' }} onClick={() => onDelete(ch.id)}><Trash2 size={14} /></button>}
            </div>
          </td>
        </tr>
      );
    })}</tbody>
  </table>
);

export default ChallanDetailsTable;
