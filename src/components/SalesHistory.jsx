// src/components/SalesHistory.jsx
import React, { useEffect, useState, useMemo } from 'react';
import Toast, { useToast } from './Toast';
import { printReceipt, receiptText } from '../utils/receipt';
import { localDateString } from '../utils/date';
import { useStoreProfile } from '../config/store';
import Modal from './Modal';
import Icon from './Icon';
import { formatMoney, formatAmount, formatDateTime } from '../utils/format';

export default function SalesHistory({ onNavigate }) {
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(false);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('all'); // 'all', 'today', 'yesterday', 'week', 'month', 'custom'
  const [customStart, setCustomStart] = useState(() => localDateString());
  const [customEnd, setCustomEnd] = useState(() => localDateString());

  // Inspect Bill Modal state
  const [inspectSale, setInspectSale] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Toast notification state
  const [toast, showToast] = useToast();
  const shop = useStoreProfile();


  // Calculate start & end ISO strings based on dateFilter
  const dateRange = useMemo(() => {
    const now = new Date();

    if (dateFilter === 'today') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      return { start: start.toISOString(), end: end.toISOString() };
    }

    if (dateFilter === 'yesterday') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59, 999);
      return { start: start.toISOString(), end: end.toISOString() };
    }

    if (dateFilter === 'week') {
      const day = now.getDay();
      const diffToMonday = (day === 0 ? -6 : 1) - day;
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday, 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday + 6, 23, 59, 59, 999);
      return { start: start.toISOString(), end: end.toISOString() };
    }

    if (dateFilter === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
      return { start: start.toISOString(), end: end.toISOString() };
    }

    if (dateFilter === 'custom') {
      if (!customStart || !customEnd) return { start: null, end: null };
      const s = new Date(customStart + 'T00:00:00');
      const e = new Date(customEnd + 'T23:59:59.999');
      return { start: s.toISOString(), end: e.toISOString() };
    }

    return { start: null, end: null };
  }, [dateFilter, customStart, customEnd]);

  useEffect(() => {
    loadSales();
  }, [dateRange, searchQuery]);

  async function loadSales() {
    if (!window.api?.sales?.get) return;
    setLoading(true);
    try {
      const res = await window.api.sales.get({
        start: dateRange.start,
        end: dateRange.end,
        search: searchQuery.trim()
      });
      setSales(res || []);
    } catch (err) {
      console.error('Error loading sales history', err);
      showToast('Failed to load sales history', 'error');
    } finally {
      setLoading(false);
    }
  }

  // Calculate summary metrics for the currently filtered sales
  const summary = useMemo(() => {
    const count = sales.length;
    const totalRevenue = sales.reduce((sum, s) => sum + (Number(s.total_amount) || 0), 0);
    const avgBill = count > 0 ? totalRevenue / count : 0;
    return { count, totalRevenue, avgBill };
  }, [sales]);

  async function handleOpenDetails(saleId) {
    setLoadingDetails(true);
    try {
      const details = await window.api.sales.getDetails(saleId);
      if (details) {
        setInspectSale(details);
      } else {
        showToast('Bill details not found', 'error');
      }
    } catch (err) {
      console.error('Error loading sale details', err);
      showToast('Failed to load bill details', 'error');
    } finally {
      setLoadingDetails(false);
    }
  }

  // Copy the bill as plain text for WhatsApp / SMS
  function handleCopyText(s) {
    const text = receiptText(s);
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      showToast('Bill copied to clipboard! Ready to paste into WhatsApp/SMS.', 'success');
    }).catch(err => {
      console.error('Clipboard copy error', err);
      showToast('Failed to copy to clipboard', 'error');
    });
  }

  // Thermal / paper receipt (shared layout in src/utils/receipt.js)
  function handlePrintBill(s) {
    if (!s) return;
    if (!printReceipt(s)) {
      showToast('Popup blocked by browser/system. Please allow popups.', 'error');
    }
  }

  // Quick helper to directly print from table row
  async function handleDirectRowPrint(saleId) {
    try {
      const details = await window.api.sales.getDetails(saleId);
      if (details) {
        handlePrintBill(details);
      } else {
        showToast('Bill details not found', 'error');
      }
    } catch (err) {
      console.error('Print load error', err);
      showToast('Error preparing bill for printing', 'error');
    }
  }

  const money = formatMoney;

  return (
    <div className="page">
      <Toast toast={toast} />

      <header className="page-header">
        <div>
          <h1 className="page-title">Sales History</h1>
          <p className="page-subtitle">Find past bills, reprint receipts and copy bills for WhatsApp or SMS.</p>
        </div>
        {onNavigate && (
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('sales')}>
            <Icon name="cart" /> Open POS / New Sale
          </button>
        )}
      </header>

      {/* Totals for the current filter */}
      <section className="stats-grid" aria-label="Filtered totals">
        <div className="card stat-card">
          <div className="stat-top"><span className="stat-label">Filtered Bills</span><span className="stat-icon tint-slate"><Icon name="receipt" /></span></div>
          <div className="stat-value sm">{summary.count.toLocaleString()}</div>
        </div>
        <div className="card stat-card">
          <div className="stat-top"><span className="stat-label">Filtered Total Sales</span><span className="stat-icon tint-green"><Icon name="wallet" /></span></div>
          <div className="stat-value sm text-success">{money(summary.totalRevenue)}</div>
        </div>
        <div className="card stat-card">
          <div className="stat-top"><span className="stat-label">Average Bill Value</span><span className="stat-icon tint-blue"><Icon name="trendUp" /></span></div>
          <div className="stat-value sm">{money(summary.avgBill)}</div>
        </div>
      </section>

      <section className="card stack" aria-label="Bills">
        <div className="row-wrap between">
          <label className="search-box soft" style={{ flex: '1 1 300px' }}>
            <Icon name="search" />
            <input
              className="no-drag"
              placeholder="Search by Customer Name or Bill #..."
              aria-label="Search bills"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </label>
          <div className="segmented" role="group" aria-label="Date range" style={{ flexWrap: 'wrap' }}>
            {[
              { id: 'all', label: 'All Time' },
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: 'week', label: 'This Week' },
              { id: 'month', label: 'This Month' },
              { id: 'custom', label: 'Custom' }
            ].map(p => (
              <button key={p.id} type="button" className={dateFilter === p.id ? 'active' : ''} aria-pressed={dateFilter === p.id} onClick={() => setDateFilter(p.id)}>{p.label}</button>
            ))}
          </div>
        </div>

        {dateFilter === 'custom' && (
          <div className="row-wrap" style={{ paddingTop: 4 }}>
            <label className="row small muted">From
              <input className="input no-drag" type="date" style={{ width: 170, minHeight: 40 }} value={customStart} onChange={e => setCustomStart(e.target.value)} />
            </label>
            <label className="row small muted">To
              <input className="input no-drag" type="date" style={{ width: 170, minHeight: 40 }} value={customEnd} onChange={e => setCustomEnd(e.target.value)} />
            </label>
          </div>
        )}

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 90 }}>Bill #</th>
                <th>Date &amp; Time</th>
                <th>Customer</th>
                <th>Tier</th>
                <th className="text-center">Items</th>
                <th className="text-right">Total Amount</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="empty">Loading sales history...</td></tr>
              ) : sales.length === 0 ? (
                <tr><td colSpan={7} className="empty">
                  {searchQuery || dateFilter !== 'all' ? 'No bills match the current filter.' : 'No sales recorded yet. Completed sales will appear here.'}
                </td></tr>
              ) : (
                sales.map(s => {
                  const dateObj = new Date(s.date);
                  const isWalkIn = !s.customer_name || s.customer_name === 'Walk-in Customer';
                  return (
                    <tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => handleOpenDetails(s.id)}>
                      <td className="strong text-primary num">#{s.id}</td>
                      <td className="muted">{isNaN(dateObj.getTime()) ? s.date : formatDateTime(dateObj)}</td>
                      <td>{isWalkIn ? <span className="badge badge-neutral">Walk-in Customer</span> : <span className="cell-title">{s.customer_name}</span>}</td>
                      <td>{s.pricing_tier === 'wholesale' ? <span className="badge badge-purple">Wholesale</span> : <span className="badge badge-info">Retail</span>}</td>
                      <td className="text-center muted">{s.items_count !== undefined ? `${s.items_count} items (${s.total_quantity || 0} units)` : '—'}</td>
                      <td className="text-right num strong text-success">{money(s.total_amount)}</td>
                      <td onClick={e => e.stopPropagation()}>
                        <div className="actions">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleOpenDetails(s.id)} title="View complete bill details"><Icon name="eye" size={16} /> View Bill</button>
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => handleDirectRowPrint(s.id)} title="Print physical receipt"><Icon name="printer" size={16} /> Print</button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bill details & receipt preview (opens on View Bill / row click) */}
      {inspectSale && (
        <Modal
          title={`Customer Bill #${inspectSale.id}`}
          icon={<span className="modal-icon tint-blue"><Icon name="receipt" /></span>}
          onClose={() => setInspectSale(null)}
          footer={<>
            <button type="button" className="btn btn-secondary left" onClick={() => handleCopyText(inspectSale)} title="Copy the bill as text for WhatsApp / SMS"><Icon name="copy" size={16} /> Copy Text Bill</button>
            <button type="button" className="btn btn-secondary" onClick={() => setInspectSale(null)}>Close</button>
            <button type="button" className="btn btn-primary" onClick={() => handlePrintBill(inspectSale)}><Icon name="printer" size={16} /> Print Receipt</button>
          </>}
        >
          <div className="receipt">
            <div className="receipt-shop">
              {shop.name && <h3>{shop.name}</h3>}
              {shop.address && <div className="small muted">{shop.address}</div>}
              {shop.phone && <div className="small muted">{shop.phone}</div>}
            </div>
            <hr />
            <div style={{ lineHeight: 1.6, fontSize: 12 }}>
              <div><strong>Bill #:</strong> #{inspectSale.id}</div>
              <div><strong>Date:</strong> {formatDateTime(inspectSale.date)}</div>
              <div><strong>Customer:</strong> {inspectSale.customer_name || 'Walk-in Customer'}</div>
              {inspectSale.customer_phone && <div><strong>Phone:</strong> {inspectSale.customer_phone}</div>}
              {inspectSale.customer_address && <div><strong>Address:</strong> {inspectSale.customer_address}</div>}
              <div><strong>Pricing:</strong> {inspectSale.pricing_tier === 'wholesale' ? 'Wholesale' : 'Retail'}</div>
            </div>
            <hr />
            <table>
              <thead>
                <tr style={{ borderBottom: '1px dashed #9ca3af' }}>
                  <th style={{ textAlign: 'left' }}>Item</th>
                  <th style={{ textAlign: 'center' }}>Qty</th>
                  <th style={{ textAlign: 'right' }}>Price</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {(inspectSale.items || []).map((item, idx) => (
                  <tr key={idx}>
                    <td>
                      <div>{item.product_name || 'Product'}</div>
                      {item.product_sku && <span style={{ fontSize: 10, color: '#6b7280' }}>({item.product_sku})</span>}
                    </td>
                    <td style={{ textAlign: 'center' }}>{item.quantity}</td>
                    <td style={{ textAlign: 'right' }}>{formatAmount(item.unit_price)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatAmount((item.quantity || 0) * (item.unit_price || 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <hr />
            <div className="row between" style={{ fontSize: 16, fontWeight: 700 }}>
              <span>TOTAL:</span>
              <span className="text-success">{formatMoney(inspectSale.total_amount)}</span>
            </div>
            {shop.receiptFooter && (
              <>
                <hr />
                <div className="text-center small muted">{shop.receiptFooter}</div>
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
