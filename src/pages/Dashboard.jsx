// pages/Dashboard.jsx
import { useEffect, useMemo, useState } from 'react';
import { createFirmNameResolver } from '../utils/firmNames';
import { useNavigate } from 'react-router-dom';
import {
  Car, Shield, AlertTriangle, Wrench, Store, CheckCircle,
  Truck, CreditCard, TrendingUp, Clock, XCircle,
  AlertCircle, Activity, ChevronRight,
  Bell, ArrowRight, ArrowUpRight, FileSpreadsheet
} from 'lucide-react';
import {
  getCars, getInsurance, getRepairs, getClaims,
  getVendorOffers, getDeliveries, getPayments, getChallans, getFastags,
  syncAllFromSheets, onStoreUpdate, hasEmiRecord
} from '../store/dataStore';
import { daysUntil, formatDate, calcEmiDetails } from '../utils/dateUtils';
import {
  buildPaymentTrend, buildInsuranceSummary, buildRepairStages, buildFirmDistribution
} from '../utils/dashboardMetrics';
import { isChallanSubmitted } from '../utils/challanWorkflow';
import { getFastagExpiryState, isFastagRenewed } from '../utils/fastagSheet';
import {
  PaymentTrendChart, InsuranceRingChart, RepairPipelineChart, FirmDistributionChart
} from '../components/shared/DashboardCharts';
import Badge from '../components/ui/Badge';
import SpeedingCarLoader from '../components/ui/SpeedingCarLoader';

const StatCard = ({ icon: Icon, label, value, sub, onClick, alert, tone = 'sage' }) => (
  <button
    type="button"
    className={`dashboard-metric tone-${tone}${alert ? ' needs-attention' : ''}`}
    onClick={onClick}
  >
    <span className="dashboard-metric-top">
      <span className="dashboard-metric-heading">
        <span className="dashboard-metric-icon"><Icon size={16} strokeWidth={2.1} /></span>
        <span>{label}</span>
      </span>
      <ArrowUpRight size={15} className="dashboard-metric-arrow" aria-hidden="true" />
    </span>
    <span className="dashboard-metric-value">{value}</span>
    <span className="dashboard-metric-foot">
      {sub && <span className="dashboard-metric-note">{sub}</span>}
      {alert && <span className="dashboard-metric-alert">Needs attention</span>}
    </span>
  </button>
);

const AlertBanner = ({ icon: Icon, children, type = 'warning' }) => (
  <div className={`alert-banner ${type}`} style={{ marginBottom: 12 }}>
    <Icon size={18} style={{ flexShrink: 0, marginTop: 1 }} />
    <span style={{ lineHeight: 1.5 }}>{children}</span>
  </div>
);

const Dashboard = () => {
  const navigate = useNavigate();
  const [data, setData] = useState({
    cars: [], insurance: [], repairs: [], claims: [],
    vendorOffers: [], deliveries: [], payments: [], challans: [], fastags: []
  });
  const [paymentRange, setPaymentRange] = useState(6);
  const [loading, setLoading] = useState(true);

  const load = async (isInitial = false) => {
    if (isInitial) setLoading(true);
    const [cars, insurance, repairs, claims, vendorOffers, deliveries, payments, challans, fastags] = await Promise.all([
      getCars(), getInsurance(), getRepairs(), getClaims(),
      getVendorOffers(), getDeliveries(), getPayments(), getChallans(), getFastags()
    ]);
    setData({ cars, insurance, repairs, claims, vendorOffers, deliveries, payments, challans, fastags });
    if (isInitial) setLoading(false);
    syncAllFromSheets(true);
  };

  useEffect(() => {
    load(true);
    const unsub = onStoreUpdate(() => {
      load(false);
    });
    return unsub;
  }, []);

  const { cars, insurance, repairs, claims, vendorOffers, deliveries, payments, challans, fastags } = data;
  const getFirmName = useMemo(() => createFirmNameResolver(cars, repairs), [cars, repairs]);
  const now = useMemo(() => new Date(), [data]);

  const paymentTrend = useMemo(
    () => buildPaymentTrend(payments, paymentRange, now),
    [payments, paymentRange, now]
  );
  const insuranceSummary = useMemo(
    () => buildInsuranceSummary(cars, insurance, now),
    [cars, insurance, now]
  );
  const repairStages = useMemo(
    () => buildRepairStages(repairs, vendorOffers, deliveries),
    [repairs, vendorOffers, deliveries]
  );
  const firmDistribution = useMemo(() => buildFirmDistribution(cars), [cars]);
  const challanPending = useMemo(
    () => challans.filter(ch => !isChallanSubmitted(ch)).length,
    [challans]
  );
  const fastagStats = useMemo(() => {
    const totalBalance = fastags.reduce((sum, ft) => sum + (Number(ft.balance) || 0), 0);
    const dueCount = fastags.filter(ft => {
      if (isFastagRenewed(ft)) return false;
      const exp = getFastagExpiryState(ft, now);
      return exp.state === 'expired' || exp.state === 'due_soon';
    }).length;
    return { totalBalance, dueCount, count: fastags.length };
  }, [fastags, now]);

  // ─── 1. Expected Delivery Date 2-Day Reminder Logic ─────────────────────────
  const deliveredRepairNos = new Set(
    deliveries.filter(d => d.deliveryStatus === 'Delivery Submitted' || d.deliveredAt || d.actualDate3).map(d => d.repairNo)
  );

  const deliveryDueAlerts = repairs.filter(r => {
    const isDelivered = !!(r.actualDate3 || deliveredRepairNos.has(r.repairNo) || r.repairStatus === 'Delivered' || r.repairStatus === 'Delivery Submitted' || r.repairStatus === 'Payment Completed');
    if (isDelivered) return false;

    const offer = vendorOffers.find(v => v.repairNo === r.repairNo);
    const expDate = r.expectedCompletionDate || offer?.expectedCompletionDate;
    if (!expDate) return false;

    const days = daysUntil(expDate);
    // Alert if 2 days or less remaining (today, tomorrow, in 2 days, or overdue)
    return days !== null && days <= 2;
  }).map(r => {
    const offer = vendorOffers.find(v => v.repairNo === r.repairNo);
    const expDate = r.expectedCompletionDate || offer?.expectedCompletionDate;
    const days = daysUntil(expDate);
    return {
      ...r,
      expectedCompletionDate: expDate,
      daysRemaining: days,
      garageName: r.garageName || offer?.garageName || r.garage || '—',
    };
  });

  // ─── 2. Insurance & Other Metrics (vehicle-once counts shared with donut) ───
  const totalInsuranceActive = insuranceSummary.counts.active;
  const renewalDue7Days = insuranceSummary.counts.due;
  const insuranceExpired = insuranceSummary.counts.expired;
  const insuranceNotAvailable = insuranceSummary.counts.missing;
  const activeRepairs = repairs.filter(r => !['Delivery Submitted', 'Payment Completed', 'Delivered'].includes(r.repairStatus)).length;
  const vendorPending = vendorOffers.filter(v => v.approvalStatus === 'Pending').length;
  const approvalPending = vendorOffers.filter(v => v.approvalStatus === 'Pending').length;
  const deliveryPending = repairs.filter(r => {
    const offer = vendorOffers.find(v => v.repairNo === r.repairNo);
    const isApproved = r.repairStatus === 'Approved' || offer?.approvalStatus === 'Approved' || r.actualDate2 || offer?.actualDate2;
    return isApproved && !deliveredRepairNos.has(r.repairNo);
  }).length;

  const paymentPending = paymentTrend.pendingCount;
  const paymentCompleted = paymentTrend.paidCount;

  // ─── 3. EMI Payment Reminders (Due in ≤ 7 Days or Overdue) ───────────────────
  const emiDueAlerts = cars.filter(c => hasEmiRecord(c)).map(c => {
    const emi = calcEmiDetails(c);
    return { car: c, emi };
  }).filter(item => item.emi && !item.emi.isCompleted && (item.emi.isDueSoon || item.emi.isOverdue));

  const cards = [
    { icon: Car, label: 'Total Vehicles', value: cars.length, path: '/purchase-car', tone: 'hero', sub: 'Registered fleet' },
    { icon: Bell, label: 'Delivery Due (≤ 2 Days)', value: deliveryDueAlerts.length, path: '/delivery', tone: deliveryDueAlerts.length > 0 ? 'amber' : 'teal', alert: deliveryDueAlerts.length > 0, sub: deliveryDueAlerts.length > 0 ? `${deliveryDueAlerts.length} Due Soon` : 'On Schedule' },
    { icon: Clock, label: 'EMI Due (≤ 7 Days)', value: emiDueAlerts.length, path: '/vehicle-emi', tone: emiDueAlerts.length > 0 ? 'amber' : 'teal', alert: emiDueAlerts.length > 0, sub: emiDueAlerts.length > 0 ? `${emiDueAlerts.length} Due Soon` : 'Up to Date' },
    { icon: Shield, label: 'Insurance Active', value: totalInsuranceActive, path: '/insurance', tone: 'sage' },
    { icon: Clock, label: '7-Day Renewal Due', value: renewalDue7Days, path: '/insurance', tone: renewalDue7Days > 0 ? 'amber' : 'sage', alert: renewalDue7Days > 0 },
    { icon: XCircle, label: 'Insurance Not Available', value: insuranceNotAvailable, path: '/insurance', tone: insuranceNotAvailable > 0 ? 'terracotta' : 'sage', alert: insuranceNotAvailable > 0 },
    { icon: Wrench, label: 'Active Repairs', value: activeRepairs, path: '/car-repair', tone: 'olive', sub: activeRepairs > 0 ? `${activeRepairs} In Progress` : 'All Clear' },
    { icon: AlertTriangle, label: 'Accident Claims', value: claims.length, path: '/accident-claims', tone: 'amber' },
    { icon: Store, label: 'Vendor Offers Pending', value: vendorPending, path: '/vendor-offers', tone: 'teal' },
    { icon: CheckCircle, label: 'Approval Pending', value: approvalPending, path: '/approvals', tone: approvalPending > 0 ? 'amber' : 'sage', alert: approvalPending > 0 },
    { icon: Truck, label: 'Pending Delivery', value: deliveryPending, path: '/delivery', tone: 'olive' },
    { icon: CreditCard, label: 'Payment Pending', value: paymentPending, path: '/payment', tone: paymentPending > 0 ? 'terracotta' : 'sage', alert: paymentPending > 0, sub: paymentPending > 0 ? undefined : 'All Cleared' },
    { icon: TrendingUp, label: 'Payment Completed', value: paymentCompleted, path: '/payment', tone: 'sage' },
  ];

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '60vh' }}>
        <SpeedingCarLoader size="medium" />
      </div>
    );
  }

  return (
    <div>
      {/* Page header */}
      <div style={{ marginBottom: 24, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 44, height: 44, borderRadius: 12,
            background: '#047857',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: 'none'
          }}>
            <Activity size={24} color="white" />
          </div>
          <div>
            <h1 className="page-title">Car Dashboard</h1>
            <p className="page-subtitle">Vehicles, upcoming deliveries, insurance and pending payments</p>
          </div>
        </div>

        <button
          onClick={() => navigate('/report')}
          className="btn btn-primary"
          style={{
            background: '#047857',
            display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px',
            borderRadius: 10, fontWeight: 700, fontSize: 13.5,
            boxShadow: 'none'
          }}
        >
          <FileSpreadsheet size={17} />
          <span>Vehicle 360° Report</span>
        </button>
      </div>

      {/* ─── 2-DAY DELIVERY REMINDER BANNER ─── */}
      {deliveryDueAlerts.length > 0 && (
        <div style={{
          background: '#fffbeb',
          border: '1px solid #fde68a', borderRadius: 10,
          padding: '16px 20px', marginBottom: 24,
          boxShadow: 'none',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexWrap: 'wrap', gap: 12
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{
              width: 42, height: 42, borderRadius: 12, background: '#92400e',
              display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white'
            }}>
              <Bell size={22} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#78350f', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>Delivery Reminder: {deliveryDueAlerts.length} Vehicle(s) Due Within 2 Days</span>
                <span style={{ fontSize: 11, background: '#92400e', color: 'white', padding: '2px 8px', borderRadius: 12, fontWeight: 700 }}>
                  URGENT
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: '#92400e', marginTop: 2 }}>
                {deliveryDueAlerts.map(d => `${d.repairNo} (${d.carName} — ${d.daysRemaining === 0 ? 'Today' : d.daysRemaining === 1 ? 'Tomorrow' : d.daysRemaining < 0 ? 'Overdue' : 'in 2 days'})`).join(' • ')}
              </div>
            </div>
          </div>

          <button
            onClick={() => navigate('/delivery')}
            className="btn btn-primary"
            style={{
              background: '#92400e', borderColor: '#78350f',
              display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700
            }}
          >
            <Truck size={15} /> Open Delivery Page <ArrowRight size={14} />
          </button>
        </div>
      )}

      {/* Action Required Alerts */}
      {(insuranceNotAvailable > 0 || renewalDue7Days > 0 || insuranceExpired > 0 || approvalPending > 0 || paymentPending > 0) && (
        <div style={{ marginBottom: 28 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#059669', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 12 }}>
            Needs attention
          </div>
          {renewalDue7Days > 0 && (
            <AlertBanner icon={Clock} type="warning">
              <strong>{renewalDue7Days} vehicle(s)</strong> are within the <strong>7-Day Renewal Window</strong> — <button onClick={() => navigate('/insurance')} style={{ background: 'none', border: 'none', color: '#92400e', textDecoration: 'underline', cursor: 'pointer', fontWeight: 700 }}>Update Renewal Now</button>
            </AlertBanner>
          )}
          {emiDueAlerts.length > 0 && (
            <AlertBanner icon={Bell} type="warning">
              <strong>{emiDueAlerts.length} vehicle EMI payment{emiDueAlerts.length > 1 ? 's' : ''}</strong> due in ≤ 7 days or overdue — <button onClick={() => navigate('/vehicle-emi')} style={{ background: 'none', border: 'none', color: '#92400e', textDecoration: 'underline', cursor: 'pointer', fontWeight: 700 }}>Review EMI Schedule</button>
            </AlertBanner>
          )}
          {insuranceExpired > 0 && (
            <AlertBanner icon={XCircle} type="danger">
              <strong>{insuranceExpired} vehicle(s)</strong> have expired insurance policies — <button onClick={() => navigate('/insurance')} style={{ background: 'none', border: 'none', color: '#b91c1c', textDecoration: 'underline', cursor: 'pointer', fontWeight: 700 }}>Renew Immediately</button>
            </AlertBanner>
          )}
          {insuranceNotAvailable > 0 && (
            <AlertBanner icon={XCircle} type="danger">
              {insuranceNotAvailable} vehicle{insuranceNotAvailable > 1 ? 's have' : ' has'} no insurance — <button onClick={() => navigate('/insurance')} style={{ background: 'none', border: 'none', color: '#b91c1c', textDecoration: 'underline', cursor: 'pointer', fontWeight: 700 }}>Add Policy</button>
            </AlertBanner>
          )}
          {approvalPending > 0 && (
            <AlertBanner icon={AlertCircle} type="warning">
              {approvalPending} vendor offer{approvalPending > 1 ? 's' : ''} awaiting approval — <button onClick={() => navigate('/approvals')} style={{ background: 'none', border: 'none', color: '#92400e', textDecoration: 'underline', cursor: 'pointer', fontWeight: 700 }}>Review Now</button>
            </AlertBanner>
          )}
          {paymentPending > 0 && (
            <AlertBanner icon={CreditCard} type="info">
              {paymentPending} payment{paymentPending > 1 ? 's' : ''} pending — <button onClick={() => navigate('/payment')} style={{ background: 'none', border: 'none', color: '#065f46', textDecoration: 'underline', cursor: 'pointer', fontWeight: 700 }}>Process Payments</button>
            </AlertBanner>
          )}
        </div>
      )}

      <section aria-labelledby="fleet-overview-title" className="dashboard-overview">
        <h2 id="fleet-overview-title" className="dashboard-section-title">Fleet overview</h2>
        <div className="dashboard-metrics">
          {[0, 1, 2, 6, 11].map(index => (
            <StatCard key={cards[index].label} {...cards[index]} onClick={() => navigate(cards[index].path)} />
          ))}
        </div>

        {/* Interactive Analytics & Charts */}
        <h2 className="dashboard-section-title">Fleet analytics & insights</h2>
        <div className="dashboard-charts-grid">
          <PaymentTrendChart
            trend={paymentTrend}
            range={paymentRange}
            onRangeChange={setPaymentRange}
            onOpenPayments={() => navigate('/payment')}
          />
          <InsuranceRingChart
            summary={insuranceSummary}
            totalVehicles={cars.length}
            onOpenInsurance={() => navigate('/insurance')}
          />
          <RepairPipelineChart
            stages={repairStages}
            onNavigate={navigate}
          />
          <FirmDistributionChart
            firms={firmDistribution}
            totalVehicles={cars.length}
            challanPending={challanPending}
            fastagStats={fastagStats}
            onNavigate={navigate}
          />
        </div>

        <h2 className="dashboard-section-title">Insurance, claims & approvals</h2>
        <div className="dashboard-metrics dashboard-metrics-secondary">
          {cards.filter((_, index) => ![0, 1, 2, 6, 11].includes(index)).map(card => (
            <StatCard key={card.label} {...card} onClick={() => navigate(card.path)} />
          ))}
        </div>
      </section>

      <div className="dashboard-detail-grid">
        
        {/* Delivery Reminders Card */}
        <div className="section-card" style={{ border: deliveryDueAlerts.length > 0 ? '1.5px solid #fde68a' : '1px solid #e2f0e7' }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a', marginBottom: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Bell size={18} color="#92400e" /> Expected Delivery Reminders
            </span>
            <button className="btn btn-outline btn-xs" onClick={() => navigate('/delivery')}>
              View Deliveries <ChevronRight size={12} />
            </button>
          </div>

          {deliveryDueAlerts.length === 0 ? (
            <div style={{ fontSize: 13, color: '#94a3b8', textAlign: 'center', padding: '32px 0' }}>
              No vehicles due for delivery in the next 2 days.
            </div>
          ) : (
            deliveryDueAlerts.map(item => {
              const days = item.daysRemaining;
              const badgeVariant = days < 0 ? 'danger' : (days === 0 ? 'danger' : (days === 1 ? 'warning' : 'info'));
              const badgeText = days < 0 ? `Overdue by ${Math.abs(days)}d` : (days === 0 ? 'Due Today' : (days === 1 ? 'Due Tomorrow' : 'Due in 2 days'));

              return (
                <div key={item.repairNo} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  flexWrap: 'wrap', gap: 10,
                  padding: '12px 0', borderBottom: '1px solid #f1f5f9'
                }}>
                  <div style={{ minWidth: 0, flex: '1 1 180px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#059669', fontSize: 13 }}>{item.repairNo}</span>
                      <span style={{ fontWeight: 700, color: '#0f172a', fontSize: 13.5 }}>{item.carName}</span>
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                      Firm Name: <strong>{getFirmName(item)}</strong> | Garage: <strong>{item.garageName}</strong> | Exp Date: <strong>{formatDate(item.expectedCompletionDate)}</strong>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Badge label={badgeText} variant={badgeVariant} />
                    <button
                      className="btn btn-primary btn-xs"
                      onClick={() => navigate('/delivery')}
                      style={{ padding: '4px 8px', fontSize: 11.5, fontWeight: 700 }}
                    >
                      Deliver
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Insurance Quick Status */}
        <div className="section-card">
          <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a', marginBottom: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Insurance Quick Status</span>
            <button className="btn btn-outline btn-xs" onClick={() => navigate('/insurance')}>
              View All <ChevronRight size={12} />
            </button>
          </div>
          {cars.length === 0 ? (
            <div style={{ fontSize: 13, color: '#94a3b8', textAlign: 'center', padding: '32px 0' }}>No vehicles in fleet</div>
          ) : (
            insuranceSummary.rows.slice(0, 5).map(({ car, days, status }) => {
              return (
                <div key={car.vehicleId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid #f1f5f9', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>{car.carName}</div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>{car.vehicleId} · {car.registrationNo}</div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>Firm Name: {car.firmName || '—'}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {status === 'missing' ? <Badge label="Not Available" variant="danger" /> :
                     status === 'expired' ? <Badge label="Expired" variant="danger" /> :
                     status === 'due' ? <Badge label={`Due in ${days}d`} variant="warning" /> :
                     status === 'unknown' ? <Badge label="No Expiry Date" variant="gray" /> :
                     days !== null && days <= 30 ? <Badge label={`${days}d left`} variant="warning" /> :
                     <Badge label="Active" variant="success" />}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* EMI Reminders Card */}
        <div className="section-card" style={{ border: emiDueAlerts.length > 0 ? '1.5px solid #a7f3d0' : '1px solid #e2f0e7' }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a', marginBottom: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Clock size={18} color="#059669" /> EMI Payment Reminders
            </span>
            <button className="btn btn-outline btn-xs" onClick={() => navigate('/vehicle-emi')}>
              View Vehicles <ChevronRight size={12} />
            </button>
          </div>

          {emiDueAlerts.length === 0 ? (
            <div style={{ fontSize: 13, color: '#94a3b8', textAlign: 'center', padding: '32px 0' }}>
              ✓ All vehicle EMI installments are up to date! No payments due in 7 days.
            </div>
          ) : (
            emiDueAlerts.map(({ car, emi }) => {
              const days = emi.daysUntilNextEmi;
              const badgeVariant = emi.isOverdue ? 'danger' : (days === 0 ? 'danger' : (days <= 3 ? 'warning' : 'info'));
              const badgeText = emi.isOverdue ? `Overdue by ${Math.abs(days)}d` : (days === 0 ? 'Due Today' : `Due in ${days}d`);
              const emiAmountFormatted = emi.emiAmount > 0 ? `₹${emi.emiAmount.toLocaleString('en-IN')}` : (car.emiAmount || '—');

              return (
                <div key={car.vehicleId} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  flexWrap: 'wrap', gap: 10,
                  padding: '12px 0', borderBottom: '1px solid #f1f5f9'
                }}>
                  <div style={{ minWidth: 0, flex: '1 1 180px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#059669', fontSize: 13 }}>{car.vehicleId}</span>
                      <span style={{ fontWeight: 700, color: '#0f172a', fontSize: 13.5 }}>{car.carName}</span>
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                      Firm Name: <strong>{car.firmName || '—'}</strong> | EMI: <strong>{emiAmountFormatted}</strong> | Bank: <strong>{car.hypothecationBank || '—'}</strong> | Due: <strong>{formatDate(emi.nextEmiDate)}</strong>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Badge label={badgeText} variant={badgeVariant} />
                    <button
                      className="btn btn-primary btn-xs"
                      onClick={() => navigate('/vehicle-emi')}
                      style={{ padding: '4px 8px', fontSize: 11.5, fontWeight: 700 }}
                    >
                      View
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
