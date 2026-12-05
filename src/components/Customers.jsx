// src/components/Customers.jsx
import React, { useEffect, useState, useRef } from 'react';
import Toast, { useToast } from './Toast';
import { printReceipt } from '../utils/receipt';
import { errorMessage } from '../utils/errors';
import Modal from './Modal';
import Icon from './Icon';
import { initialsOf } from '../utils/product';
import { useConfirm } from './ConfirmDialog';
import { formatMoney, formatDate, formatDateTime } from '../utils/format';

export default function Customers() {
  const [confirmDialog, confirm] = useConfirm();
  const [customers, setCustomers] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterActiveOnly, setFilterActiveOnly] = useState(false);
  const [loading, setLoading] = useState(false);

  // Add / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('add'); // 'add' or 'edit'
  const [formData, setFormData] = useState({
    id: null,
    name: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
    customer_type: 'retail'
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Customer Details / History Drawer state
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [purchases, setPurchases] = useState([]);
  const [loadingPurchases, setLoadingPurchases] = useState(false);

  // Sale Receipt Modal state
  const [inspectSale, setInspectSale] = useState(null);
  const [loadingSale, setLoadingSale] = useState(false);

  // Toast notification
  const [toast, showToast] = useToast();

  const searchTimeoutRef = useRef(null);
  const nameInputRef = useRef(null);


  useEffect(() => {
    loadCustomers();
  }, [filterActiveOnly]);

  // Safe programmatic focus when Add/Edit Customer modal opens
  useEffect(() => {
    if (modalOpen) {
      if (document.activeElement && document.activeElement !== nameInputRef.current) {
        try { document.activeElement.blur(); } catch (_) {}
      }
      const timer = setTimeout(() => {
        try {
          nameInputRef.current?.focus?.();
          nameInputRef.current?.select?.();
        } catch (_) {}
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [modalOpen]);

  function loadCustomers(query = searchQuery) {
    if (!window.api?.customers?.get) return;
    setLoading(true);
    window.api.customers.get({
      query: query,
      includeInactive: !filterActiveOnly
    })
      .then(res => {
        setCustomers(res || []);
      })
      .catch(err => {
        console.error('Error loading customers', err);
        showToast('Failed to load customers', 'error');
      })
      .finally(() => {
        setLoading(false);
      });
  }

  function handleSearchChange(e) {
    const val = e.target.value;
    setSearchQuery(val);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => {
      loadCustomers(val);
    }, 250);
  }

  function openAddModal() {
    if (document.activeElement?.blur) {
      try { document.activeElement.blur(); } catch (_) {}
    }
    setModalMode('add');
    setFormData({
      id: null,
      name: '',
      phone: '',
      email: '',
      address: '',
      notes: '',
      customer_type: 'retail'
    });
    setFormError('');
    setModalOpen(true);
  }

  function openEditModal(c) {
    if (document.activeElement?.blur) {
      try { document.activeElement.blur(); } catch (_) {}
    }
    setModalMode('edit');
    setFormData({
      id: c.id,
      name: c.name || '',
      phone: c.phone || '',
      email: c.email || '',
      address: c.address || '',
      notes: c.notes || '',
      customer_type: c.customer_type || 'retail'
    });
    setFormError('');
    setModalOpen(true);
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    if (!formData.name.trim()) {
      setFormError('Customer name is required');
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      if (modalMode === 'add') {
        await window.api.customers.add(formData);
        showToast('Customer added successfully', 'success');
      } else {
        await window.api.customers.update(formData);
        showToast('Customer updated successfully', 'success');
      }
      setModalOpen(false);
      loadCustomers();
      if (selectedCustomer && selectedCustomer.id === formData.id) {
        viewCustomerDetails({ ...selectedCustomer, ...formData });
      }
    } catch (err) {
      console.error('Customer save error', err);
      setFormError(errorMessage(err, 'Error saving customer'));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(c) {
    const newActiveState = c.is_active ? 0 : 1;
    const actionName = newActiveState ? 'activate' : 'deactivate';

    if (newActiveState === 0) {
      const confirmDeactivate = await confirm({
        title: 'Deactivate customer?',
        message: `"${c.name}" will no longer appear in the Sales customer list.\nAll of their past purchase history stays intact, and you can reactivate them at any time.`,
        confirmLabel: 'Deactivate',
        tone: 'danger'
      });
      if (!confirmDeactivate) return;
    }

    try {
      await window.api.customers.toggleActive(c.id, newActiveState);
      showToast(`Customer ${actionName}d successfully`, 'success');
      loadCustomers();
      if (selectedCustomer && selectedCustomer.id === c.id) {
        setSelectedCustomer(prev => ({ ...prev, is_active: newActiveState }));
      }
    } catch (err) {
      console.error('Error toggling customer status', err);
      showToast(errorMessage(err, 'Error changing customer status'), 'error');
    }
  }

  async function viewCustomerDetails(c) {
    setSelectedCustomer(c);
    setLoadingPurchases(true);
    try {
      const history = await window.api.customers.getPurchases(c.id);
      setPurchases(history || []);
    } catch (err) {
      console.error('Error loading purchase history', err);
      showToast('Failed to load purchase history', 'error');
    } finally {
      setLoadingPurchases(false);
    }
  }

  async function handleOpenSaleReceipt(saleId) {
    setLoadingSale(true);
    try {
      const sale = await window.api.sales.getDetails(saleId);
      setInspectSale(sale);
    } catch (err) {
      console.error('Error inspecting sale', err);
      showToast('Failed to load sale details', 'error');
    } finally {
      setLoadingSale(false);
    }
  }

  function printSaleReceipt(sale) {
    if (!sale) return;
    if (!printReceipt(sale)) {
      showToast('Could not open the print window', 'error');
    }
  }

  const money = formatMoney;

  return (
    <div className="page">
      <Toast toast={toast} />

      <header className="page-header">
        <div>
          <h1 className="page-title">Customers</h1>
          <p className="page-subtitle">Registered customers, their purchase history and spending.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openAddModal}>
          <Icon name="userPlus" /> Add Customer
        </button>
      </header>

      <section className="card stack" aria-label="Customer list">
        <div className="row-wrap between">
          <label className="search-box soft" style={{ flex: '1 1 320px' }}>
            <Icon name="search" />
            <input
              className="no-drag"
              placeholder="Search by customer name, phone, or email..."
              aria-label="Search customers"
              value={searchQuery}
              onChange={handleSearchChange}
              disabled={modalOpen || !!inspectSale}
              onFocus={e => e.target.select?.()}
            />
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={filterActiveOnly} onChange={e => setFilterActiveOnly(e.target.checked)} />
            Active only
          </label>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Phone</th>
                <th className="text-right">Orders</th>
                <th className="text-right">Total Spent</th>
                <th>Last Purchase</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={7} className="empty">Loading customers...</td></tr>}
              {!loading && customers.length === 0 && (
                <tr><td colSpan={7} className="empty">No customers found. Click <strong>Add Customer</strong> to create one.</td></tr>
              )}
              {!loading && customers.map(c => (
                <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => viewCustomerDetails(c)}>
                  <td>
                    <div className="row" style={{ gap: 12 }}>
                      <span className={`tile sm ${c.customer_type === 'wholesale' ? 'tint-purple' : 'tint-blue'}`}>{initialsOf(c.name)}</span>
                      <div style={{ minWidth: 0 }}>
                        <div className="row" style={{ gap: 6 }}>
                          <span className="cell-title">{c.name}</span>
                          {c.customer_type === 'wholesale'
                            ? <span className="badge badge-purple" style={{ fontSize: 11 }}>Wholesale</span>
                            : <span className="badge badge-info" style={{ fontSize: 11 }}>Retail</span>}
                        </div>
                        {c.email && <div className="cell-sub">{c.email}</div>}
                      </div>
                    </div>
                  </td>
                  <td>{c.phone || <span className="faint">—</span>}</td>
                  <td className="text-right num" style={{ fontWeight: 600 }}>{c.orders_count || 0}</td>
                  <td className="text-right num strong text-success">{money(c.total_spent)}</td>
                  <td className="muted">{c.last_purchase_date ? formatDate(c.last_purchase_date) : <span className="faint">Never</span>}</td>
                  <td>{c.is_active ? <span className="badge badge-success">Active</span> : <span className="badge badge-danger">Inactive</span>}</td>
                  <td onClick={e => e.stopPropagation()}>
                    <div className="actions">
                      <button type="button" className="icon-btn" onClick={() => viewCustomerDetails(c)} aria-label={`View ${c.name}`} title="View customer profile"><Icon name="eye" size={17} /></button>
                      <button type="button" className="icon-btn" onClick={() => openEditModal(c)} aria-label={`Edit ${c.name}`} title="Edit customer"><Icon name="edit" size={17} /></button>
                      <button
                        type="button"
                        className={`btn btn-sm ${c.is_active ? 'btn-danger-ghost' : 'btn-ghost text-success'}`}
                        onClick={() => handleToggleActive(c)}
                        title={c.is_active ? 'Deactivate Customer' : 'Reactivate Customer'}
                      >
                        {c.is_active ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Customer profile & purchase history (opens on View / row click) */}
      {selectedCustomer && (
        <Modal
          size="lg"
          title={selectedCustomer.name}
          icon={<span className={`tile ${selectedCustomer.customer_type === 'wholesale' ? 'tint-purple' : 'tint-blue'}`}>{initialsOf(selectedCustomer.name)}</span>}
          onClose={() => setSelectedCustomer(null)}
          footer={<>
            <button type="button" className="btn btn-secondary left" onClick={() => handleToggleActive(selectedCustomer)}>
              <Icon name="power" size={16} /> {selectedCustomer.is_active ? 'Deactivate' : 'Reactivate'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => openEditModal(selectedCustomer)}><Icon name="edit" size={16} /> Edit</button>
            <button type="button" className="btn btn-primary" onClick={() => setSelectedCustomer(null)}>Close</button>
          </>}
        >
          <div className="row-wrap" style={{ gap: 8 }}>
            {selectedCustomer.customer_type === 'wholesale'
              ? <span className="badge badge-purple">Wholesale Customer</span>
              : <span className="badge badge-info">Retail Customer</span>}
            {selectedCustomer.is_active ? <span className="badge badge-success">Active</span> : <span className="badge badge-danger">Inactive</span>}
            <span className="small faint">Member since {formatDate(selectedCustomer.created_at)}</span>
          </div>

          <div className="split" style={{ gap: 16 }}>
            <div style={{ flex: '1 1 300px', minWidth: 0 }}>
              <div className="detail-row"><span>Phone</span><span>{selectedCustomer.phone || '—'}</span></div>
              {selectedCustomer.email && <div className="detail-row"><span>Email</span><span>{selectedCustomer.email}</span></div>}
              {selectedCustomer.address && <div className="detail-row"><span>Address</span><span>{selectedCustomer.address}</span></div>}
              {selectedCustomer.notes && <div className="note-box" style={{ marginTop: 8 }}><strong>Notes:</strong> {selectedCustomer.notes}</div>}
            </div>
            <div className="grid-2" style={{ flex: '1 1 260px', alignSelf: 'flex-start' }}>
              <div className="card card-tight stat-card" style={{ background: 'var(--surface-2)' }}>
                <span className="stat-label">Total Orders</span>
                <span className="stat-value sm">{selectedCustomer.orders_count || purchases.length || 0}</span>
              </div>
              <div className="card card-tight stat-card" style={{ background: 'var(--surface-2)' }}>
                <span className="stat-label">Total Spent</span>
                <span className="stat-value sm text-success">{money(selectedCustomer.total_spent)}</span>
              </div>
            </div>
          </div>

          <div>
            <h3 className="card-title" style={{ marginBottom: 8 }}><Icon name="receipt" /> Purchase History</h3>
            <div style={{ maxHeight: 300, overflowY: 'auto' }}>
              {loadingPurchases && <div className="empty-state">Loading purchases...</div>}
              {!loadingPurchases && purchases.length === 0 && <div className="empty-state">No purchases recorded yet.</div>}
              {!loadingPurchases && purchases.map(p => (
                <button
                  key={p.id}
                  type="button"
                  className="list-row clickable"
                  style={{ width: '100%', border: 0, background: 'transparent', font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}
                  onClick={() => handleOpenSaleReceipt(p.id)}
                  title="View the full bill"
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>Sale #{p.id}</div>
                    <div className="small faint">{formatDateTime(p.date)} · {p.total_items || 0} {p.total_items === 1 ? 'item' : 'items'}</div>
                  </div>
                  <div className="text-right">
                    <div className="num strong">{money(p.total_amount)}</div>
                    <span className="small text-primary">View bill</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {/* Add / Edit Customer (opens only from Add Customer or Edit) */}
      {modalOpen && (
        <Modal
          title={modalMode === 'add' ? 'Add New Customer' : 'Edit Customer'}
          icon={<span className="modal-icon tint-blue"><Icon name={modalMode === 'add' ? 'userPlus' : 'edit'} /></span>}
          onClose={() => setModalOpen(false)}
          onSubmit={handleFormSubmit}
          footer={<>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : modalMode === 'add' ? 'Save Customer' : 'Update Customer'}</button>
          </>}
        >
          {formError && <div className="alert alert-error"><Icon name="alert" /><div className="grow">{formError}</div></div>}
          <label className="field">
            <span className="field-label">Customer Name *</span>
            <input ref={nameInputRef} className="input no-drag" required placeholder="e.g. Ali Raza" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} onFocus={e => e.target.select?.()} />
          </label>
          <div className="grid-2">
            <label className="field">
              <span className="field-label">Phone Number</span>
              <input className="input no-drag" placeholder="e.g. 03001234567" value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })} onFocus={e => e.target.select?.()} />
            </label>
            <label className="field">
              <span className="field-label">Customer Type</span>
              <select className="select no-drag" value={formData.customer_type || 'retail'} onChange={e => setFormData({ ...formData, customer_type: e.target.value })}>
                <option value="retail">Retail Customer (Default)</option>
                <option value="wholesale">Wholesale Customer</option>
              </select>
            </label>
          </div>
          <label className="field">
            <span className="field-label">Email</span>
            <input className="input no-drag" type="email" placeholder="e.g. ali@example.com" value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} onFocus={e => e.target.select?.()} />
          </label>
          <label className="field">
            <span className="field-label">Address</span>
            <input className="input no-drag" placeholder="e.g. Street 4, Sector G-9" value={formData.address} onChange={e => setFormData({ ...formData, address: e.target.value })} onFocus={e => e.target.select?.()} />
          </label>
          <label className="field">
            <span className="field-label">Notes</span>
            <textarea className="textarea no-drag" rows={2} placeholder="e.g. Regular wholesale buyer, prefer WhatsApp bill" value={formData.notes} onChange={e => setFormData({ ...formData, notes: e.target.value })} />
          </label>
        </Modal>
      )}

      {/* A past bill (opens on top of the profile) */}
      {inspectSale && (
        <Modal
          size="sm"
          title={`Sale #${inspectSale.id}`}
          icon={<span className="modal-icon tint-blue"><Icon name="receipt" /></span>}
          onClose={() => setInspectSale(null)}
          footer={<>
            <button type="button" className="btn btn-secondary" onClick={() => setInspectSale(null)}>Close</button>
            <button type="button" className="btn btn-primary" onClick={() => printSaleReceipt(inspectSale)}><Icon name="printer" size={16} /> Print Receipt</button>
          </>}
        >
          <div>
            <div className="detail-row"><span>Customer</span><span>{inspectSale.customer_name || 'Walk-in Customer'}</span></div>
            {inspectSale.customer_phone && <div className="detail-row"><span>Phone</span><span>{inspectSale.customer_phone}</span></div>}
            <div className="detail-row"><span>Pricing</span><span>{inspectSale.pricing_tier === 'wholesale' ? 'Wholesale' : 'Retail'}</span></div>
            <div className="detail-row"><span>Date</span><span>{formatDateTime(inspectSale.date)}</span></div>
          </div>
          <table className="table compact">
            <thead><tr><th>Item</th><th className="text-center">Qty</th><th className="text-right">Price</th><th className="text-right">Total</th></tr></thead>
            <tbody>
              {(inspectSale.items || []).map(item => (
                <tr key={item.id}>
                  <td><div style={{ fontWeight: 600 }}>{item.product_name}</div>{item.product_sku && <div className="cell-sub">{item.product_sku}</div>}</td>
                  <td className="text-center num">{item.quantity}</td>
                  <td className="text-right num">{money(item.unit_price)}</td>
                  <td className="text-right num strong">{money(item.quantity * item.unit_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row between" style={{ borderTop: '2px solid var(--text)', paddingTop: 10, fontSize: 16, fontWeight: 700 }}>
            <span>Total</span><span className="num">{money(inspectSale.total_amount)}</span>
          </div>
        </Modal>
      )}

      {confirmDialog}
    </div>
  );
}
