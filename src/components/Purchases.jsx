// src/components/Purchases.jsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Toast, { useToast } from './Toast';
import { localDateString } from '../utils/date';
import { errorMessage } from '../utils/errors';
import Modal from './Modal';
import Icon from './Icon';
import { initialsOf } from '../utils/product';
import { useConfirm } from './ConfirmDialog';
import { formatMoney, formatDate, formatDateTime } from '../utils/format';

export default function Purchases() {
  const [confirmDialog, confirm] = useConfirm();
  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);

  // New Purchase Modal State
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(() => localDateString());
  const [purchaseNotes, setPurchaseNotes] = useState('');
  const [purchaseItems, setPurchaseItems] = useState([]);

  // Current Item Input state in New Purchase Modal
  const [currentItemProdId, setCurrentItemProdId] = useState('');

  // Product picker: search by name or barcode, or scan (Enter picks an exact barcode match)
  const [productQuery, setProductQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const productSearchRef = useRef(null);
  const qtyInputRef = useRef(null);
  const [currentItemQty, setCurrentItemQty] = useState('');
  const [currentItemCost, setCurrentItemCost] = useState('');

  // Validation / Saving state
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // View Purchase Details Modal State
  const [inspectPurchase, setInspectPurchase] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Toast notification state
  const [toast, showToast] = useToast();


  useEffect(() => {
    loadPurchases();
    loadSuppliersAndProducts();
  }, []);

  function loadPurchases(q = searchQuery) {
    if (!window.api?.purchases?.get) return;
    setLoading(true);
    window.api.purchases.get(q)
      .then(res => setPurchases(res || []))
      .catch(err => {
        console.error('Error loading purchases', err);
        showToast('Failed to load purchases', 'error');
      })
      .finally(() => setLoading(false));
  }

  function loadSuppliersAndProducts() {
    if (window.api?.suppliers?.get) {
      window.api.suppliers.get({ includeInactive: false })
        .then(data => setSuppliers(data || []))
        .catch(console.error);
    }
    if (window.api?.products?.get) {
      window.api.products.get()
        .then(data => setProducts(data || []))
        .catch(console.error);
    }
  }

  function handleSearchChange(e) {
    const val = e.target.value;
    setSearchQuery(val);
    loadPurchases(val);
  }

  // Open New Purchase Modal
  function handleOpenNewPurchase() {
    if (document.activeElement?.blur) {
      try { document.activeElement.blur(); } catch (_) {}
    }
    setSelectedSupplierId('');
    setPurchaseDate(localDateString());
    setPurchaseNotes('');
    setPurchaseItems([]);
    setCurrentItemProdId('');
    setCurrentItemQty('');
    setCurrentItemCost('');
    setProductQuery('');
    setFormError('');
    setNewModalOpen(true);
  }

  // Handle Product Selector Change in Item Input
  function handleProductSelectChange(prodId) {
    setCurrentItemProdId(prodId);
    if (!prodId) {
      setCurrentItemCost('');
      return;
    }
    const found = products.find(p => String(p.id) === String(prodId));
    if (found) {
      // Default cost to product's current purchase price if set, else empty
      setCurrentItemCost(found.purchase_price !== undefined && found.purchase_price !== null ? String(found.purchase_price) : '');
      if (!currentItemQty) setCurrentItemQty('1');
    }
  }

  const productMatches = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    const list = q
      ? products.filter(p => (p.name || '').toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q))
      : products;
    return list.slice(0, 50);
  }, [products, productQuery]);

  function selectProduct(p) {
    handleProductSelectChange(String(p.id));
    setProductQuery(p.name);
    setPickerOpen(false);
    setTimeout(() => { qtyInputRef.current?.focus(); qtyInputRef.current?.select(); }, 0);
  }

  function handleProductSearchKeyDown(e) {
    if (e.key === 'Escape') {
      setPickerOpen(false);
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault(); // Enter here must not submit the whole purchase
    const q = productQuery.trim().toLowerCase();
    if (!q) return;
    const exact = products.find(p => (p.sku || '').toLowerCase() === q) ||
                  products.find(p => (p.name || '').toLowerCase() === q);
    const pick = exact || (productMatches.length === 1 ? productMatches[0] : null);
    if (pick) {
      selectProduct(pick);
    } else {
      setPickerOpen(true);
      setFormError(productMatches.length === 0 ? `No product matches "${productQuery.trim()}"` : 'Several products match — pick one from the list');
    }
  }

  // Enter in Quantity / Unit Cost adds the item instead of submitting the purchase
  function addItemOnEnter(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddItem();
    }
  }

  // Add Item to Purchase Items list
  function handleAddItem() {
    setFormError('');
    if (!currentItemProdId) {
      setFormError('Please select a product to add');
      return;
    }

    const qty = Number(currentItemQty);
    const cost = Number(currentItemCost);

    if (!Number.isInteger(qty) || qty <= 0) {
      setFormError('Quantity must be a whole number greater than 0');
      return;
    }
    if (String(currentItemCost).trim() === '' || !Number.isFinite(cost) || cost < 0) {
      setFormError('Purchase cost must be a valid non-negative number');
      return;
    }

    const prod = products.find(p => String(p.id) === String(currentItemProdId));
    if (!prod) return;

    // Check if product already exists in item list -> merge quantity or replace cost
    const existingIndex = purchaseItems.findIndex(i => String(i.product_id) === String(prod.id));
    if (existingIndex >= 0) {
      const updated = [...purchaseItems];
      const prev = updated[existingIndex];
      const mergedQty = prev.quantity + qty;
      updated[existingIndex] = {
        ...prev,
        quantity: mergedQty,
        unit_cost: cost,
        line_total: mergedQty * cost
      };
      setPurchaseItems(updated);
    } else {
      const newItem = {
        product_id: prod.id,
        product_name: prod.name,
        product_sku: prod.sku,
        current_stock: prod.stock_qty,
        quantity: qty,
        unit_cost: cost,
        line_total: qty * cost
      };
      setPurchaseItems(prev => [...prev, newItem]);
    }

    // Reset current item inputs, ready for the next product / scan
    setCurrentItemProdId('');
    setCurrentItemQty('');
    setCurrentItemCost('');
    setProductQuery('');
    setTimeout(() => productSearchRef.current?.focus(), 0);
  }

  // Remove Item from list
  function handleRemoveItem(index) {
    setPurchaseItems(prev => prev.filter((_, idx) => idx !== index));
  }

  // Calculate Grand Total of current purchase items
  const grandTotal = purchaseItems.reduce((acc, item) => acc + item.line_total, 0);

  // Submit and Receive Purchase
  async function handleSubmitPurchase(e) {
    e.preventDefault();
    setFormError('');

    if (!selectedSupplierId) {
      setFormError('Please select a supplier');
      return;
    }
    if (purchaseItems.length === 0) {
      setFormError('Please add at least one product item to the purchase');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        supplier_id: parseInt(selectedSupplierId),
        purchase_date: purchaseDate ? `${purchaseDate}T12:00:00.000Z` : new Date().toISOString(),
        notes: purchaseNotes.trim() || null,
        items: purchaseItems.map(i => ({
          product_id: i.product_id,
          product_name: i.product_name,
          product_sku: i.product_sku,
          quantity: i.quantity,
          unit_cost: i.unit_cost
        }))
      };

      const result = await window.api.purchases.add(payload);
      showToast(`Purchase #${result.purchase_number} received successfully! Stock updated.`, 'success');
      setNewModalOpen(false);
      loadPurchases();
      // Reload products so updated stock/prices are cached
      loadSuppliersAndProducts();
    } catch (err) {
      console.error('Error saving purchase', err);
      setFormError(errorMessage(err, 'Error saving purchase'));
    } finally {
      setSaving(false);
    }
  }

  // Handle Cancel New Purchase
  async function handleCancelNewPurchase() {
    if (purchaseItems.length > 0) {
      const confirmCancel = await confirm({
        title: 'Discard this purchase?',
        message: 'All the product items you entered will be discarded, and no stock will be updated.',
        confirmLabel: 'Discard',
        cancelLabel: 'Keep Editing',
        tone: 'danger'
      });
      if (!confirmCancel) return;
    }
    setNewModalOpen(false);
  }

  // View Details
  async function handleViewDetails(purchaseId) {
    setLoadingDetails(true);
    try {
      const details = await window.api.purchases.getDetails(purchaseId);
      setInspectPurchase(details);
    } catch (err) {
      console.error('Error loading purchase details', err);
      showToast('Error loading purchase details', 'error');
    } finally {
      setLoadingDetails(false);
    }
  }

  const money = formatMoney;

  return (
    <div className="page">
      <Toast toast={toast} />

      <header className="page-header">
        <div>
          <h1 className="page-title">Purchases</h1>
          <p className="page-subtitle">Record stock bought from suppliers. Receiving a purchase adds it to your stock.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={handleOpenNewPurchase}>
          <Icon name="plus" strokeWidth={2} /> New Purchase
        </button>
      </header>

      <section className="card stack" aria-label="Purchase history">
        <label className="search-box soft">
          <Icon name="search" />
          <input
            className="no-drag"
            placeholder="Search by Purchase # or Supplier name..."
            aria-label="Search purchases"
            value={searchQuery}
            onChange={handleSearchChange}
            disabled={newModalOpen || !!inspectPurchase}
            onFocus={e => e.target.select?.()}
          />
        </label>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Purchase #</th>
                <th>Supplier</th>
                <th>Date</th>
                <th className="text-center">Items</th>
                <th className="text-center">Units Received</th>
                <th className="text-right">Total Amount</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="empty">Loading purchases...</td></tr>
              ) : purchases.length === 0 ? (
                <tr><td colSpan={7} className="empty">{searchQuery ? 'No purchases match your search.' : 'No purchases recorded yet. Click "New Purchase" to receive stock.'}</td></tr>
              ) : (
                purchases.map(p => (
                  <tr key={p.id} style={{ cursor: 'pointer' }} onClick={() => handleViewDetails(p.id)}>
                    <td className="strong text-primary">{p.purchase_number || `PUR-${String(p.id).padStart(4, '0')}`}</td>
                    <td>
                      <div className="row" style={{ gap: 10 }}>
                        <span className="tile sm tint-teal">{initialsOf(p.supplier_name || '?')}</span>
                        <span className="cell-title">{p.supplier_name || 'No Supplier'}</span>
                      </div>
                    </td>
                    <td className="muted">{formatDate(p.purchase_date || p.created_at)}</td>
                    <td className="text-center num" style={{ fontWeight: 600 }}>{p.items_count || 0}</td>
                    <td className="text-center"><span className="badge badge-success">+{p.total_quantity || 0}</span></td>
                    <td className="text-right num strong">{money(p.total_amount)}</td>
                    <td onClick={e => e.stopPropagation()}>
                      <div className="actions">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleViewDetails(p.id)}>
                          <Icon name="eye" size={16} /> View Details
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* New purchase (opens only from New Purchase) */}
      {newModalOpen && (
        <Modal
          size="xl"
          title="New Stock Purchase"
          icon={<span className="modal-icon tint-teal"><Icon name="clipboard" /></span>}
          onClose={handleCancelNewPurchase}
          onSubmit={handleSubmitPurchase}
          footer={<>
            <span className="left row" style={{ gap: 8 }}>
              <span className="small faint" style={{ textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>Total Purchase</span>
              <span className="num" style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: 'var(--primary-hover)' }}>{money(grandTotal)}</span>
            </span>
            <button type="button" className="btn btn-secondary" onClick={handleCancelNewPurchase} disabled={saving}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving || purchaseItems.length === 0} style={{ minWidth: 170 }}>
              <Icon name="download" /> {saving ? 'Receiving Stock...' : 'Receive Purchase'}
            </button>
          </>}
        >
          {formError && <div className="alert alert-error"><Icon name="alert" /><div className="grow">{formError}</div></div>}

          <div className="grid-2">
            <label className="field">
              <span className="field-label">Supplier *</span>
              <select className="select no-drag" required value={selectedSupplierId} onChange={e => setSelectedSupplierId(e.target.value)}>
                <option value="">-- Select Active Supplier --</option>
                {suppliers.map(s => (
                  <option key={s.id} value={s.id}>{s.name} {s.contact ? `(${s.contact})` : ''}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Purchase Date</span>
              <input type="date" className="input no-drag" value={purchaseDate} onChange={e => setPurchaseDate(e.target.value)} />
            </label>
          </div>

          {/* Item builder: search or scan a product, then quantity and cost */}
          <div className="card card-tight" style={{ background: 'var(--surface-2)' }}>
            <div className="card-title" style={{ fontSize: 14, marginBottom: 10 }}>Add Products to Purchase</div>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 0.8fr 1fr auto', gap: 10, alignItems: 'end' }}>
              <div className="field">
                <span className="field-label">Product</span>
                <div style={{ position: 'relative' }}>
                  <label className="search-box" style={{ borderColor: currentItemProdId ? 'var(--success)' : undefined }}>
                    <Icon name={currentItemProdId ? 'check' : 'barcode'} className={currentItemProdId ? 'text-success' : ''} />
                    <input
                      ref={productSearchRef}
                      className="no-drag"
                      placeholder="Search name or scan barcode..."
                      aria-label="Search or scan a product"
                      value={productQuery}
                      onChange={e => {
                        setProductQuery(e.target.value);
                        setPickerOpen(true);
                        if (currentItemProdId) handleProductSelectChange(''); // typing again clears the choice
                      }}
                      onFocus={() => setPickerOpen(true)}
                      onBlur={() => setTimeout(() => setPickerOpen(false), 150)}
                      onKeyDown={handleProductSearchKeyDown}
                    />
                  </label>
                  {pickerOpen && !currentItemProdId && (
                    <div className="card" style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 20, padding: 4, maxHeight: 240, overflowY: 'auto', boxShadow: 'var(--shadow-lg)' }}>
                      {productMatches.length === 0 ? (
                        <div className="empty-state" style={{ padding: 10 }}>No matching product</div>
                      ) : productMatches.map(p => (
                        <button
                          key={p.id}
                          type="button"
                          className="nav-item"
                          style={{ color: 'var(--text)', minHeight: 46, flexDirection: 'column', alignItems: 'stretch', justifyContent: 'center', gap: 0 }}
                          onMouseDown={e => { e.preventDefault(); selectProduct(p); }}
                        >
                          <span style={{ fontWeight: 600 }}>{p.name}</span>
                          <span className="small faint">{p.sku ? `Barcode: ${p.sku} · ` : ''}Stock: {p.stock_qty}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <label className="field">
                <span className="field-label">Quantity</span>
                <input ref={qtyInputRef} type="number" min="1" step="1" placeholder="Qty" className="input no-drag" value={currentItemQty} onChange={e => setCurrentItemQty(e.target.value)} onKeyDown={addItemOnEnter} onFocus={e => e.target.select?.()} />
              </label>
              <label className="field">
                <span className="field-label">Unit Cost (Rs)</span>
                <input type="number" step="any" min="0" placeholder="Cost" className="input no-drag" value={currentItemCost} onChange={e => setCurrentItemCost(e.target.value)} onKeyDown={addItemOnEnter} onFocus={e => e.target.select?.()} />
              </label>
              <button type="button" className="btn btn-outline" onClick={handleAddItem}><Icon name="plus" size={16} strokeWidth={2} /> Add Item</button>
            </div>
          </div>

          <div>
            <div className="field-label" style={{ marginBottom: 6 }}>Purchase Items ({purchaseItems.length})</div>
            <div className="table-wrap">
              <table className="table compact">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="text-center">Current Stock</th>
                    <th className="text-center">Purchased Qty</th>
                    <th className="text-right">Unit Cost</th>
                    <th className="text-right">Line Total</th>
                    <th className="text-right"><span className="sr-only">Remove</span></th>
                  </tr>
                </thead>
                <tbody>
                  {purchaseItems.length === 0 ? (
                    <tr><td colSpan={6} className="empty">No products added yet. Search or scan a product above and click "Add Item".</td></tr>
                  ) : purchaseItems.map((item, idx) => (
                    <tr key={idx}>
                      <td><div style={{ fontWeight: 600 }}>{item.product_name}</div>{item.product_sku && <div className="cell-sub">{item.product_sku}</div>}</td>
                      <td className="text-center num muted">{item.current_stock}</td>
                      <td className="text-center"><span className="badge badge-success">+{item.quantity}</span></td>
                      <td className="text-right num">{money(item.unit_cost)}</td>
                      <td className="text-right num strong">{money(item.line_total)}</td>
                      <td className="text-right"><button type="button" className="icon-btn danger" onClick={() => handleRemoveItem(idx)} aria-label={`Remove ${item.product_name}`} title="Remove item"><Icon name="x" size={16} strokeWidth={2} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <label className="field">
            <span className="field-label">Notes / Invoice Reference</span>
            <input className="input no-drag" placeholder="e.g. Invoice #N-8841, delivered by truck" value={purchaseNotes} onChange={e => setPurchaseNotes(e.target.value)} />
          </label>
        </Modal>
      )}

      {/* Purchase details (opens on View Details) */}
      {inspectPurchase && (
        <Modal
          size="lg"
          title={`Purchase ${inspectPurchase.purchase_number || `PUR-${String(inspectPurchase.id).padStart(4, '0')}`}`}
          icon={<span className="modal-icon tint-teal"><Icon name="clipboard" /></span>}
          onClose={() => setInspectPurchase(null)}
          footer={<button type="button" className="btn btn-primary" onClick={() => setInspectPurchase(null)}>Close</button>}
        >
          <div className="small faint">Stock received on {formatDateTime(inspectPurchase.purchase_date || inspectPurchase.created_at)}</div>
          <div className="note-box">
            <div className="detail-row"><span>Supplier</span><span>{inspectPurchase.supplier_name}</span></div>
            {inspectPurchase.supplier_phone && <div className="detail-row"><span>Phone</span><span>{inspectPurchase.supplier_phone}</span></div>}
            {inspectPurchase.supplier_contact && <div className="detail-row"><span>Contact Person</span><span>{inspectPurchase.supplier_contact}</span></div>}
            {inspectPurchase.notes && <div className="detail-row"><span>Notes</span><span>{inspectPurchase.notes}</span></div>}
          </div>
          <table className="table compact">
            <thead><tr><th>Product</th><th className="text-center">Qty Received</th><th className="text-right">Cost / Unit</th><th className="text-right">Line Total</th></tr></thead>
            <tbody>
              {(inspectPurchase.items || []).map(item => (
                <tr key={item.id}>
                  <td><div style={{ fontWeight: 600 }}>{item.product_name}</div>{item.product_sku && <div className="cell-sub">{item.product_sku}</div>}</td>
                  <td className="text-center"><span className="badge badge-success">+{item.quantity}</span></td>
                  <td className="text-right num">{money(item.unit_cost)}</td>
                  <td className="text-right num strong">{money(item.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row between" style={{ borderTop: '2px solid var(--text)', paddingTop: 10, fontSize: 16, fontWeight: 700 }}>
            <span>Total Purchase Amount</span>
            <span className="num text-primary">{money(inspectPurchase.total_amount)}</span>
          </div>
        </Modal>
      )}

      {confirmDialog}
    </div>
  );
}
