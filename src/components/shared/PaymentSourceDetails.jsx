import { Eye } from 'lucide-react';
import Badge from '../ui/Badge';
import { openDocument } from '../../utils/fileUtils';

// Shows only why this payment is due: the key details from its source page
// (Repair / EMI / Insurance / Claim / Challan / Fastag) and the related bill/document.
export default function PaymentSourceDetails({ payment, details }) {
  const { purpose } = details;
  return (
    <div>
      <div style={{ padding: 16, background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 12, marginBottom: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 800, color: '#059669', textTransform: 'uppercase' }}>{details.type} Payment</div>
          <div style={{ fontWeight: 800, fontSize: 16, color: '#0f172a', marginTop: 2 }}>{details.uniqueNo}</div>
          <div style={{ fontSize: 13, color: '#475569', marginTop: 4 }}>
            {details.vehicleName || '—'}{details.vehicleId ? ` · ${details.vehicleId}` : ''}
            {details.toPayment ? ` · Pay to: ${details.toPayment}` : ''}
          </div>
        </div>
        <Badge label={payment.paymentStatus || 'Payment Pending'} variant={payment.paymentStatus === 'Payment Completed' ? 'success' : 'warning'} />
      </div>

      <section style={{ marginBottom: 18 }}>
        <h3 style={{ fontSize: 15, paddingBottom: 8, borderBottom: '1px solid #e2e8f0' }}>{purpose.title}</h3>
        {purpose.fields.length === 0 ? (
          <p style={{ color: '#64748b', fontSize: 13 }}>The {details.type.toLowerCase()} record for this payment could not be found.</p>
        ) : (
          <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, margin: '12px 0' }}>
            {purpose.fields.map(field => (
              <div key={field.label} style={{ background: '#f8fafc', borderRadius: 8, padding: 12, minWidth: 0 }}>
                <dt style={{ color: '#64748b', fontSize: 12 }}>{field.label}</dt>
                <dd style={{ margin: '5px 0 0', fontWeight: 700, fontSize: 13.5, color: '#0f172a', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{field.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {purpose.documents.length > 0 && (
        <section style={{ marginBottom: 18 }} aria-label="Bill and documents">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {purpose.documents.map(doc => (
              <button key={doc.url} type="button" className="btn btn-outline btn-sm" onClick={() => openDocument(doc.url, doc.name)}>
                <Eye size={14} /> {doc.label}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
