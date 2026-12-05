// src/components/Suppliers.jsx
import React, { useEffect, useState, useRef } from 'react';
import Toast, { useToast } from './Toast';
import { errorMessage } from '../utils/errors';
import Modal from './Modal';
import Icon from './Icon';
import { initialsOf } from '../utils/product';
import { useConfirm } from './ConfirmDialog';
import { formatMoney, formatDate } from '../utils/format';

export default function Suppliers() {
  const [confirmDialog, confirm] = useConfirm();
  const [suppliers, setSuppliers] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterActiveOnly, setFilterActiveOnly] = useState(false);
  const [loading, setLoading] = useState(false);

  // Add / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('add'); // 'add' or 'edit'
  const [formData, setFormData] = useState({
    id: null,
    name: '',
    contact: '',
    phone: '',
    email: '',
    address: '',
    notes: ''
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Supplier Details & Products Supplied Drawer state
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [supplierProducts, setSupplierProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);

  // Delete Blocking Notice Modal state
  const [deleteNotice, setDeleteNotice] = useState({ show: false, message: '' });

  // Toast notification
  const [toast, showToast] = useToast();

  const searchTimeoutRef = useRef(null);
  const nameInputRef = useRef(null);


  useEffect(() => {
    loadSuppliers();
  }, [filterActiveOnly]);

  // Safe programmatic focus when Add/Edit Supplier modal opens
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

  function loadSuppliers(query = searchQuery) {
    if (!window.api?.suppliers?.get) return;
    setLoading(true);
    window.api.suppliers.get({
      query: query,
      includeInactive: !filterActiveOnly
    })
      .then(res => {
        setSuppliers(res || []);
      })
      .catch(err => {
        console.error('Error loading suppliers', err);
        showToast('Failed to load suppliers', 'error');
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
      loadSuppliers(val);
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
      contact: '',
      phone: '',
      email: '',
      address: '',
      notes: ''
    });
    setFormError('');
    setModalOpen(true);
  }

  function openEditModal(s) {
    if (document.activeElement?.blur) {
      try { document.activeElement.blur(); } catch (_) {}
    }
    setModalMode('edit');
    setFormData({
      id: s.id,
      name: s.name || '',
      contact: s.contact || '',
      phone: s.phone || '',
      email: s.email || '',
      address: s.address || '',
      notes: s.notes || ''
    });
    setFormError('');
    setModalOpen(true);
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    if (!formData.name.trim()) {
      setFormError('Company name is required');
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      if (modalMode === 'add') {
        await window.api.suppliers.add(formData);
        showToast('Supplier added successfully', 'success');
      } else {
        await window.api.suppliers.update(formData);
        showToast('Supplier updated successfully', 'success');
      }
      setModalOpen(false);
      loadSuppliers();
      if (selectedSupplier && selectedSupplier.id === formData.id) {
        viewSupplierDetails({ ...selectedSupplier, ...formData });
      }
    } catch (err) {
      console.error('Supplier save error', err);
      setFormError(errorMessage(err, 'Error saving supplier'));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(s) {
    const newActiveState = s.is_active ? 0 : 1;
    const actionName = newActiveState ? 'activate' : 'deactivate';

    if (newActiveState === 0) {
      const confirmDeactivate = await confirm({
        title: 'Deactivate supplier?',
        message: `"${s.name}" will no longer appear in the supplier list when adding products or purchases.\nProducts already linked to it stay linked, and you can reactivate it at any time.`,
        confirmLabel: 'Deactivate',
        tone: 'danger'
      });
      if (!confirmDeactivate) return;
    }

    try {
      await window.api.suppliers.toggleActive(s.id, newActiveState);
      showToast(`Supplier ${actionName}d successfully`, 'success');
      loadSuppliers();
      if (selectedSupplier && selectedSupplier.id === s.id) {
        setSelectedSupplier(prev => ({ ...prev, is_active: newActiveState }));
      }
    } catch (err) {
      console.error('Error toggling supplier status', err);
      showToast(errorMessage(err, 'Error changing supplier status'), 'error');
    }
  }

  async function handleDeleteSupplier(s) {
    // If supplier has active products according to frontend count
    if (s.products_count > 0) {
      setDeleteNotice({
        show: true,
        message: 'This supplier is attached to active products and cannot be deleted. Please remove or reassign those products first.'
      });
      return;
    }

    const confirmDelete = await confirm({
      title: 'Delete supplier?',
      message: `"${s.name}" will be permanently deleted. It has no active products.\nThis cannot be undone.`,
      confirmLabel: 'Delete',
      tone: 'danger'
    });
    if (!confirmDelete) return;

    try {
      await window.api.suppliers.delete(s.id);
      showToast('Supplier deleted permanently', 'success');
      loadSuppliers();
      if (selectedSupplier && selectedSupplier.id === s.id) {
        setSelectedSupplier(null);
      }
    } catch (err) {
      console.error('Error deleting supplier', err);
      if (err.hasProducts || err.hasPurchases || (err.message && (err.message.includes('cannot be permanently deleted') || err.message.includes('attached to active products') || err.message.includes('cannot be deleted')))) {
        setDeleteNotice({
          show: true,
          message: errorMessage(err, 'This supplier is attached to active products or purchases and cannot be deleted.')
        });
      } else {
        showToast(errorMessage(err, 'Failed to delete supplier'), 'error');
      }
    }
  }

  async function viewSupplierDetails(s) {
    setSelectedSupplier(s);
    setLoadingProducts(true);
    try {
      const prods = await window.api.suppliers.getProducts(s.id);
      setSupplierProducts(prods || []);
    } catch (err) {
      console.error('Error loading supplier products', err);
      showToast('Failed to load supplier products', 'error');
    } finally {
      setLoadingProducts(false);
    }
  }

  const money = formatMoney;

  return (
    <div className="page">
      <Toast toast={toast} />

      {/* Protected deletion message */}
      {deleteNotice.show && (
        <Modal
          size="sm"
          title="Cannot Delete Supplier"
          icon={<span className="modal-icon" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}><Icon name="alert" /></span>}
          onClose={() => setDeleteNotice({ show: false, message: '' })}
          footer={<button type="button" className="btn btn-primary" onClick={() => setDeleteNotice({ show: false, message: '' })}>Understood</button>}
        >
          <p className="muted" style={{ lineHeight: 1.55 }}>{deleteNotice.message}</p>
        </Modal>
      )}

      <header className="page-header">
        <div>
          <h1 className="page-title">Suppliers</h1>
          <p className="page-subtitle">Vendors and distributors, and the products each one supplies.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openAddModal}>
          <Icon name="plus" strokeWidth={2} /> Add Supplier
        </button>
      </header>

      <section className="card stack" aria-label="Supplier list">
        <div className="row-wrap between">
          <label className="search-box soft" style={{ flex: '1 1 320px' }}>
            <Icon name="search" />
            <input
              className="no-drag"
              placeholder="Search by company name, contact person, phone, or email..."
              aria-label="Search suppliers"
              value={searchQuery}
              onChange={handleSearchChange}
              disabled={modalOpen || deleteNotice.show}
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
                <th>Company</th>
                <th>Contact Person</th>
                <th>Phone</th>
                <th className="text-center">Products</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={6} className="empty">Loading suppliers...</td></tr>}
              {!loading && suppliers.length === 0 && (
                <tr><td colSpan={6} className="empty">No suppliers found. Click <strong>Add Supplier</strong> to create one.</td></tr>
              )}
              {!loading && suppliers.map(s => (
                <tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => viewSupplierDetails(s)}>
                  <td>
                    <div className="row" style={{ gap: 12 }}>
                      <span className="tile sm tint-teal">{initialsOf(s.name)}</span>
                      <div style={{ minWidth: 0 }}>
                        <div className="cell-title">{s.name}</div>
                        {s.email && <div className="cell-sub">{s.email}</div>}
                      </div>
                    </div>
                  </td>
                  <td>{s.contact || <span className="faint">—</span>}</td>
                  <td>{s.phone || <span className="faint">—</span>}</td>
                  <td className="text-center"><span className={`badge ${s.products_count > 0 ? 'badge-info' : 'badge-neutral'}`}>{s.products_count || 0}</span></td>
                  <td>{s.is_active ? <span className="badge badge-success">Active</span> : <span className="badge badge-danger">Inactive</span>}</td>
                  <td onClick={e => e.stopPropagation()}>
                    <div className="actions">
                      <button type="button" className="icon-btn" onClick={() => viewSupplierDetails(s)} aria-label={`View ${s.name}`} title="View supplier details"><Icon name="eye" size={17} /></button>
                      <button type="button" className="icon-btn" onClick={() => openEditModal(s)} aria-label={`Edit ${s.name}`} title="Edit supplier"><Icon name="edit" size={17} /></button>
                      <button
                        type="button"
                        className={`btn btn-sm ${s.is_active ? 'btn-danger-ghost' : 'btn-ghost text-success'}`}
                        onClick={() => handleToggleActive(s)}
                        title={s.is_active ? 'Deactivate Supplier' : 'Reactivate Supplier'}
                      >
                        {s.is_active ? 'Deactivate' : 'Reactivate'}
                      </button>
                      <button type="button" className="icon-btn danger" onClick={() => handleDeleteSupplier(s)} aria-label={`Delete ${s.name}`} title="Delete supplier"><Icon name="trash" size={17} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Supplier details & products supplied (opens on View / row click) */}
      {selectedSupplier && (
        <Modal
          size="lg"
          title={selectedSupplier.name}
          icon={<span className="tile tint-teal">{initialsOf(selectedSupplier.name)}</span>}
          onClose={() => setSelectedSupplier(null)}
          footer={<>
            <button type="button" className="btn btn-secondary left" onClick={() => handleToggleActive(selectedSupplier)}>
              <Icon name="power" size={16} /> {selectedSupplier.is_active ? 'Deactivate' : 'Reactivate'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => openEditModal(selectedSupplier)}><Icon name="edit" size={16} /> Edit</button>
            <button type="button" className="btn btn-primary" onClick={() => setSelectedSupplier(null)}>Close</button>
          </>}
        >
          <div className="row-wrap" style={{ gap: 8 }}>
            {selectedSupplier.is_active ? <span className="badge badge-success">Active</span> : <span className="badge badge-danger">Inactive</span>}
            <span className="small faint">Vendor since {formatDate(selectedSupplier.created_at)}</span>
          </div>

          <div className="split" style={{ gap: 16 }}>
            <div style={{ flex: '1 1 300px', minWidth: 0 }}>
              <div className="detail-row"><span>Contact Person</span><span>{selectedSupplier.contact || '—'}</span></div>
              <div className="detail-row"><span>Phone</span><span>{selectedSupplier.phone || '—'}</span></div>
              {selectedSupplier.email && <div className="detail-row"><span>Email</span><span>{selectedSupplier.email}</span></div>}
              {selectedSupplier.address && <div className="detail-row"><span>Address</span><span>{selectedSupplier.address}</span></div>}
              {selectedSupplier.notes && <div className="note-box" style={{ marginTop: 8 }}><strong>Notes:</strong> {selectedSupplier.notes}</div>}
            </div>
            <div className="card card-tight stat-card" style={{ flex: '0 1 200px', background: 'var(--surface-2)', alignSelf: 'flex-start' }}>
              <span className="stat-label">Associated Products</span>
              <span className="stat-value sm text-primary">{supplierProducts.length}</span>
            </div>
          </div>

          <div>
            <h3 className="card-title" style={{ marginBottom: 8 }}><Icon name="box" /> Products Supplied</h3>
            <div style={{ maxHeight: 320, overflowY: 'auto' }}>
              {loadingProducts && <div className="empty-state">Loading products...</div>}
              {!loadingProducts && supplierProducts.length === 0 && <div className="empty-state">No products currently linked to this supplier.</div>}
              {!loadingProducts && supplierProducts.length > 0 && (
                <table className="table compact">
                  <thead><tr><th>Product</th><th className="text-right">Stock</th><th className="text-right">Cost</th><th className="text-right">Price</th></tr></thead>
                  <tbody>
                    {supplierProducts.map(p => (
                      <tr key={p.id}>
                        <td><div style={{ fontWeight: 600 }}>{p.name}</div><div className="cell-sub">{p.category || 'General'}{p.sku ? ` · ${p.sku}` : ''}</div></td>
                        <td className="text-right num">{p.stock_qty}</td>
                        <td className="text-right num muted">{money(p.purchase_price)}</td>
                        <td className="text-right num strong text-success">{money(p.price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Add / Edit Supplier (opens only from Add Supplier or Edit) */}
      {modalOpen && (
        <Modal
          title={modalMode === 'add' ? 'Add New Supplier' : 'Edit Supplier'}
          icon={<span className="modal-icon tint-teal"><Icon name={modalMode === 'add' ? 'truck' : 'edit'} /></span>}
          onClose={() => setModalOpen(false)}
          onSubmit={handleFormSubmit}
          footer={<>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : modalMode === 'add' ? 'Save Supplier' : 'Update Supplier'}</button>
          </>}
        >
          {formError && <div className="alert alert-error"><Icon name="alert" /><div className="grow">{formError}</div></div>}
          <label className="field">
            <span className="field-label">Company Name *</span>
            <input ref={nameInputRef} className="input no-drag" required placeholder="e.g. Nestlé Pakistan" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} onFocus={e => e.target.select?.()} />
          </label>
          <div className="grid-2">
            <label className="field">
              <span className="field-label">Contact Person</span>
              <input className="input no-drag" placeholder="e.g. Ahmed Khan" value={formData.contact} onChange={e => setFormData({ ...formData, contact: e.target.value })} onFocus={e => e.target.select?.()} />
            </label>
            <label className="field">
              <span className="field-label">Phone Number</span>
              <input className="input no-drag" placeholder="e.g. 03001234567" value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })} onFocus={e => e.target.select?.()} />
            </label>
          </div>
          <label className="field">
            <span className="field-label">Email</span>
            <input className="input no-drag" type="email" placeholder="e.g. sales@nestle.com.pk" value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} onFocus={e => e.target.select?.()} />
          </label>
          <label className="field">
            <span className="field-label">Address</span>
            <input className="input no-drag" placeholder="e.g. Industrial Area, Lahore" value={formData.address} onChange={e => setFormData({ ...formData, address: e.target.value })} onFocus={e => e.target.select?.()} />
          </label>
          <label className="field">
            <span className="field-label">Notes</span>
            <textarea className="textarea no-drag" rows={2} placeholder="e.g. Main distributor for milk and dairy products" value={formData.notes} onChange={e => setFormData({ ...formData, notes: e.target.value })} />
          </label>
        </Modal>
      )}

      {confirmDialog}
    </div>
  );
}
