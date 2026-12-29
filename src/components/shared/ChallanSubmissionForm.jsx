import { useState } from 'react';
import { formatDate } from '../../utils/dateUtils';

const ChallanSubmissionForm = ({ challan, submitting, onCancel, onSubmit }) => {
  const [amount, setAmount] = useState(challan.challanAmount || '');
  const [remarks, setRemarks] = useState(challan.remarks || '');

  return (
    <form onSubmit={event => {
      event.preventDefault();
      if (!submitting) onSubmit({ challanAmount: amount, remarks });
    }}>
      <fieldset disabled={submitting} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: 14, marginBottom: 18 }}>
          <strong>{challan.challanNo} · {challan.carName}</strong>
          <div style={{ marginTop: 6, fontSize: 12, color: '#475569' }}>{challan.vehicleId} · {challan.registrationNo} · {challan.firmName || '—'}</div>
          <div style={{ marginTop: 6, fontSize: 12 }}>Date: {formatDate(challan.dateOfChallan)} · Driver: {challan.driverName || '—'}</div>
          <div style={{ marginTop: 6, fontSize: 12, overflowWrap: 'anywhere' }}>Reason: {challan.reasonOfChallan || '—'}</div>
          <div style={{ marginTop: 6, fontSize: 12 }}>Authority: {challan.location || '—'}</div>
        </div>
        <div className="form-grid-2">
          <div className="form-group">
            <label htmlFor="submit-challan-amount" className="form-label">Challan Amount (₹) <span className="required">*</span></label>
            <input id="submit-challan-amount" type="number" className="form-input" min="0.01" step="0.01" required value={amount} onChange={event => setAmount(event.target.value)} />
          </div>
          <div className="form-group">
            <label htmlFor="submit-challan-status" className="form-label">Status after submission</label>
            <input id="submit-challan-status" className="form-input" value="Done / Sent to Payment" readOnly />
          </div>
        </div>
        <div className="form-group">
          <label htmlFor="submit-challan-remarks" className="form-label">Remarks / Responsible for Payment</label>
          <textarea id="submit-challan-remarks" className="form-input" rows={3} value={remarks} onChange={event => setRemarks(event.target.value)} />
        </div>
        <p style={{ fontSize: 12, color: '#64748b' }}>Confirming sends this challan to Payment and records the submission time in Actual. Payment confirmation will be recorded separately.</p>
        <div className="modal-footer">
          <button type="button" className="btn btn-outline" onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn btn-primary">{submitting ? 'Submitting...' : 'Confirm & Send to Payment'}</button>
        </div>
      </fieldset>
    </form>
  );
};

export default ChallanSubmissionForm;
