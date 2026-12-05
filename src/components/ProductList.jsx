// src/components/ProductList.jsx
import React, { useEffect, useRef, useState } from 'react';
import Toast, { useToast } from './Toast';
import Modal from './Modal';
import Icon from './Icon';
import { tintFor, initialsOf } from '../utils/product';
import { errorMessage } from '../utils/errors';
import { useConfirm } from './ConfirmDialog';
import { formatMoney } from '../utils/format';

// prefill: { sku } or { name } when the Sales screen asks to add a product its scanner didn't find.
// onPrefillDone(newProductId | null) is called when that Add form closes, to go back to the sale.
// initialStockFilter: 'low' | 'out' when another screen opens Products already filtered.
export default function ProductList({ prefill = null, onPrefillDone, initialStockFilter = null } = {}) {
  const [confirmDialog, confirm] = useConfirm();
  const fromSaleRef = useRef(false);
  const addedFromSaleIdRef = useRef(null);
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [query, setQuery] = useState('');
  const [unknownCode, setUnknownCode] = useState(null); // search that matched nothing
  const [stockFilter, setStockFilter] = useState(initialStockFilter || 'all'); // 'all' | 'low' | 'out'
  const [sort, setSort] = useState({ key: 'name', dir: 'asc' }); // click a column header to change

  // Follow the filter this screen is opened with: the Dashboard's low-stock link turns on
  // "Low stock"; the sidebar's Products link (no filter) shows everything again
  useEffect(() => { setStockFilter(initialStockFilter || 'all'); }, [initialStockFilter]);

  // Modal State for Add / Edit Product
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('add'); // 'add' | 'edit'
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Form State (using strings so user can clear/overwrite values easily)
  const [form, setForm] = useState({
    id: null,
    name: '',
    sku: '',
    category: '',
    supplier_id: '',
    price: '',
    purchase_price: '',
    wholesale_price: '',
    stock_qty: '',
    reorder_level: ''
  });

  // Quick Add Supplier Modal state inside Product form
  const [quickSupplierModalOpen, setQuickSupplierModalOpen] = useState(false);
  const [quickSupplierName, setQuickSupplierName] = useState('');
  const [quickSupplierPhone, setQuickSupplierPhone] = useState('');
  const [quickSupplierError, setQuickSupplierError] = useState('');
  const [savingSupplier, setSavingSupplier] = useState(false);

  // Toast notification state
  const [toast, showToast] = useToast();

  const nameInputRef = useRef(null);
  const scanInputRef = useRef(null);
  const quickSupplierInputRef = useRef(null);


  useEffect(() => {
    fetchProducts();
    fetchSuppliers();
    setTimeout(() => {
      if (!modalOpen) {
        try { scanInputRef.current?.focus?.(); } catch (_) {}
      }
    }, 120);
  }, []);

  function fetchProducts() {
    if (!window.api?.products?.get) return;
    return window.api.products.get()
      .then(setProducts)
      .catch(err => {
        console.error('Error fetching products', err);
        setProducts([]);
      });
  }

  function fetchSuppliers() {
    if (!window.api?.suppliers?.get) return;
    return window.api.suppliers.get({ includeInactive: false })
      .then(setSuppliers)
      .catch(err => {
        console.error('Error fetching suppliers', err);
        setSuppliers([]);
      });
  }

  function restoreFocus(elRef, delay = 50) {
    setTimeout(() => {
      try {
        elRef?.current?.focus?.();
      } catch (err) {
        console.error(err);
      }
    }, delay);
  }

  // Lifecycle focus: Whenever Add/Edit modal closes, automatically return focus to the search/barcode input
  const prevModalOpenRef = useRef(modalOpen);
  useEffect(() => {
    if (prevModalOpenRef.current && !modalOpen) {
      if (fromSaleRef.current) {
        // Opened from the Sales screen: go back to the sale (with the new product, if saved)
        fromSaleRef.current = false;
        onPrefillDone?.(addedFromSaleIdRef.current);
      } else {
        restoreFocus(scanInputRef, 60);
      }
    }
    prevModalOpenRef.current = modalOpen;
  }, [modalOpen]);

  // Safe programmatic focus when Add/Edit Product modal opens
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

  // Safe programmatic focus when Quick Add Supplier modal opens
  useEffect(() => {
    if (quickSupplierModalOpen) {
      if (document.activeElement && document.activeElement !== quickSupplierInputRef.current) {
        try { document.activeElement.blur(); } catch (_) {}
      }
      const timer = setTimeout(() => {
        try {
          quickSupplierInputRef.current?.focus?.();
          quickSupplierInputRef.current?.select?.();
        } catch (_) {}
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [quickSupplierModalOpen]);

  // Open Add Product Modal
  // Coming from Sales with an unknown barcode / name: open the Add form already filled in
  useEffect(() => {
    if (prefill) {
      fromSaleRef.current = true;
      addedFromSaleIdRef.current = null;
      openAddModal(prefill.sku || '', prefill.name || '');
    }
  }, [prefill]);

  function openAddModal(initialSku = '', initialName = '') {
    if (document.activeElement?.blur) {
      try { document.activeElement.blur(); } catch (_) {}
    }
    setModalMode('add');
    setForm({
      id: null,
      name: initialName || '',
      sku: initialSku || '',
      category: '',
      supplier_id: '',
      price: '',
      purchase_price: '',
      wholesale_price: '',
      stock_qty: '',
      reorder_level: ''
    });
    setFormError('');
    setModalOpen(true);
  }

  // Open Edit Product Modal
  function openEditModal(p) {
    if (document.activeElement?.blur) {
      try { document.activeElement.blur(); } catch (_) {}
    }
    setModalMode('edit');
    setForm({
      id: p.id,
      name: p.name || '',
      sku: p.sku || '',
      category: p.category || '',
      supplier_id: p.supplier_id ? String(p.supplier_id) : '',
      price: (p.price !== undefined && p.price !== null) ? String(p.price) : '',
      purchase_price: (p.purchase_price !== undefined && p.purchase_price !== null) ? String(p.purchase_price) : '',
      wholesale_price: (p.wholesale_price !== undefined && p.wholesale_price !== null) ? String(p.wholesale_price) : '',
      stock_qty: (p.stock_qty !== undefined && p.stock_qty !== null) ? String(p.stock_qty) : '',
      reorder_level: (p.reorder_level !== undefined && p.reorder_level !== null) ? String(p.reorder_level) : ''
    });
    setFormError('');
    setModalOpen(true);
  }

  // --- Search / scan: the box only filters the list. The product form never opens by itself. ---
  function matchesQuery(p, q) {
    if (!q) return true;
    return (p.name || '').toLowerCase().includes(q) ||
      (p.category || '').toLowerCase().includes(q) ||
      (p.sku || '').toLowerCase().includes(q) ||
      (p.supplier_name || '').toLowerCase().includes(q);
  }

  function handleScanChange(e) {
    setQuery(e.target.value);
    if (unknownCode) setUnknownCode(null);
  }

  function handleScanKeyDown(e) {
    if (e.key !== 'Enter') return;
    const q = query.trim().toLowerCase();
    if (!q) return;
    // A scanned barcode (or typed name) that matches nothing: offer "Add as new product" (on click)
    setUnknownCode(products.some(p => matchesQuery(p, q)) ? null : query.trim());
  }

  function handleAddUnknown() {
    const value = unknownCode || '';
    setUnknownCode(null);
    setQuery('');
    // A scanned code (letters/digits, no spaces) becomes the barcode; typed words become the name
    const looksLikeBarcode = /^[A-Za-z0-9._-]+$/.test(value) && /\d/.test(value);
    openAddModal(looksLikeBarcode ? value : '', looksLikeBarcode ? '' : value);
  }

  const isOut = p => Number(p.stock_qty) <= 0;
  const isLow = p => Number(p.stock_qty) <= Number(p.reorder_level || 0);
  const searched = products.filter(p => matchesQuery(p, query.trim().toLowerCase()));
  const SORT_VALUE = {
    name: p => (p.name || '').toLowerCase(),
    category: p => (p.category || '').toLowerCase(),
    supplier: p => (p.supplier_name || '').toLowerCase(),
    stock: p => Number(p.stock_qty) || 0,
    cost: p => Number(p.purchase_price) || 0,
    wholesale: p => Number(p.wholesale_price) || 0,
    retail: p => Number(p.price) || 0
  };
  const filtered = searched
    .filter(p => stockFilter === 'all' || (stockFilter === 'low' ? isLow(p) : isOut(p)))
    .sort((a, b) => {
      const va = SORT_VALUE[sort.key](a), vb = SORT_VALUE[sort.key](b);
      const cmp = typeof va === 'number' ? va - vb : va.localeCompare(vb);
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  function toggleSort(key) {
    setSort(prev => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' || key === 'category' || key === 'supplier' ? 'asc' : 'desc' }));
  }
  // Categories already in use, for suggestions (one spelling each, ignoring upper/lower case)
  const knownCategories = Array.from(
    products.reduce((map, prod) => {
      const c = (prod.category || '').trim();
      if (c && !map.has(c.toLowerCase())) map.set(c.toLowerCase(), c);
      return map;
    }, new Map()).values()
  ).sort((a, b) => a.localeCompare(b));
  const lowCount = products.filter(isLow).length;
  const outCount = products.filter(isOut).length;

  async function handleFormSubmit(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError('Product name is required');
      return;
    }

    setSaving(true);
    setFormError('');

    // convert string inputs to numbers (with safe defaults)
    const payload = {
      id: form.id || undefined,
      name: form.name.trim(),
      sku: form.sku.trim() || null,
      category: (() => {
        const typed = form.category.trim();
        if (!typed) return null;
        return knownCategories.find(c => c.toLowerCase() === typed.toLowerCase()) || typed;
      })(),
      supplier_id: form.supplier_id ? parseInt(form.supplier_id) : null,
      price: parseFloat(form.price) || 0,
      purchase_price: parseFloat(form.purchase_price) || 0,
      wholesale_price: parseFloat(form.wholesale_price) || 0,
      stock_qty: parseInt(form.stock_qty) || 0,
      reorder_level: parseInt(form.reorder_level) || 0
    };

    try {
      if (payload.id) {
        await window.api.products.update(payload);
        showToast(`Product "${payload.name}" updated successfully`, 'success');
      } else {
        const created = await window.api.products.add(payload);
        if (fromSaleRef.current) addedFromSaleIdRef.current = created?.id ?? null;
        showToast(`Product "${payload.name}" added successfully`, 'success');
      }
      fetchProducts();
      setModalOpen(false);
      restoreFocus(scanInputRef, 60);
    } catch (err) {
      console.error('Save error', err);
      setFormError(errorMessage(err, 'Error saving product'));
    } finally {
      setSaving(false);
    }
  }

  async function remove(id, name) {
    const confirmed = await confirm({
      title: 'Delete product?',
      message: `"${name || 'This product'}" will be removed from your catalog.\nPast bills that include it are kept.`,
      confirmLabel: 'Delete',
      tone: 'danger'
    });
    if (!confirmed) {
      restoreFocus(scanInputRef, 50);
      return;
    }

    try {
      await window.api.products.delete(id);
      showToast('Product deleted successfully', 'success');
      fetchProducts();
      restoreFocus(scanInputRef, 80);
    } catch (err) {
      console.error('Delete error', err);
      showToast('Error deleting product', 'error');
      restoreFocus(scanInputRef, 80);
    }
  }

  async function handleQuickAddSupplier(e) {
    e.preventDefault();
    if (!quickSupplierName.trim()) {
      setQuickSupplierError('Company name is required');
      return;
    }
    setSavingSupplier(true);
    setQuickSupplierError('');
    try {
      const created = await window.api.suppliers.add({
        name: quickSupplierName.trim(),
        phone: quickSupplierPhone.trim() || null
      });
      await fetchSuppliers();
      // Select newly created supplier in the current product form
      setForm(prev => ({ ...prev, supplier_id: String(created.id) }));
      setQuickSupplierModalOpen(false);
      setQuickSupplierName('');
      setQuickSupplierPhone('');
      showToast(`Supplier "${created.name}" created and selected!`, 'success');
    } catch (err) {
      console.error(err);
      setQuickSupplierError(errorMessage(err, 'Failed to create supplier'));
    } finally {
      setSavingSupplier(false);
    }
  }

  // Numbers-only inputs, as before: prices allow one decimal point, stock is whole units
  const decimalField = key => e => {
    const val = e.target.value;
    if (val === '' || /^\d*\.?\d*$/.test(val)) setForm({ ...form, [key]: val });
  };
  const wholeField = key => e => {
    const val = e.target.value;
    if (val === '' || /^\d*$/.test(val)) setForm({ ...form, [key]: val });
  };
  const retailNum = parseFloat(form.price) || 0;
  const costNum = parseFloat(form.purchase_price) || 0;
  const profitPerUnit = retailNum - costNum;
  const money = formatMoney;

  return (
    <div className="page">
      <Toast toast={toast} />

      <header className="page-header">
        <div>
          <h1 className="page-title">Products</h1>
          <p className="page-subtitle">
            {products.length} {products.length === 1 ? 'product' : 'products'} in your catalog
            {lowCount > 0 && <> · <span className="text-warning" style={{ fontWeight: 600 }}>{lowCount} need restocking</span></>}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openAddModal()}>
          <Icon name="plus" strokeWidth={2} /> Add Product
        </button>
      </header>

      <section className="card stack" aria-label="Product list">
        <div className="row-wrap between">
          <label className="search-box soft" style={{ flex: '1 1 300px' }}>
            <Icon name="search" />
            <input
              ref={scanInputRef}
              className="no-drag"
              aria-label="Search or scan a product"
              placeholder="Search or scan: name, barcode, category or supplier"
              value={query}
              onChange={handleScanChange}
              onKeyDown={handleScanKeyDown}
              disabled={modalOpen || quickSupplierModalOpen}
              tabIndex={modalOpen || quickSupplierModalOpen ? -1 : 0}
              onFocus={e => e.target.select?.()}
            />
            {query && <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => { setQuery(''); setUnknownCode(null); }} aria-label="Clear search"><Icon name="x" size={14} /></button>}
          </label>
          <div className="row-wrap" role="group" aria-label="Stock filter" style={{ gap: 8 }}>
            {[['all', 'All products', products.length], ['low', 'Low stock', lowCount], ['out', 'Out of stock', outCount]].map(([id, label, count]) => (
              <button key={id} type="button" className={`chip ${stockFilter === id ? 'active' : ''}`} aria-pressed={stockFilter === id} onClick={() => setStockFilter(id)}>
                {label} <span className="count">{count}</span>
              </button>
            ))}
          </div>
        </div>

        {unknownCode && (
          <div className="alert alert-warning" style={{ alignItems: 'center' }}>
            <Icon name="alert" />
            <div className="grow">No product found for "<strong>{unknownCode}</strong>"</div>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleAddUnknown}><Icon name="plus" size={16} strokeWidth={2} /> Add as new product</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setUnknownCode(null)}>Dismiss</button>
          </div>
        )}

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {[['name', 'Product'], ['category', 'Category'], ['supplier', 'Supplier'], ['stock', 'Stock'], ['cost', 'Purchase Cost', true], ['wholesale', 'Wholesale', true], ['retail', 'Retail', true]].map(([key, label, right]) => (
                  <th key={key} className={right ? 'text-right' : ''} aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" className={`th-sort ${sort.key === key ? 'active' : ''}`} onClick={() => toggleSort(key)} title={`Sort by ${label.toLowerCase()}`}>
                      {label}
                      <Icon name={sort.key === key ? (sort.dir === 'asc' ? 'sortAsc' : 'sortDesc') : 'sortable'} size={13} strokeWidth={2} />
                    </button>
                  </th>
                ))}
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={8} className="empty">
                  {products.length === 0
                    ? 'No products in your catalog yet. Click "Add Product" to create one.'
                    : query ? 'No products match your search.' : 'No products in this filter.'}
                </td></tr>
              )}
              {filtered.map(p => (
                <tr key={p.id}>
                  <td>
                    <div className="row" style={{ gap: 12 }}>
                      <span className={`tile sm ${tintFor(p.category)}`}>{initialsOf(p.name)}</span>
                      <div style={{ minWidth: 0 }}>
                        <div className="cell-title">{p.name}</div>
                        {p.sku && <div className="cell-sub">{p.sku}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="muted">{p.category || '—'}</td>
                  <td>{p.supplier_name ? p.supplier_name : <span className="faint">No supplier</span>}</td>
                  <td>
                    {isOut(p)
                      ? <span className="badge badge-danger">{Number(p.stock_qty) < 0 ? `${p.stock_qty} · Oversold` : 'Out of stock'}</span>
                      : isLow(p)
                        ? <span className="badge badge-warning">{p.stock_qty} · Low</span>
                        : <span className="num" style={{ fontWeight: 600 }}>{p.stock_qty}</span>}
                  </td>
                  <td className="text-right num muted">{money(p.purchase_price)}</td>
                  <td className="text-right num text-purple">{p.wholesale_price ? money(p.wholesale_price) : <span className="faint">—</span>}</td>
                  <td className="text-right num strong">{money(p.price)}</td>
                  <td>
                    <div className="actions">
                      <button type="button" className="icon-btn" onClick={() => openEditModal(p)} aria-label={`Edit ${p.name}`} title="Edit product"><Icon name="edit" size={17} /></button>
                      <button type="button" className="icon-btn danger" onClick={() => remove(p.id, p.name)} aria-label={`Delete ${p.name}`} title="Delete product"><Icon name="trash" size={17} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length > 0 && (
          <div className="small muted">Showing {filtered.length} of {products.length}</div>
        )}
      </section>

      {/* Add / Edit Product (opens only from Add Product, Edit, or "Add as new product") */}
      {modalOpen && (
        <Modal
          size="lg"
          title={modalMode === 'add' ? 'Add Product' : 'Edit Product'}
          icon={<span className="modal-icon tint-blue"><Icon name={modalMode === 'add' ? 'plus' : 'edit'} /></span>}
          onClose={() => setModalOpen(false)}
          onSubmit={handleFormSubmit}
          footer={<>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : modalMode === 'add' ? 'Save Product' : 'Update Product'}</button>
          </>}
        >
          {formError && <div className="alert alert-error"><Icon name="alert" /><div className="grow">{formError}</div></div>}

          <label className="field">
            <span className="field-label">Product Name *</span>
            <input ref={nameInputRef} className="input no-drag" required placeholder="e.g. Olpers Milk 1L" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} onFocus={e => e.target.select?.()} />
          </label>

          <div className="grid-2">
            <label className="field">
              <span className="field-label">SKU / Barcode</span>
              <input className="input no-drag" placeholder="e.g. 896400012345" value={form.sku} onChange={e => setForm({ ...form, sku: e.target.value })} onFocus={e => e.target.select?.()} />
            </label>
            <label className="field">
              <span className="field-label">Category</span>
              <input className="input no-drag" list="product-categories" autoComplete="off" placeholder="e.g. Dairy, Beverages" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} onFocus={e => e.target.select?.()} />
              <datalist id="product-categories">
                {knownCategories.map(c => <option key={c} value={c} />)}
              </datalist>
            </label>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="product-supplier">Supplier / Company</label>
            <div className="row">
              <select id="product-supplier" className="select no-drag grow" value={form.supplier_id} onChange={e => setForm({ ...form, supplier_id: e.target.value })}>
                <option value="">No Supplier</option>
                {suppliers.map(s => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
              </select>
              <button type="button" className="btn btn-secondary" onClick={() => { setQuickSupplierError(''); setQuickSupplierModalOpen(true); }} title="Add a new supplier company">
                <Icon name="plus" size={16} strokeWidth={2} /> New
              </button>
            </div>
          </div>

          <div className="grid-3">
            <label className="field">
              <span className="field-label">Retail Price (Rs) *</span>
              <span className="input-prefix"><span>Rs</span><input className="input no-drag" placeholder="0.00" type="text" inputMode="decimal" value={form.price} onChange={decimalField('price')} onFocus={e => e.target.select?.()} /></span>
            </label>
            <label className="field">
              <span className="field-label text-purple">Wholesale Price (Rs)</span>
              <span className="input-prefix"><span>Rs</span><input className="input no-drag" placeholder="0.00" type="text" inputMode="decimal" value={form.wholesale_price} onChange={decimalField('wholesale_price')} onFocus={e => e.target.select?.()} /></span>
            </label>
            <label className="field">
              <span className="field-label">Purchase Cost (Rs)</span>
              <span className="input-prefix"><span>Rs</span><input className="input no-drag" placeholder="0.00" type="text" inputMode="decimal" value={form.purchase_price} onChange={decimalField('purchase_price')} onFocus={e => e.target.select?.()} /></span>
            </label>
          </div>

          {retailNum > 0 && (
            <div className={`alert ${profitPerUnit >= 0 ? 'alert-success' : 'alert-warning'}`}>
              <Icon name={profitPerUnit >= 0 ? 'trendUp' : 'alert'} />
              <div className="grow">
                {profitPerUnit >= 0
                  ? <>Profit per unit at retail: {money(profitPerUnit)}{costNum > 0 ? ` (${Math.round((profitPerUnit / retailNum) * 1000) / 10}% of the price)` : ''}</>
                  : <>The retail price is below the purchase cost: you would lose {money(-profitPerUnit)} per unit.</>}
              </div>
            </div>
          )}

          <div className="grid-2">
            <label className="field">
              <span className="field-label">Current Stock</span>
              <input className="input no-drag" placeholder="0" type="text" inputMode="numeric" value={form.stock_qty} onChange={wholeField('stock_qty')} onFocus={e => e.target.select?.()} />
            </label>
            <label className="field">
              <span className="field-label">Reorder Level (Low Stock Alert)</span>
              <input className="input no-drag" placeholder="0" type="text" inputMode="numeric" value={form.reorder_level} onChange={wholeField('reorder_level')} onFocus={e => e.target.select?.()} />
            </label>
          </div>
        </Modal>
      )}

      {/* Quick Add Supplier (opens on top of the product form) */}
      {quickSupplierModalOpen && (
        <Modal
          size="sm"
          title="Add New Supplier"
          icon={<span className="modal-icon tint-teal"><Icon name="truck" /></span>}
          onClose={() => setQuickSupplierModalOpen(false)}
          onSubmit={handleQuickAddSupplier}
          footer={<>
            <button type="button" className="btn btn-secondary" onClick={() => setQuickSupplierModalOpen(false)} disabled={savingSupplier}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={savingSupplier}>{savingSupplier ? 'Saving...' : 'Save & Select'}</button>
          </>}
        >
          {quickSupplierError && <div className="alert alert-error"><Icon name="alert" /><div className="grow">{quickSupplierError}</div></div>}
          <label className="field">
            <span className="field-label">Company Name *</span>
            <input ref={quickSupplierInputRef} className="input no-drag" required placeholder="e.g. Nestlé Pakistan" value={quickSupplierName} onChange={e => setQuickSupplierName(e.target.value)} onFocus={e => e.target.select?.()} />
          </label>
          <label className="field">
            <span className="field-label">Phone Number</span>
            <input className="input no-drag" placeholder="e.g. 03001234567" value={quickSupplierPhone} onChange={e => setQuickSupplierPhone(e.target.value)} onFocus={e => e.target.select?.()} />
          </label>
        </Modal>
      )}

      {confirmDialog}
    </div>
  );
}
