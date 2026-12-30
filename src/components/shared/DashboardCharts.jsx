import { useState } from 'react';
import { ArrowUpRight, Shield, Wrench, Building2, CreditCard, AlertTriangle, Radio } from 'lucide-react';

const formatCompactINR = (value) => {
  const num = Number(value) || 0;
  if (num >= 10000000) return `₹${(num / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`;
  if (num >= 100000) return `₹${(num / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  if (num >= 1000) return `₹${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `₹${Math.round(num).toLocaleString('en-IN')}`;
};

const formatFullINR = (value) => `₹${Math.round(Number(value) || 0).toLocaleString('en-IN')}`;

// ─── 1. Monthly Payment Cashflow Trend (Paid vs Pending) ──────────────────────
export const PaymentTrendChart = ({ trend, range, onRangeChange, onOpenPayments }) => {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const months = trend?.months || [];
  const maxVal = Math.max(1000, ...months.flatMap(m => [m.paid, m.pending]));

  const width = 620;
  const height = 228;
  const padL = 56;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;
  const step = months.length ? chartW / months.length : chartW;
  const barW = Math.min(18, Math.max(6, step * 0.28));
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const hovered = hoveredIdx !== null ? months[hoveredIdx] : null;
  const hasAnyDated = months.some(m => m.paid > 0 || m.pending > 0);

  return (
    <div className="dashboard-chart-card dashboard-chart-wide">
      <div className="dashboard-chart-head">
        <div>
          <h3 className="dashboard-chart-title">
            <CreditCard size={16} /> Payment Cashflow Trend
          </h3>
          <p className="dashboard-chart-sub">
            Monthly paid vs pending amount{trend?.undatedCount > 0 ? ` · ${trend.undatedCount} undated entr${trend.undatedCount === 1 ? 'y' : 'ies'} included in totals` : ''}
          </p>
        </div>
        <div className="dashboard-chart-actions">
          <div className="dashboard-range-toggle" role="tablist" aria-label="Payment chart range">
            {[6, 12].map(count => (
              <button
                key={count}
                type="button"
                role="tab"
                aria-selected={range === count}
                className={`dashboard-range-btn${range === count ? ' active' : ''}`}
                onClick={() => onRangeChange(count)}
              >
                {count}M
              </button>
            ))}
          </div>
          <button type="button" className="dashboard-link-btn" onClick={onOpenPayments}>
            Payments <ArrowUpRight size={13} />
          </button>
        </div>
      </div>

      <div className="dashboard-kpi-strip">
        <div className="dashboard-kpi-pill paid">
          <span className="dashboard-kpi-dot" style={{ background: '#2e7d36' }} />
          <div>
            <span className="dashboard-kpi-label">Paid Total ({trend?.paidCount || 0})</span>
            <strong className="dashboard-kpi-val">{formatFullINR(trend?.paidTotal)}</strong>
          </div>
        </div>
        <div className="dashboard-kpi-pill pending">
          <span className="dashboard-kpi-dot" style={{ background: '#d49368' }} />
          <div>
            <span className="dashboard-kpi-label">Pending Total ({trend?.pendingCount || 0})</span>
            <strong className="dashboard-kpi-val">{formatFullINR(trend?.pendingTotal)}</strong>
          </div>
        </div>
      </div>

      <div className="dashboard-svg-wrap" onMouseLeave={() => setHoveredIdx(null)}>
        {!hasAnyDated && (
          <div className="dashboard-chart-empty-hint">
            No dated monthly payment history yet for this period.
          </div>
        )}
        <svg viewBox={`0 0 ${width} ${height}`} className="dashboard-svg-chart" role="img" aria-label="Monthly paid and pending payments bar chart">
          <defs>
            <linearGradient id="sagePaidGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4f9b49" />
              <stop offset="100%" stopColor="#24572c" />
            </linearGradient>
            <linearGradient id="amberPendingGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e5b175" />
              <stop offset="100%" stopColor="#c97f4c" />
            </linearGradient>
          </defs>

          {ticks.map(t => {
            const y = padT + chartH - t * chartH;
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e6eee0" strokeDasharray={t === 0 ? undefined : '3 4'} />
                <text x={padL - 8} y={y + 4} textAnchor="end" className="dashboard-axis-text">
                  {formatCompactINR(maxVal * t)}
                </text>
              </g>
            );
          })}

          {months.map((m, i) => {
            const cx = padL + step * i + step / 2;
            const paidH = m.paid > 0 ? Math.max(4, (m.paid / maxVal) * chartH) : 0;
            const pendingH = m.pending > 0 ? Math.max(4, (m.pending / maxVal) * chartH) : 0;
            const isHovered = hoveredIdx === i;

            return (
              <g
                key={m.key}
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHoveredIdx(i)}
                onClick={onOpenPayments}
              >
                <rect
                  x={padL + step * i + 2}
                  y={padT}
                  width={Math.max(4, step - 4)}
                  height={chartH}
                  rx="8"
                  fill={isHovered ? '#eef5e8' : 'transparent'}
                />
                <rect
                  x={cx - barW - 2}
                  y={padT + chartH - paidH}
                  width={barW}
                  height={paidH}
                  rx="5"
                  fill="url(#sagePaidGrad)"
                  opacity={hoveredIdx === null || isHovered ? 1 : 0.45}
                />
                <rect
                  x={cx + 2}
                  y={padT + chartH - pendingH}
                  width={barW}
                  height={pendingH}
                  rx="5"
                  fill="url(#amberPendingGrad)"
                  opacity={hoveredIdx === null || isHovered ? 1 : 0.45}
                />
                <text x={cx} y={height - 10} textAnchor="middle" className={`dashboard-axis-text${isHovered ? ' active' : ''}`}>
                  {m.label}
                </text>
              </g>
            );
          })}
        </svg>

        {hovered && (
          <div className="dashboard-chart-tooltip" role="status">
            <strong>{hovered.fullLabel}</strong>
            <span>
              <i style={{ background: '#2e7d36' }} /> Paid: <b>{formatFullINR(hovered.paid)}</b> ({hovered.paidCount})
            </span>
            <span>
              <i style={{ background: '#c97f4c' }} /> Pending: <b>{formatFullINR(hovered.pending)}</b> ({hovered.pendingCount})
            </span>
          </div>
        )}
      </div>

      <div className="dashboard-legend-inline">
        <span><i style={{ background: '#2e7d36' }} /> Paid</span>
        <span><i style={{ background: '#d49368' }} /> Pending</span>
      </div>
    </div>
  );
};

// ─── 2. Insurance Coverage Donut Ring ─────────────────────────────────────────
export const InsuranceRingChart = ({ summary, totalVehicles, onOpenInsurance }) => {
  const [activeId, setActiveId] = useState(null);
  const categories = summary?.categories || [];
  const total = Math.max(1, totalVehicles || categories.reduce((sum, c) => sum + c.value, 0));
  const coverage = summary?.coverage ?? 0;

  const size = 176;
  const stroke = 20;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const segments = categories
    .filter(c => c.value > 0)
    .map(c => {
      const length = (c.value / total) * circumference;
      const gap = categories.filter(cat => cat.value > 0).length > 1 ? 3 : 0;
      const seg = { ...c, dashArray: `${Math.max(2, length - gap)} ${circumference}`, dashOffset: -offset };
      offset += length;
      return seg;
    });

  const activeSeg = categories.find(c => c.id === activeId);
  const coveredCount = (summary?.counts?.active || 0) + (summary?.counts?.due || 0);

  return (
    <div className="dashboard-chart-card">
      <div className="dashboard-chart-head">
        <div>
          <h3 className="dashboard-chart-title">
            <Shield size={16} /> Insurance Health
          </h3>
          <p className="dashboard-chart-sub">Each vehicle counted once by active cover</p>
        </div>
        <button type="button" className="dashboard-link-btn" onClick={onOpenInsurance}>
          Policies <ArrowUpRight size={13} />
        </button>
      </div>

      <div className="dashboard-ring-layout">
        <div className="dashboard-ring-wrap" onMouseLeave={() => setActiveId(null)}>
          <svg viewBox={`0 0 ${size} ${size}`} className="dashboard-ring-svg" role="img" aria-label={`Insurance coverage ${coverage} percent`}>
            <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#edf3e7" strokeWidth={stroke} />
            {segments.map(seg => (
              <circle
                key={seg.id}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={activeId === seg.id ? stroke + 4 : stroke}
                strokeDasharray={seg.dashArray}
                strokeDashoffset={seg.dashOffset}
                strokeLinecap="butt"
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
                opacity={activeId && activeId !== seg.id ? 0.35 : 1}
                style={{ transition: 'stroke-width 0.18s ease, opacity 0.18s ease', cursor: 'pointer' }}
                onMouseEnter={() => setActiveId(seg.id)}
                onClick={onOpenInsurance}
              />
            ))}
          </svg>
          <div className="dashboard-ring-center">
            {activeSeg ? (
              <>
                <span className="dashboard-ring-pct">{activeSeg.value}</span>
                <span className="dashboard-ring-lbl">{activeSeg.label}</span>
              </>
            ) : (
              <>
                <span className="dashboard-ring-pct">{coverage}%</span>
                <span className="dashboard-ring-lbl">{coveredCount}/{totalVehicles} covered</span>
              </>
            )}
          </div>
        </div>

        <div className="dashboard-ring-legend">
          {categories.map(cat => (
            <button
              key={cat.id}
              type="button"
              className={`dashboard-ring-item${activeId === cat.id ? ' active' : ''}`}
              onMouseEnter={() => setActiveId(cat.id)}
              onMouseLeave={() => setActiveId(null)}
              onClick={onOpenInsurance}
            >
              <span className="dashboard-ring-item-left">
                <i style={{ background: cat.color }} />
                <span>{cat.label}</span>
              </span>
              <strong>{cat.value}</strong>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

// ─── 3. Repair Workflow Pipeline ──────────────────────────────────────────────
export const RepairPipelineChart = ({ stages = [], onNavigate }) => {
  const total = stages.reduce((sum, s) => sum + s.value, 0);

  return (
    <div className="dashboard-chart-card">
      <div className="dashboard-chart-head">
        <div>
          <h3 className="dashboard-chart-title">
            <Wrench size={16} /> Repair Workflow Pipeline
          </h3>
          <p className="dashboard-chart-sub">{total} total repair job{total === 1 ? '' : 's'} across stages</p>
        </div>
        <button type="button" className="dashboard-link-btn" onClick={() => onNavigate('/car-repair')}>
          Repairs <ArrowUpRight size={13} />
        </button>
      </div>

      <div className="dashboard-pipeline-list">
        {stages.map((stage, index) => {
          const pct = total > 0 ? Math.round((stage.value / total) * 100) : 0;
          return (
            <button
              key={stage.id}
              type="button"
              className="dashboard-pipeline-row"
              onClick={() => onNavigate(stage.path)}
            >
              <div className="dashboard-pipeline-meta">
                <span className="dashboard-pipeline-label">
                  <span className="dashboard-pipeline-step">{index + 1}</span>
                  {stage.label}
                </span>
                <span className="dashboard-pipeline-count">
                  <strong>{stage.value}</strong>
                  <span>{pct}%</span>
                </span>
              </div>
              <div className="dashboard-bar-track">
                <div
                  className="dashboard-bar-fill"
                  style={{ width: `${stage.value > 0 ? Math.max(6, pct) : 0}%`, background: stage.color }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

// ─── 4. Fleet by Firm + Challan / Fastag Pulse ────────────────────────────────
export const FirmDistributionChart = ({ firms = [], totalVehicles, challanPending = 0, fastagStats, onNavigate }) => {
  const maxVal = Math.max(1, ...firms.map(f => f.value));
  const colors = ['#2e7d36', '#5c9c4e', '#8db96b', '#b4cf78', '#d49368'];

  return (
    <div className="dashboard-chart-card">
      <div className="dashboard-chart-head">
        <div>
          <h3 className="dashboard-chart-title">
            <Building2 size={16} /> Fleet by Firm
          </h3>
          <p className="dashboard-chart-sub">{totalVehicles} vehicle{totalVehicles === 1 ? '' : 's'} distributed across firms</p>
        </div>
        <button type="button" className="dashboard-link-btn" onClick={() => onNavigate('/purchase-car')}>
          Vehicles <ArrowUpRight size={13} />
        </button>
      </div>

      {firms.length === 0 ? (
        <div className="dashboard-chart-empty">No vehicles added yet.</div>
      ) : (
        <div className="dashboard-firm-list">
          {firms.slice(0, 6).map((firm, idx) => {
            const share = totalVehicles > 0 ? Math.round((firm.value / totalVehicles) * 100) : 0;
            const widthPct = Math.max(8, Math.round((firm.value / maxVal) * 100));
            return (
              <button
                key={firm.label}
                type="button"
                className="dashboard-firm-row"
                onClick={() => onNavigate('/purchase-car')}
              >
                <div className="dashboard-pipeline-meta">
                  <span className="dashboard-firm-name">{firm.label}</span>
                  <span className="dashboard-pipeline-count">
                    <strong>{firm.value}</strong>
                    <span>{share}%</span>
                  </span>
                </div>
                <div className="dashboard-bar-track">
                  <div
                    className="dashboard-bar-fill"
                    style={{ width: `${widthPct}%`, background: colors[idx % colors.length] }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="dashboard-mini-pulse">
        <button type="button" className="dashboard-mini-stat" onClick={() => onNavigate('/challans')}>
          <span className="dashboard-mini-icon warning"><AlertTriangle size={14} /></span>
          <div>
            <span className="dashboard-mini-label">Pending Challans</span>
            <strong>{challanPending}</strong>
          </div>
          <ArrowUpRight size={13} className="dashboard-mini-arrow" />
        </button>
        <button type="button" className="dashboard-mini-stat" onClick={() => onNavigate('/fastags')}>
          <span className="dashboard-mini-icon success"><Radio size={14} /></span>
          <div>
            <span className="dashboard-mini-label">
              Fastag {fastagStats?.dueCount > 0 ? `(${fastagStats.dueCount} due)` : 'Wallet'}
            </span>
            <strong>{formatCompactINR(fastagStats?.totalBalance || 0)}</strong>
          </div>
          <ArrowUpRight size={13} className="dashboard-mini-arrow" />
        </button>
      </div>
    </div>
  );
};
