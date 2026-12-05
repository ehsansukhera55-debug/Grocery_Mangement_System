// src/components/Dashboard.jsx
import React, { useEffect, useState } from 'react';
import Icon from './Icon';
import { localDateString } from '../utils/date';
import { APP_NAME, useStoreProfile } from '../config/store';
import { errorMessage } from '../utils/errors';
import Toast, { useToast } from './Toast';
import { useConfirm } from './ConfirmDialog';
import { formatMoney, formatDateTime } from '../utils/format';
import { daysSince } from './BackupSection';

const money = formatMoney;
const compact = n => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(Math.round(n)));

// The last 7 local days (oldest first), as ISO boundaries the backend can compare against
function lastSevenDays() {
  const now = new Date();
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i));
    const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999);
    return {
      label: i === 6 ? 'Today' : day.toLocaleDateString('en-US', { weekday: 'short' }),
      start: day.toISOString(),
      end: end.toISOString()
    };
  });
}

export default function Dashboard({ onNavigate }) {
  const [confirmDialog, confirm] = useConfirm();
  const [toast, showToast] = useToast();
  const shop = useStoreProfile();
  // Period filter: 'today' | 'week' | 'month' | 'custom'
  const [period, setPeriod] = useState('today');
  const [customStart, setCustomStart] = useState(() => localDateString());
  const [customEnd, setCustomEnd] = useState(() => localDateString());

  const [stats, setStats] = useState({
    // Period metrics
    periodSales: 0,
    periodProfit: 0,
    periodProductsSold: 0,
    periodTransactions: 0,
    lowStock: 0,

    // All-Time metrics
    totalSales: 0,
    totalProfit: 0,
    totalTransactions: 0,
    totalProducts: 0,
    totalCustomers: 0,
    totalSuppliers: 0,

    // When "Clear Dashboard Figures" was last used (null = never)
    dashboardResetAt: null
  });

  // Chart, top products, recent bills and low-stock list
  const [details, setDetails] = useState({ daily: [], topProducts: [], recentSales: [], lowStockItems: [] });

  // When the shop's data was last backed up (for the reminder below)
  const [lastBackupAt, setLastBackupAt] = useState(undefined); // undefined = not loaded yet
  useEffect(() => {
    window.api?.backup?.getInfo()
      .then(info => setLastBackupAt(info.lastAnyBackupAt || null))
      .catch(() => setLastBackupAt(undefined));
  }, []);

  const [loading, setLoading] = useState(true);
  const [loadingClear, setLoadingClear] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Calculate start and end ISO strings based on selected period
  function getDateRange(selectedPeriod, cStart, cEnd) {
    const now = new Date();

    if (selectedPeriod === 'today') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      return { startDate: start.toISOString(), endDate: end.toISOString() };
    }

    if (selectedPeriod === 'week') {
      const day = now.getDay();
      const diffToMonday = (day === 0 ? -6 : 1) - day;
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday, 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      return { startDate: start.toISOString(), endDate: end.toISOString() };
    }

    if (selectedPeriod === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      return { startDate: start.toISOString(), endDate: end.toISOString() };
    }

    if (selectedPeriod === 'custom') {
      const s = cStart ? new Date(`${cStart}T00:00:00.000`) : new Date(now.getFullYear(), now.getMonth(), 1);
      const e = cEnd ? new Date(`${cEnd}T23:59:59.999`) : now;
      return { startDate: s.toISOString(), endDate: e.toISOString() };
    }

    return { startDate: null, endDate: null };
  }

  async function loadDashboard(selectedPeriod = period, cStart = customStart, cEnd = customEnd) {
    try {
      setLoading(true);
      setErrorMsg('');
      const range = getDateRange(selectedPeriod, cStart, cEnd);

      if (window.api?.getDashboardStats) {
        const data = await window.api.getDashboardStats(range);
        setStats({
          periodSales: data.periodSales || 0,
          periodProfit: data.periodProfit || 0,
          periodProductsSold: data.periodProductsSold || 0,
          periodTransactions: data.periodTransactions || 0,
          lowStock: data.lowStock || 0,
          totalSales: data.totalSales || 0,
          totalProfit: data.totalProfit || 0,
          totalTransactions: data.totalTransactions || 0,
          totalProducts: data.totalProducts || 0,
          totalCustomers: data.totalCustomers || 0,
          totalSuppliers: data.totalSuppliers || 0,
          dashboardResetAt: data.dashboardResetAt || null
        });
      } else if (window.api?.getStats) {
        const s = await window.api.getStats();
        setStats(prev => ({
          ...prev,
          totalProducts: s.totalProducts || 0,
          lowStock: s.lowStock || 0,
          totalSales: s.totalSales || 0,
          totalProfit: s.totalProfit || 0,
          periodSales: s.totalSales || 0,
          periodProfit: s.totalProfit || 0
        }));
      }

      if (window.api?.stats?.getDashboardDetails) {
        const extra = await window.api.stats.getDashboardDetails({ days: lastSevenDays(), ...range });
        setDetails({
          daily: extra.daily || [],
          topProducts: extra.topProducts || [],
          recentSales: extra.recentSales || [],
          lowStockItems: extra.lowStockItems || []
        });
      }
    } catch (err) {
      console.error('Failed to load dashboard stats', err);
      setErrorMsg('Failed to load dashboard statistics. Please try refreshing.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (period !== 'custom') {
      loadDashboard(period);
    }
  }, [period]);

  function handleApplyCustom() {
    loadDashboard('custom', customStart, customEnd);
  }

  // Restarts the Dashboard's sales figures from zero. Nothing is deleted: bills stay in
  // Sales History and customer records, and stock is not changed.
  async function handleClearSales() {
    const confirmed = await confirm({
      title: 'Clear the Dashboard figures?',
      message: 'Sales, profit and transaction totals will start again from zero.\nPast bills stay in Sales History and customer records, and stock is not changed.',
      confirmLabel: 'Clear Figures',
      tone: 'warning'
    });
    if (!confirmed) return;

    try {
      setLoadingClear(true);
      await window.api.resetDashboard();
      await loadDashboard(period);

      setTimeout(() => {
        window.focus();
        document.activeElement?.blur?.();
      }, 100);
    } catch (err) {
      console.error('Failed to clear dashboard figures', err);
      showToast('Could not clear the Dashboard figures: ' + errorMessage(err, 'Unknown error'), 'error');
    } finally {
      setLoadingClear(false);
    }
  }

  const periodNote =
    period === 'today' ? 'Completed sales recorded today'
    : period === 'week' ? 'Completed sales recorded this week'
    : period === 'month' ? 'Completed sales recorded this month'
    : `From ${customStart} to ${customEnd}`;

  // After "Clear Dashboard Figures", sales figures count from that moment instead of all-time
  const clearedAtLabel = stats.dashboardResetAt
    ? formatDateTime(stats.dashboardResetAt)
    : null;

  const avgBill = stats.periodTransactions > 0 ? stats.periodSales / stats.periodTransactions : 0;
  const maxDay = Math.max(0, ...details.daily.map(d => d.total));
  const weekTotal = details.daily.reduce((sum, d) => sum + d.total, 0);
  const maxTop = Math.max(1, ...details.topProducts.map(p => p.quantity));
  const value = v => (loading ? '…' : v);
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="page">
      <Toast toast={toast} />
      <header className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">{today} · Here is how your shop is doing</p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-secondary" onClick={() => loadDashboard(period, customStart, customEnd)} title="Refresh the figures">
            <Icon name="refresh" /> Refresh
          </button>
          {onNavigate && (
            <button type="button" className="btn btn-primary" onClick={() => onNavigate('sales')}>
              <Icon name="plus" strokeWidth={2} /> New sale
            </button>
          )}
        </div>
      </header>

      {/* Backup reminder: only once the shop has data, and nothing saved for over a week */}
      {lastBackupAt !== undefined && !loading && (stats.totalProducts > 0 || stats.totalTransactions > 0) &&
        (lastBackupAt === null || daysSince(lastBackupAt) > 7) && (
        <div className="alert alert-warning">
          <Icon name="alert" />
          <div className="grow">
            <strong>Back up your data.</strong>{' '}
            {lastBackupAt === null
              ? "Your shop's data has never been backed up."
              : `Your shop's data was last backed up ${daysSince(lastBackupAt)} days ago.`}
            {' '}If this computer fails, a backup is the only way to get it back.
          </div>
          {onNavigate && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('settings')}>
              <Icon name="download" size={16} /> Back Up Now
            </button>
          )}
        </div>
      )}

      {/* First run: ask the shop to enter the details printed on receipts */}
      {shop.loaded && !shop.name && (
        <div className="alert alert-info">
          <Icon name="store" />
          <div className="grow"><strong>Welcome to {APP_NAME}!</strong> Add your shop name and phone number so they appear on your receipts.</div>
          {onNavigate && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('settings')}>
              <Icon name="settings" size={16} /> Set Up Shop Details
            </button>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="alert alert-error"><Icon name="alert" /><div className="grow">{errorMsg}</div></div>
      )}

      {/* Period selector */}
      <div className="row-wrap between">
        <div className="row-wrap">
          <div className="segmented" role="group" aria-label="Period">
            {[['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['custom', 'Custom']].map(([id, label]) => (
              <button key={id} type="button" className={period === id ? 'active' : ''} aria-pressed={period === id} onClick={() => setPeriod(id)}>{label}</button>
            ))}
          </div>
          {period === 'custom' && (
            <div className="row-wrap">
              <label className="row small muted">From
                <input type="date" className="input no-drag" style={{ width: 160, minHeight: 40 }} value={customStart} onChange={e => setCustomStart(e.target.value)} />
              </label>
              <label className="row small muted">To
                <input type="date" className="input no-drag" style={{ width: 160, minHeight: 40 }} value={customEnd} onChange={e => setCustomEnd(e.target.value)} />
              </label>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleApplyCustom}>Apply</button>
            </div>
          )}
        </div>
        <span className="small muted">{periodNote}</span>
      </div>

      {/* Key figures for the period */}
      <section className="stats-grid" aria-label="Key figures">
        <div className="card stat-card">
          <div className="stat-top"><span className="stat-label">{period === 'today' ? "Today's sales" : 'Sales'}</span><span className="stat-icon tint-blue"><Icon name="wallet" /></span></div>
          <div className="stat-value">{value(money(stats.periodSales))}</div>
          <div className="stat-foot">{stats.periodTransactions} completed {stats.periodTransactions === 1 ? 'sale' : 'sales'}</div>
        </div>
        <div className="card stat-card">
          <div className="stat-top"><span className="stat-label">{period === 'today' ? "Today's profit" : 'Gross profit'}</span><span className="stat-icon tint-green"><Icon name="trendUp" /></span></div>
          <div className={`stat-value ${stats.periodProfit < 0 ? 'text-danger' : ''}`}>{value(money(stats.periodProfit))}</div>
          <div className="stat-foot">Gross profit from these sales</div>
        </div>
        <div className="card stat-card">
          <div className="stat-top"><span className="stat-label">Bills</span><span className="stat-icon tint-purple"><Icon name="receipt" /></span></div>
          <div className="stat-value">{value(stats.periodTransactions)}</div>
          <div className="stat-foot">Average bill {money(avgBill)}</div>
        </div>
        <div className="card stat-card">
          <div className="stat-top"><span className="stat-label">Items sold</span><span className="stat-icon tint-amber"><Icon name="box" /></span></div>
          <div className="stat-value">{value(stats.periodProductsSold)}</div>
          <div className="stat-foot">Total units sold</div>
        </div>
      </section>

      <div className="split">
        {/* Last 7 days */}
        <section className="card wide" aria-label="Sales in the last 7 days">
          <div className="card-header">
            <h2 className="card-title">Sales — last 7 days</h2>
            <span className="small muted">Total <strong className="num" style={{ color: 'var(--text)' }}>{money(weekTotal)}</strong></span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 14, alignItems: 'end', height: 190, borderBottom: '1px solid var(--border)', padding: '0 4px' }}>
            {details.daily.map((d, i) => {
              const isToday = i === details.daily.length - 1;
              const h = maxDay > 0 ? Math.max(4, Math.round((d.total / maxDay) * 150)) : 4;
              return (
                <div key={d.label + i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }} title={`${d.label}: ${money(d.total)}`}>
                  <span className="small" style={{ fontSize: 11, color: isToday ? 'var(--primary-hover)' : 'var(--faint)', fontWeight: isToday ? 700 : 500 }}>{d.total > 0 ? compact(d.total) : ''}</span>
                  <div style={{ width: '100%', height: h, borderRadius: '8px 8px 0 0', background: isToday ? 'var(--primary)' : '#c9d8fd' }} />
                </div>
              );
            })}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 14, padding: '8px 4px 0', textAlign: 'center' }}>
            {details.daily.map((d, i) => (
              <span key={d.label + i} className="small" style={{ color: i === details.daily.length - 1 ? 'var(--primary-hover)' : 'var(--faint)', fontWeight: i === details.daily.length - 1 ? 700 : 500 }}>{d.label}</span>
            ))}
          </div>
          {!loading && weekTotal === 0 && <p className="small faint text-center" style={{ marginTop: 10 }}>No sales in the last 7 days yet.</p>}
        </section>

        {/* Low stock */}
        <section className="card narrow" aria-label="Low stock">
          <div className="card-header">
            <h2 className="card-title">Low stock {stats.lowStock > 0 && <span className="badge badge-warning">{stats.lowStock} {stats.lowStock === 1 ? 'item' : 'items'}</span>}</h2>
            {onNavigate && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('products', { stockFilter: 'low' })}>View all</button>}
          </div>
          {details.lowStockItems.length === 0 ? (
            <div className="empty-state"><Icon name="check" size={22} className="text-success" /><div style={{ marginTop: 6 }}>Everything is well stocked.</div></div>
          ) : (
            <div>
              {details.lowStockItems.map(p => (
                <button
                  type="button"
                  className="list-row clickable"
                  key={p.id}
                  onClick={() => onNavigate && onNavigate('products', { stockFilter: 'low' })}
                  title="Open Products, filtered to low stock"
                  style={{ width: '100%', border: 0, background: 'transparent', font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}
                >
                  <div>
                    <div className="strong" style={{ fontWeight: 600 }}>{p.name}</div>
                    <div className="small faint">Reorder at {p.reorder_level}</div>
                  </div>
                  {p.stock_qty <= 0
                    ? <span className="badge badge-danger">{p.stock_qty < 0 ? `${p.stock_qty} (oversold)` : 'Out of stock'}</span>
                    : <span className="badge badge-warning">{p.stock_qty} left</span>}
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="split">
        {/* Recent bills */}
        <section className="card wide" aria-label="Recent bills">
          <div className="card-header">
            <h2 className="card-title">Recent bills</h2>
            {onNavigate && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('sales-history')}>Sales history</button>}
          </div>
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr><th>Bill</th><th>Time</th><th>Customer</th><th className="text-right">Items</th><th className="text-right">Total</th></tr></thead>
              <tbody>
                {details.recentSales.length === 0 && (
                  <tr><td colSpan={5} className="empty">No bills yet. Completed sales will appear here.</td></tr>
                )}
                {details.recentSales.map(s => (
                  <tr key={s.id}>
                    <td className="strong text-primary">#{s.id}</td>
                    <td className="muted">{formatDateTime(s.date)}</td>
                    <td>
                      {s.customer_name || 'Walk-in Customer'}
                      {s.pricing_tier === 'wholesale' && <span className="badge badge-purple" style={{ marginLeft: 6 }}>Wholesale</span>}
                    </td>
                    <td className="text-right num">{s.total_quantity}</td>
                    <td className="text-right num strong">{money(s.total_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Top products */}
        <section className="card narrow" aria-label="Top products">
          <div className="card-header"><h2 className="card-title">Top products</h2><span className="small muted">This period</span></div>
          {details.topProducts.length === 0 ? (
            <div className="empty-state">No products sold in this period.</div>
          ) : (
            <div className="stack">
              {details.topProducts.map(p => (
                <div key={p.name}>
                  <div className="row between" style={{ fontSize: 14 }}><span style={{ fontWeight: 600 }}>{p.name}</span><span className="muted num">{p.quantity} sold</span></div>
                  <div className="progress" style={{ marginTop: 6 }}><div style={{ width: `${Math.round((p.quantity / maxTop) * 100)}%` }} /></div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Overall figures and store counts */}
      <section className="card" aria-label={clearedAtLabel ? 'Store overview since last cleared' : 'All-time store overview'}>
        <div className="card-header">
          <h2 className="card-title">{clearedAtLabel ? 'Store Overview Since Last Cleared' : 'All-Time Store Overview'}</h2>
          <span className="small muted">{clearedAtLabel ? `Sales figures since ${clearedAtLabel}` : 'Lifetime figures, not affected by the period'}</span>
        </div>
        <div className="stats-grid">
          <div className="stat-card"><span className="stat-label">Total Sales</span><span className="stat-value sm">{value(money(stats.totalSales))}</span></div>
          <div className="stat-card"><span className="stat-label">Total Profit</span><span className={`stat-value sm ${stats.totalProfit < 0 ? 'text-danger' : 'text-success'}`}>{value(money(stats.totalProfit))}</span></div>
          <div className="stat-card"><span className="stat-label">Total Transactions</span><span className="stat-value sm">{value(stats.totalTransactions)}</span></div>
        </div>
        <div className="row-wrap between" style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
          <div className="row-wrap" style={{ gap: 8 }}>
            <button type="button" className="chip" onClick={() => onNavigate && onNavigate('products')}><Icon name="box" size={16} /> {stats.totalProducts} products</button>
            <button type="button" className="chip" onClick={() => onNavigate && onNavigate('customers')}><Icon name="users" size={16} /> {stats.totalCustomers} customers</button>
            <button type="button" className="chip" onClick={() => onNavigate && onNavigate('suppliers')}><Icon name="truck" size={16} /> {stats.totalSuppliers} suppliers</button>
          </div>
          <div className="row-wrap">
            {clearedAtLabel && <span className="small text-warning">Last cleared: {clearedAtLabel}</span>}
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleClearSales} disabled={loadingClear} title="Start the Dashboard's sales figures again from zero. Bills, customers and stock are kept.">
              <Icon name="broom" size={16} /> {loadingClear ? 'Clearing...' : 'Clear Dashboard Figures'}
            </button>
          </div>
        </div>
      </section>

      {confirmDialog}
    </div>
  );
}
