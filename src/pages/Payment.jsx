// pages/Payment.jsx
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFirmName } from '../hooks/useFirmName';
import {
  CreditCard, Search, Eye, X, ExternalLink, CheckCircle,
  Clock, FileText, ArrowUpRight, Copy, Check, Lock
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getDeliveries, getRepairs, getPayments, getPaymentSourceData,
  syncAllFromSheets, onStoreUpdate
} from '../store/dataStore';
import { resolvePaymentDetails, assignVehiclePayNumbers } from '../utils/paymentDetails';
import { openDocument } from '../utils/fileUtils';
import PaymentSourceDetails from '../components/shared/PaymentSourceDetails';
import { isEmiPayment, paymentReference, buildGooglePaymentFormUrl, getPaymentHistory } from '../utils/emiWorkflow';
import { isChallanPayment } from '../utils/challanWorkflow';
import { ITEMS_PER_PAGE } from '../constants';
import { useAuth, PAGE_KEYS } from '../context/AuthContext';
import ReadOnlyNotice from '../components/shared/ReadOnlyNotice';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';
import Pagination from '../components/ui/Pagination';
import EmptyState from '../components/ui/EmptyState';
import SpeedingCarLoader from '../components/ui/SpeedingCarLoader';

const Payment = () => {
  const [searchParams] = useSearchParams();
  const getFirmName = useFirmName();
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') === 'history' ? 'history' : 'pending'); // 'pending' | 'history'
  const [deliveries, setDeliveries] = useState([]);
  const [repairs, setRepairs] = useState([]);
  const [payments, setPayments] = useState([]);
  const [sourceData, setSourceData] = useState({});
  const [initialLoading, setInitialLoading] = useState(true);
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [page, setPage] = useState(1);
  const [viewModalDelivery, setViewModalDelivery] = useState(null);

  const load = useCallback(async (isInitial = false) => {
    if (isInitial) setInitialLoading(true);
    const [d, r, p, src] = await Promise.all([
      getDeliveries(),
      getRepairs(),
      getPayments(),
      getPaymentSourceData()
    ]);
    setDeliveries(d);
    setRepairs(r);
    setPayments(p);
    setSourceData(src);
    if (isInitial) setInitialLoading(false);
    syncAllFromSheets(true);
  }, []);

  useEffect(() => {
    load(true);
    const unsub = onStoreUpdate(() => {
      load(false);
    });
    return unsub;
  }, [load]);

  // Merge completed deliveries from Delivery of Car
  // All delivered repairs appear in Payment workflow
  const deliveredItems = deliveries.filter(d => d.deliveryStatus === 'Delivery Submitted' || d.deliveredAt || d.actualDate3);

  // Completed payment repair numbers
  const completedPaymentRepairNos = new Set(
    payments.filter(p => !isEmiPayment(p) && p.paymentStatus === 'Payment Completed').map(p => p.repairNo)
  );

  // Pending payments: Delivered but payment not completed
  const repairPendingPayments = deliveredItems.filter(d => !completedPaymentRepairNos.has(d.repairNo)).map(d => {
    const rep = repairs.find(r => r.repairNo === d.repairNo);
    return {
      ...d,
      vehicleName: d.vehicleName || rep?.carName || 'Vehicle',
      garageName: d.garageName || rep?.garageName || rep?.garage || '—',
      dateVehicleReceived: d.dateVehicleReceived || rep?.dateVehicleReceived || '',
      kmAtTimeOfRepair: d.kmAtTimeOfRepair || rep?.kmAtTimeOfRepair || '',
      serviceAmount: d.serviceAmount || rep?.serviceAmount || '',
      billAmount: d.billAmount || rep?.billAmount || '',
      billImage: d.billImage || rep?.billImage || '',
    };
  });

  const pendingPayments = [...repairPendingPayments, ...payments.filter(p => (isEmiPayment(p) || isChallanPayment(p)) && p.paymentStatus !== 'Payment Completed')];

  // History payments
  const historyPayments = getPaymentHistory(payments);

  // Sequential VPAY-0001... across all payable items (pending + history), oldest first
  const vehiclePayNumbers = useMemo(
    () => assignVehiclePayNumbers([...payments, ...deliveredItems]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [payments, deliveries]
  );
  const detailsOf = item => resolvePaymentDetails(item, { ...sourceData, vehiclePayNumbers });
  const matches = (p, q) => {
    if (!q) return true;
    const d = detailsOf(p);
    return [paymentReference(p), d.vehiclePayNo, d.uniqueNo, d.vehicleId, d.vehicleName, d.toPayment, getFirmName(p)]
      .some(v => String(v || '').toLowerCase().includes(q));
  };

  // Search filter
  const currentList = (activeTab === 'pending' ? pendingPayments : historyPayments)
    .filter(p => matches(p, search.toLowerCase()));

  const totalPages = Math.ceil(currentList.length / ITEMS_PER_PAGE) || 1;
  const pagedList = currentList.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const handlePaymentClick = (item) => {
    const d = detailsOf(item);
    const firmName = getFirmName(item) || d.firmName || '';
    // Opens the selected firm's own Google Payment Form, prefilled from this row
    const formUrl = buildGooglePaymentFormUrl(item, { firmName, uniqueNo: d.uniqueNo, toPayment: d.toPayment, amount: d.billAmount });
    if (!formUrl) {
      toast.error(`No Google Payment Form is set up for firm "${firmName}".`);
      return;
    }

    // Copy the Unique Number to clipboard for convenience
    const uniqueNo = d.uniqueNo || paymentReference(item);
    if (navigator.clipboard && uniqueNo) {
      navigator.clipboard.writeText(uniqueNo).catch(() => {});
    }

    toast.success(
      <span>
        Opening {firmName && firmName !== '—' ? `${firmName} ` : ''}Payment Form...<br />
        Unique No: <strong>{uniqueNo}</strong> | Payment To: <strong>{d.toPayment || '—'}</strong> | Bill: <strong>₹{d.billAmount || '0'}</strong>
      </span>,
      { duration: 4500 }
    );

    // Open Google Form in new tab
    window.open(formUrl, '_blank', 'noopener,noreferrer');
  };

  const { canEditPage } = useAuth();
  const canEdit = canEditPage(PAGE_KEYS.PAYMENT);

  return (
    <div>
      {!canEdit && <ReadOnlyNotice moduleName="Payment Processing" />}

      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Payment</h1>
          <p className="page-subtitle">Process repair bills, submitted EMI installments and challans via Google Payment Form</p>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
        <button
          className={`btn ${activeTab === 'pending' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => { setActiveTab('pending'); setPage(1); }}
          style={{
            fontWeight: 700, padding: '10px 20px', borderRadius: 10,
            display: 'inline-flex', alignItems: 'center', gap: 8,
            boxShadow: activeTab === 'pending' ? '0 4px 12px rgba(5,150,105,0.25)' : 'none'
          }}
        >
          <Clock size={17} />
          Pending Payment
          <span style={{
            background: activeTab === 'pending' ? '#ffffff' : '#ecfdf5',
            color: '#059669', padding: '2px 8px', borderRadius: 20,
            fontSize: 12, fontWeight: 800
          }}>
            {pendingPayments.length}
          </span>
        </button>

        <button
          className={`btn ${activeTab === 'history' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => { setActiveTab('history'); setPage(1); }}
          style={{
            fontWeight: 700, padding: '10px 20px', borderRadius: 10,
            display: 'inline-flex', alignItems: 'center', gap: 8,
            boxShadow: activeTab === 'history' ? '0 4px 12px rgba(5,150,105,0.25)' : 'none'
          }}
        >
          <CheckCircle size={17} />
          Payment History
          <span style={{
            background: activeTab === 'history' ? '#ffffff' : '#f1f5f9',
            color: activeTab === 'history' ? '#059669' : '#64748b',
            padding: '2px 8px', borderRadius: 20, fontSize: 12, fontWeight: 800
          }}>
            {historyPayments.length}
          </span>
        </button>
      </div>

      {/* Table Container */}
      <div className="data-table-container">
        <div className="filter-bar">
          <div className="search-wrapper">
            <Search size={14} className="search-icon" />
            <input
              className="search-input"
              placeholder={activeTab === 'pending' ? 'Search pending payments...' : 'Search payment history...'}
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
            />
          </div>
          {search && (
            <button className="btn btn-ghost btn-sm" onClick={() => setSearch('')}>
              <X size={14} /> Clear
            </button>
          )}
        </div>

        <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%' }}>
          {initialLoading && currentList.length === 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 0' }}>
              <SpeedingCarLoader size="medium" />
            </div>
          ) : pagedList.length === 0 ? (
            <EmptyState
              icon={CreditCard}
              title={activeTab === 'pending' ? 'No pending payments' : 'No payment history found'}
              message={activeTab === 'pending' ? 'No repair bills or completed EMI entries are awaiting payment.' : 'No payment records match your search.'}
            />
          ) : (
            <table className="data-table" style={{ minWidth: 1300 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ whiteSpace: 'nowrap' }}>Vehicle Pay Number</th>
                  <th style={{ whiteSpace: 'nowrap' }}>Unique Number</th>
                  <th style={{ whiteSpace: 'nowrap' }}>Vehicle Id</th>
                  <th style={{ whiteSpace: 'nowrap' }}>Firm Name</th>
                  <th style={{ whiteSpace: 'nowrap' }}>To Payment</th>
                  <th style={{ whiteSpace: 'nowrap' }}>Vehicle Name</th>
                  <th style={{ whiteSpace: 'nowrap' }}>Bill Amount</th>
                  <th style={{ whiteSpace: 'nowrap' }}>Bill Image</th>
                  <th style={{ whiteSpace: 'nowrap', textAlign: 'center' }}>View Details</th>
                  <th style={{ textAlign: 'center' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {pagedList.map(item => {
                  const d = detailsOf(item);
                  return (
                    <tr key={item.id || item.repairNo}>
                      <td>
                        <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0f172a', fontSize: 12.5, whiteSpace: 'nowrap' }}>{d.vehiclePayNo || "—"}</span>
                      </td>
                      <td>
                        <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#059669', fontSize: 13, whiteSpace: 'nowrap' }}>{d.uniqueNo || '—'}</span>
                        <div style={{ fontSize: 11, color: '#64748b' }}>{d.type}</div>
                      </td>
                      <td>
                        <span style={{ fontFamily: 'monospace', fontSize: 12.5, color: '#334155', whiteSpace: 'nowrap' }}>{d.vehicleId || '—'}</span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontWeight: 600, color: '#334155' }}>{getFirmName(item) || d.firmName || '—'}</td>
                      <td>
                        <span style={{ color: '#475569', fontWeight: 600, fontSize: 12.5 }}>{d.toPayment || '—'}</span>
                      </td>
                      <td style={{ fontWeight: 700, color: '#0f172a' }}>{d.vehicleName || '—'}</td>
                      <td style={{ fontWeight: 800, color: '#0f172a', fontSize: 14, whiteSpace: 'nowrap' }}>
                        {d.billAmount ? `₹${Number(d.billAmount).toLocaleString('en-IN')}` : '—'}
                      </td>
                      <td>
                        {d.billImage ? (
                          <button
                            type="button"
                            onClick={() => openDocument(d.billImage, d.uniqueNo || 'bill')}
                            className="btn btn-outline btn-xs"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700, whiteSpace: 'nowrap' }}
                          >
                            <Eye size={13} /> View Bill
                          </button>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: 12, whiteSpace: 'nowrap' }}>No bill</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => setViewModalDelivery(item)}
                          style={{ color: '#059669', background: '#ecfdf5', padding: '5px 10px', borderRadius: 8, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}
                        >
                          <FileText size={14} /> View Details
                        </button>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {activeTab === 'pending' ? (
                          <>
                            {canEdit ? (
                              <button
                                type="button"
                                onClick={() => handlePaymentClick(item)}
                                className="btn btn-primary btn-sm"
                                style={{ fontWeight: 800, padding: '7px 16px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 6, boxShadow: '0 3px 10px rgba(5,150,105,0.3)', whiteSpace: 'nowrap' }}
                              >
                                <CreditCard size={15} /> Payment <ArrowUpRight size={14} />
                              </button>
                            ) : (
                              <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>Payment Restricted</span>
                            )}
                          </>
                        ) : (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <Badge label={item.paymentStatus} variant="success" />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <Pagination
          currentPage={page}
          totalPages={totalPages}
          onPageChange={setPage}
          totalItems={currentList.length}
          itemsPerPage={ITEMS_PER_PAGE}
        />
      </div>

      {/* View Details Modal — full details from the source page (Repair / EMI / Insurance / ...) */}
      <Modal
        isOpen={!!viewModalDelivery}
        onClose={() => setViewModalDelivery(null)}
        title={viewModalDelivery ? `${detailsOf(viewModalDelivery).type} Details — ${detailsOf(viewModalDelivery).uniqueNo || paymentReference(viewModalDelivery)}` : ''}
        icon={CreditCard}
        size="lg"
      >
        {viewModalDelivery && (
          <div>
            <PaymentSourceDetails payment={viewModalDelivery} details={detailsOf(viewModalDelivery)} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
              <button type="button" className="btn btn-outline" onClick={() => setViewModalDelivery(null)}>Close</button>
            </div>
          </div>
        )}
      </Modal>

    </div>
  );
};

export default Payment;
