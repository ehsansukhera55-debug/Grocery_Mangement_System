// src/components/SalesPanel.jsx
import React, { useEffect, useRef, useState } from 'react';
import Toast, { useToast } from './Toast';
import Modal from './Modal';
import Icon from './Icon';
import { tintFor, initialsOf } from '../utils/product';
import { printReceipt } from '../utils/receipt';
import { errorMessage } from '../utils/errors';
import { formatMoney } from '../utils/format';

// Open and held sales are saved on this computer, so a reload or restart doesn't lose them
const OPEN_SALES_KEY = 'cartly.openSales.v1';

function freshOpenSales() {
  return {
    sessions: [{
      id: 'session-1',
      sessionNumber: 1,
      customer: null, // null = Walk-in Customer
      pricingTier: 'retail', // 'retail' or 'wholesale'
      cart: [],
      isHeld: false
    }],
    activeSessionId: 'session-1',
    nextSessionNumber: 2
  };
}

function loadOpenSales() {
  try {
    const saved = JSON.parse(localStorage.getItem(OPEN_SALES_KEY) || 'null');
    const sessions = saved?.sessions;
    const valid = Array.isArray(sessions) && sessions.length > 0 &&
      sessions.every(s => s && typeof s.id === 'string' && Array.isArray(s.cart));
    if (!valid) return freshOpenSales();

    // Nothing unfinished (one empty sale): start again from Sale #1
    if (sessions.length === 1 && sessions[0].cart.length === 0 && !sessions[0].isHeld) return freshOpenSales();

    return {
      sessions,
      activeSessionId: sessions.some(s => s.id === saved.activeSessionId) ? saved.activeSessionId : sessions[0].id,
      nextSessionNumber: Math.max(...sessions.map(s => Number(s.sessionNumber) || 0)) + 1
    };
  } catch (_) {
    return freshOpenSales();
  }
}

// onAddProduct(prefill): open Products to add a product the scanner didn't find ({ sku } or { name })
// pendingCartAddId: a product just added that way, to put in the current sale on return
export default function SalesPanel({ isActiveView = true, onAddProduct, pendingCartAddId, onPendingCartAddHandled }) {
  const [products, setProducts] = useState([]);
  // Active Sale Sessions state (restored from the last run, if any)
  const [initialOpenSales] = useState(loadOpenSales);
  const nextSessionNumRef = useRef(initialOpenSales.nextSessionNumber);
  const [sessions, setSessions] = useState(initialOpenSales.sessions);
  const [activeSessionId, setActiveSessionId] = useState(initialOpenSales.activeSessionId);

  useEffect(() => {
    try {
      localStorage.setItem(OPEN_SALES_KEY, JSON.stringify({ sessions, activeSessionId }));
    } catch (_) { /* storage full or unavailable: carts still work, just aren't kept */ }
  }, [sessions, activeSessionId]);

  // Double-click guard for Complete Sale: a second click while saving is ignored
  const savingSaleRef = useRef(false);
  const [savingSale, setSavingSale] = useState(false);

  // Last scan that matched no product (shown under the scan box)
  const [unknownScan, setUnknownScan] = useState(null);

  // The cart line a scan or tap just added to, so it can light up briefly
  const [flash, setFlash] = useState(null); // { id: product_id, at: timestamp }
  useEffect(() => {
    if (!flash) return;
    document.querySelector(`.invoice [data-line="${flash.id}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [flash]);
  const activeSessionIdRef = useRef(activeSessionId);
  activeSessionIdRef.current = activeSessionId;

  // Cancel sale confirmation modal state
  const [cancelModal, setCancelModal] = useState({ show: false, sessionId: null });

  // "Not enough stock" confirmation: lines = [{ name, inStock, inCart }], print = Complete & Print was used
  const [stockWarning, setStockWarning] = useState({ show: false, lines: [], print: false });

  // Active session and derived state
  const activeSession = sessions.find(s => s.id === activeSessionId) || sessions[0];
  const cart = activeSession ? activeSession.cart : [];
  const selectedCustomer = activeSession ? activeSession.customer : null;

  // Helper setters that mutate only the current active session
  function setCart(updater) {
    const curId = activeSessionIdRef.current;
    setSessions(prevSessions =>
      prevSessions.map(s => {
        if (s.id !== curId) return s;
        const newCart = typeof updater === 'function' ? updater(s.cart) : updater;
        return { ...s, cart: newCart };
      })
    );
  }

  function setSelectedCustomer(cust) {
    const curId = activeSessionIdRef.current;
    setSessions(prevSessions =>
      prevSessions.map(s => {
        if (s.id !== curId) return s;
        return { ...s, customer: cust };
      })
    );
  }

  async function togglePricingTier(newTier) {
    const curId = activeSessionIdRef.current;
    let prods = products;
    try {
      const fresh = await fetchProducts();
      if (fresh && fresh.length > 0) {
        prods = fresh;
      }
    } catch (_) {}

    setSessions(prevSessions =>
      prevSessions.map(s => {
        if (s.id !== curId) return s;
        // Recalculate unit price for all items in the active cart
        const updatedCart = (s.cart || []).map(item => {
          const prod = prods.find(p => p.id === item.product_id);
          if (!prod) return item;
          const unit_price = newTier === 'wholesale'
            ? (Number(prod.wholesale_price) > 0 ? Number(prod.wholesale_price) : Number(prod.price || 0))
            : Number(prod.price || 0);
          return { ...item, unit_price };
        });
        return { ...s, pricingTier: newTier, cart: updatedCart };
      })
    );
    restoreFocusToScan(40);
  }

  // Session Management handlers
  function handleCreateNewSale() {
    if (sessions.length >= 10) {
      showToast('Maximum of 10 active sales reached. Please complete or cancel a sale first.', 'warning');
      return;
    }
    const newNum = nextSessionNumRef.current++;
    const newId = `session-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
    const newSession = {
      id: newId,
      sessionNumber: newNum,
      customer: null,
      pricingTier: 'retail',
      cart: [],
      isHeld: false
    };
    setSessions(prev => [...prev, newSession]);
    setActiveSessionId(newId);
    restoreFocusToScan(50);
  }

  function handleSwitchSession(sessionId) {
    setActiveSessionId(sessionId);
    restoreFocusToScan(50);
  }

  function handleHoldCurrentSale() {
    if (!activeSession) return;
    setSessions(prev =>
      prev.map(s => s.id === activeSessionId ? { ...s, isHeld: true } : s)
    );

    // Look for an existing empty unheld session to switch to, otherwise create a new one
    const otherSession = sessions.find(s => s.id !== activeSessionId && s.cart.length === 0 && !s.isHeld);
    if (otherSession) {
      setActiveSessionId(otherSession.id);
    } else {
      handleCreateNewSale();
    }
    showToast(`Sale #${activeSession.sessionNumber} placed on hold`, 'warning');
    restoreFocusToScan(50);
  }

  function handleResumeSale(sessionId) {
    setSessions(prev =>
      prev.map(s => s.id === sessionId ? { ...s, isHeld: false } : s)
    );
    setActiveSessionId(sessionId);
    restoreFocusToScan(50);
  }

  function handlePromptCancelSale(sessionId = activeSessionId) {
    const sessionToCancel = sessions.find(s => s.id === sessionId);
    if (!sessionToCancel) return;

    if (sessionToCancel.cart.length === 0) {
      // Empty cart can be removed directly without confirmation
      closeSession(sessionId);
    } else {
      setCancelModal({ show: true, sessionId });
    }
  }

  function closeSession(sessionId) {
    setSessions(prev => {
      const remaining = prev.filter(s => s.id !== sessionId);
      if (remaining.length === 0) {
        // Always keep at least one session active
        const newNum = nextSessionNumRef.current++;
        const newId = `session-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
        const fresh = {
          id: newId,
          sessionNumber: newNum,
          customer: null,
          pricingTier: 'retail',
          cart: [],
          isHeld: false
        };
        setActiveSessionId(newId);
        return [fresh];
      }
      if (activeSessionId === sessionId) {
        setActiveSessionId(remaining[remaining.length - 1].id);
      }
      return remaining;
    });
    setCancelModal({ show: false, sessionId: null });
    restoreFocusToScan(50);
  }

  const [query, setQuery] = useState('');

  // Customer selection & management state
  const [customers, setCustomers] = useState([]);
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');

  // Quick Add Customer modal state
  const [addCustomerModalOpen, setAddCustomerModalOpen] = useState(false);
  const [newCustomerForm, setNewCustomerForm] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
    customer_type: 'retail'
  });
  const [newCustomerError, setNewCustomerError] = useState('');
  const [savingNewCustomer, setSavingNewCustomer] = useState(false);

  // Toast notification state
  const [toast, showToast] = useToast();

  const scanInputRef = useRef(null);
  const scanTimeoutRef = useRef(null);
  const lastScanTimeRef = useRef(0);
  const dropdownRef = useRef(null);


  const quickCustNameInputRef = useRef(null);

  function restoreFocusToScan(delay = 50) {
    if (!isActiveView) return;
    setTimeout(() => {
      if (!isActiveView) return;
      try {
        scanInputRef.current?.focus?.();
      } catch (e) {
        /* no-op */
      }
    }, delay);
  }

  // Whenever the user navigates into the Sales tab in App.jsx, re-fetch products & customers and restore focus
  useEffect(() => {
    if (isActiveView) {
      fetchProducts().then(list => {
        // Back from adding a product the scanner didn't know: put it in the current sale
        if (pendingCartAddId) {
          const added = list.find(p => p.id === pendingCartAddId);
          if (added) {
            addProductToCart(added, 1);
            showToast(`"${added.name}" added to the sale`, 'success');
          }
          onPendingCartAddHandled?.();
        }
      });
      fetchCustomers();
      restoreFocusToScan(60);
    }
  }, [isActiveView]);

  // Focus scan input on activeSessionId switch
  useEffect(() => {
    if (isActiveView) {
      restoreFocusToScan(50);
    }
  }, [activeSessionId]);

  // Focus scan input when cancel modal closes
  const prevCancelModalRef = useRef(cancelModal.show);
  useEffect(() => {
    if (prevCancelModalRef.current && !cancelModal.show) {
      restoreFocusToScan(50);
    }
    prevCancelModalRef.current = cancelModal.show;
  }, [cancelModal.show]);

  // Focus scan input when quick add customer modal closes
  const prevCustModalRef = useRef(addCustomerModalOpen);
  useEffect(() => {
    if (addCustomerModalOpen) {
      if (document.activeElement && document.activeElement !== quickCustNameInputRef.current) {
        try { document.activeElement.blur(); } catch (_) {}
      }
      const t = setTimeout(() => {
        try { quickCustNameInputRef.current?.focus?.(); } catch (_) {}
      }, 50);
      return () => clearTimeout(t);
    } else if (prevCustModalRef.current && !addCustomerModalOpen) {
      restoreFocusToScan(50);
    }
    prevCustModalRef.current = addCustomerModalOpen;
  }, [addCustomerModalOpen]);

  useEffect(() => {
    fetchProducts();
    fetchCustomers();
    if (isActiveView) {
      restoreFocusToScan(100);
    }

    function handleClickOutside(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setCustomerDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function fetchProducts() {
    if (window.api?.products?.get) {
      return window.api.products.get().then(data => {
        setProducts(data || []);
        return data || [];
      }).catch(err => {
        console.error('Error fetching products', err);
        return [];
      });
    }
    return Promise.resolve([]);
  }

  function fetchCustomers() {
    if (window.api?.customers?.get) {
      return window.api.customers.get({ includeInactive: false })
        .then(data => {
          setCustomers(data || []);
          return data || [];
        })
        .catch(err => {
          console.error('Error fetching customers', err);
          return [];
        });
    }
    return Promise.resolve([]);
  }

  function addToCart(prodId, qty = 1) {
    const p = products.find(x => x.id === prodId);
    if (p) addProductToCart(p, qty);
  }

  function addProductToCart(p, qty = 1) {
    const prodId = p.id;
    const tier = activeSession?.pricingTier || 'retail';
    const effectivePrice = tier === 'wholesale'
      ? (Number(p.wholesale_price) > 0 ? Number(p.wholesale_price) : Number(p.price || 0))
      : Number(p.price || 0);

    setFlash({ id: prodId, at: Date.now() });
    setCart(prev => {
      const found = prev.find(c => c.product_id === prodId);
      if (found) {
        return prev.map(c => c.product_id === prodId ? { ...c, quantity: c.quantity + qty } : c);
      } else {
        return [...prev, { product_id: prodId, name: p.name, quantity: qty, unit_price: effectivePrice }];
      }
    });
  }

  function removeFromCart(product_id) {
    setCart(prev => prev.filter(c => c.product_id !== product_id));
    restoreFocusToScan();
  }

  function updateQuantity(product_id, valueStr) {
    // An empty box while typing is kept as 0 (blocked at checkout); negatives and decimals are not allowed
    const n = parseInt(valueStr, 10);
    const qty = isNaN(n) || n < 0 ? 0 : n;
    setCart(prev => prev.map(c => c.product_id === product_id ? { ...c, quantity: qty } : c));
  }

  function stockFor(product_id) {
    const p = products.find(x => x.id === product_id);
    return p ? Number(p.stock_qty) : null;
  }

  function total() {
    return cart.reduce((s, i) => s + (i.unit_price * i.quantity), 0);
  }

  // Prints the current cart before it is saved (no bill number yet)
  function printBill() {
    const ok = printReceipt({
      date: new Date().toISOString(),
      customer_name: selectedCustomer ? selectedCustomer.name : 'Walk-in Customer',
      customer_phone: selectedCustomer?.phone,
      pricing_tier: activeSession?.pricingTier,
      total_amount: total(),
      items: cart
    });
    if (!ok) showToast('Could not open the print window', 'error');
  }

  // Complete Sale / Complete & Print. A second click while the first is still saving is ignored,
  // so a double-click can never record the same sale twice.
  async function submitSale(options) {
    if (savingSaleRef.current) return;
    savingSaleRef.current = true;
    setSavingSale(true);
    try {
      await saveSale(options);
    } finally {
      savingSaleRef.current = false;
      setSavingSale(false);
    }
  }

  // print: also print the saved sale (with its bill number) afterwards.
  // allowOversell: the cashier already confirmed selling more than is in stock.
  async function saveSale({ print = false, allowOversell = false } = {}) {
    if (!cart.length) {
      restoreFocusToScan();
      showToast('Cart is empty', 'warning');
      return;
    }

    const zeroLine = cart.find(i => !(Number(i.quantity) > 0));
    if (zeroLine) {
      showToast(`Enter a quantity for "${zeroLine.name}" or remove it from the cart`, 'warning');
      restoreFocusToScan();
      return;
    }

    if (!allowOversell) {
      const latest = await fetchProducts(); // check against the latest stock, not the list loaded earlier
      const short = cart
        .map(i => {
          const p = latest.find(x => x.id === i.product_id);
          return p && i.quantity > Number(p.stock_qty)
            ? { name: i.name, inStock: Number(p.stock_qty), inCart: i.quantity }
            : null;
        })
        .filter(Boolean);
      if (short.length > 0) {
        setStockWarning({ show: true, lines: short, print });
        return;
      }
    }

    const sale = {
      customer_id: selectedCustomer ? selectedCustomer.id : null,
      customer_name: selectedCustomer ? selectedCustomer.name : 'Walk-in Customer',
      date: new Date().toISOString(),
      pricing_tier: activeSession?.pricingTier || 'retail',
      allow_oversell: allowOversell,
      // The total is calculated by the backend from these lines
      items: cart.map(i => ({
        product_id: i.product_id,
        quantity: Number(i.quantity),
        unit_price: Number(i.unit_price || 0)
      }))
    };

    try {
      const saleId = await window.api.sales.add(sale);

      // Remove completed sale session and switch to next available (or create a fresh one)
      closeSession(activeSessionId);
      fetchProducts();
      showToast(`Sale #${saleId} saved successfully`, 'success');

      if (print) {
        const details = await window.api.sales.getDetails(saleId);
        if (!details || !printReceipt(details)) {
          showToast(`Sale #${saleId} saved, but the receipt could not be printed. Reprint it from Sales History.`, 'warning');
        }
      }
      restoreFocusToScan(60);

    } catch (err) {
      console.error('Error saving sale', err);
      showToast(errorMessage(err, 'Error saving sale'), 'error');
      restoreFocusToScan(60);
    }
  }

  // Scanner / search input handlers (auto-complete on pause)
  function handleScanChange(e) {
    const val = e.target.value;
    setQuery(val);
    lastScanTimeRef.current = Date.now();

    if (scanTimeoutRef.current) clearTimeout(scanTimeoutRef.current);
    scanTimeoutRef.current = setTimeout(() => {
      const elapsed = Date.now() - lastScanTimeRef.current;
      // Auto-complete only if exact SKU/barcode match on elapsed pause
      if (elapsed >= 120 && val.trim()) {
        const s = val.trim().toLowerCase();
        const exactSku = products.find(p => (p.sku || '').toLowerCase() === s);
        if (exactSku) {
          handleScanComplete(val);
        }
      }
    }, 140);
  }

  function handleScanKeyDown(e) {
    if (e.key === 'Enter') {
      if (scanTimeoutRef.current) { clearTimeout(scanTimeoutRef.current); scanTimeoutRef.current = null; }
      handleScanComplete(query);
    }
  }

  function handleScanComplete(value) {
    const s = (value || '').trim().toLowerCase();
    setQuery('');
    if (!s) {
      restoreFocusToScan();
      return;
    }

    const matched = products.find(p => (p.sku || '').toLowerCase() === s) ||
                    products.find(p => (p.name || '').toLowerCase() === s);

    if (matched) {
      setUnknownScan(null);
      addToCart(matched.id, 1);
    } else {
      // Tell the cashier instead of silently doing nothing
      setUnknownScan(value.trim());
    }
    restoreFocusToScan(30);
  }

  function handleAddUnknownProduct() {
    const value = unknownScan;
    setUnknownScan(null);
    // A scanned code (letters/digits, no spaces) becomes the barcode; typed words become the name
    const looksLikeBarcode = /^[A-Za-z0-9._-]+$/.test(value) && /\d/.test(value);
    onAddProduct?.(looksLikeBarcode ? { sku: value } : { name: value });
  }

  async function handleQuickAddCustomer(e) {
    e.preventDefault();
    if (!newCustomerForm.name.trim()) {
      setNewCustomerError('Customer name is required');
      return;
    }

    setSavingNewCustomer(true);
    setNewCustomerError('');

    try {
      const created = await window.api.customers.add(newCustomerForm);
      // Refresh active customers list
      await fetchCustomers();
      // Automatically select the new customer for this sale
      setSelectedCustomer(created);
      if (created?.customer_type === 'wholesale') {
        togglePricingTier('wholesale');
      }
      // Close modal and reset form
      setAddCustomerModalOpen(false);
      setNewCustomerForm({ name: '', phone: '', email: '', address: '', notes: '', customer_type: 'retail' });
      showToast(`Customer "${created.name}" created and selected!`, 'success');
      // DO NOT touch or clear the current cart!
      restoreFocusToScan(60);
    } catch (err) {
      console.error('Failed to create customer', err);
      setNewCustomerError(errorMessage(err, 'Error creating customer'));
    } finally {
      setSavingNewCustomer(false);
    }
  }

  const [categoryFilter, setCategoryFilter] = useState('All');

  // Category chips come from the products' own categories
  const categories = ['All', ...Array.from(new Set(products.map(p => (p.category || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b))];
  const activeCategory = categories.includes(categoryFilter) ? categoryFilter : 'All';

  const filteredProducts = products.filter(p =>
    (activeCategory === 'All' || (p.category || '').trim() === activeCategory) && (
      (p.name || '').toLowerCase().includes(query.toLowerCase()) ||
      (p.sku || '').toLowerCase().includes(query.toLowerCase())
    )
  );

  const filteredCustomers = customers.filter(c => {
    const q = customerSearchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (c.name || '').toLowerCase().includes(q) ||
      (c.phone || '').toLowerCase().includes(q)
    );
  });

  const isWholesale = activeSession?.pricingTier === 'wholesale';
  const itemCount = cart.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const priceFor = p => (isWholesale
    ? (Number(p.wholesale_price) > 0 ? Number(p.wholesale_price) : Number(p.price || 0))
    : Number(p.price || 0));

  return (
    <div className="page" style={{ maxWidth: 1440 }}>
      <Toast toast={toast} />

      {/* Not Enough Stock Confirmation */}
      {stockWarning.show && (
        <Modal
          size="sm"
          icon={<span className="modal-icon tint-amber"><Icon name="box" /></span>}
          title="Not Enough Stock"
          onClose={() => { setStockWarning({ show: false, lines: [], print: false }); restoreFocusToScan(50); }}
          footer={<>
            <button type="button" className="btn btn-secondary" onClick={() => { setStockWarning({ show: false, lines: [], print: false }); restoreFocusToScan(50); }}>Go Back</button>
            <button
              type="button"
              className="btn btn-warning"
              onClick={() => {
                const print = stockWarning.print;
                setStockWarning({ show: false, lines: [], print: false });
                submitSale({ print, allowOversell: true });
              }}
            >
              Sell Anyway
            </button>
          </>}
        >
          <p className="muted">The system shows less stock than this sale needs:</p>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>
            {stockWarning.lines.map(l => (
              <li key={l.name}><strong>{l.name}</strong>: {l.inStock} in stock, {l.inCart} in cart</li>
            ))}
          </ul>
          <p className="small faint" style={{ lineHeight: 1.5 }}>
            If the items are physically here, the stock count is probably out of date. You can still complete
            the sale; the stock will go below zero until you correct it in Products or record a purchase.
          </p>
        </Modal>
      )}

      {/* Cancel Sale Confirmation */}
      {cancelModal.show && (
        <Modal
          size="sm"
          icon={<span className="modal-icon tint-pink" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}><Icon name="trash" /></span>}
          title="Cancel Sale?"
          onClose={() => setCancelModal({ show: false, sessionId: null })}
          footer={<>
            <button type="button" className="btn btn-secondary" onClick={() => setCancelModal({ show: false, sessionId: null })}>Keep Sale</button>
            <button type="button" className="btn btn-danger" onClick={() => closeSession(cancelModal.sessionId)}>Cancel Sale</button>
          </>}
        >
          <p className="muted" style={{ lineHeight: 1.5 }}>All items currently in this cart will be removed. This cannot be undone.</p>
        </Modal>
      )}

      {/* Header + open sales */}
      <header className="row-wrap" style={{ gap: 10 }}>
        <h1 className="page-title" style={{ marginRight: 8 }}>Sales</h1>
        <span className="small faint" style={{ marginRight: 4 }}>Active Sales ({sessions.length}/10)</span>
        <div className="row-wrap" style={{ gap: 8, flex: 1, minWidth: 0 }}>
          {sessions.map(s => {
            const isActive = s.id === activeSessionId;
            const count = s.cart.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
            const saleTotal = s.cart.reduce((sum, item) => sum + (item.unit_price * item.quantity), 0);
            return (
              <div
                key={s.id}
                className="row"
                style={{
                  gap: 2, paddingRight: 4, borderRadius: 12, background: isActive ? 'var(--surface)' : s.isHeld ? 'var(--warning-soft)' : 'var(--surface)',
                  border: isActive ? '2px solid var(--primary)' : '1px solid var(--border)'
                }}
              >
                <button
                  type="button"
                  onClick={() => handleSwitchSession(s.id)}
                  aria-current={isActive ? 'true' : undefined}
                  title={s.isHeld ? 'Held sale — click to open it' : `Switch to Sale #${s.sessionNumber}`}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1, border: 0, background: 'transparent', padding: '6px 4px 6px 12px', minHeight: 44, cursor: 'pointer', font: 'inherit', color: 'var(--text)', textAlign: 'left' }}
                >
                  <span className="row" style={{ gap: 6, fontSize: 13, fontWeight: isActive ? 700 : 600 }}>
                    <Icon name={s.customer ? 'user' : 'cart'} size={14} />
                    <span style={{ maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.customer ? s.customer.name : 'Walk-in'}</span>
                    {s.isHeld && <span className="badge badge-warning" style={{ fontSize: 10 }}>Held</span>}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--faint)' }}>
                    #{s.sessionNumber} · {count} {count === 1 ? 'item' : 'items'} · {formatMoney(saleTotal)}{s.pricingTier === 'wholesale' ? ' · Wholesale' : ''}
                  </span>
                </button>
                <button type="button" className="icon-btn danger" style={{ width: 30, height: 30 }} onClick={() => handlePromptCancelSale(s.id)} aria-label={`Close Sale #${s.sessionNumber}`} title="Close / cancel this sale">
                  <Icon name="x" size={14} strokeWidth={2} />
                </button>
              </div>
            );
          })}
          <button type="button" className="btn btn-dashed" onClick={handleCreateNewSale} disabled={sessions.length >= 10} title={sessions.length >= 10 ? 'Maximum 10 active sales reached' : 'Start another sale'}>
            <Icon name="plus" size={16} strokeWidth={2} /> New Sale
          </button>
        </div>
      </header>

      <div className="split" style={{ gap: 20 }}>
        {/* Products & scanner */}
        <section className="card stack" aria-label="Products" style={{ flex: '3 1 520px', minWidth: 0, padding: 18 }}>
          <label className="search-box soft lg">
            <Icon name="barcode" size={20} />
            <input
              ref={scanInputRef}
              className="no-drag"
              aria-label="Scan a barcode or search products"
              placeholder="Scan barcode (auto) or type & pause to search..."
              value={query}
              onChange={e => { if (unknownScan) setUnknownScan(null); handleScanChange(e); }}
              onKeyDown={handleScanKeyDown}
              disabled={!isActiveView || addCustomerModalOpen || cancelModal.show || stockWarning.show}
              tabIndex={!isActiveView ? -1 : 0}
            />
            <span className="kbd">Enter</span>
          </label>

          {/* Scan that matched no product */}
          {unknownScan && (
            <div className="alert alert-warning" style={{ alignItems: 'center' }}>
              <Icon name="alert" />
              <div className="grow">No product found for "<strong>{unknownScan}</strong>"</div>
              {onAddProduct && (
                <button type="button" className="btn btn-primary btn-sm" onClick={handleAddUnknownProduct}>
                  <Icon name="plus" size={16} strokeWidth={2} /> Add as New Product
                </button>
              )}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setUnknownScan(null); restoreFocusToScan(); }}>Dismiss</button>
            </div>
          )}

          {categories.length > 2 && (
            <div className="row-wrap" role="group" aria-label="Category" style={{ gap: 8 }}>
              {categories.map(c => (
                <button key={c} type="button" className={`chip ${activeCategory === c ? 'active' : ''}`} aria-pressed={activeCategory === c} onClick={() => { setCategoryFilter(c); restoreFocusToScan(); }}>{c}</button>
              ))}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 12 }}>
            {filteredProducts.map(p => {
              const stock = Number(p.stock_qty);
              const low = stock > 0 && stock <= Number(p.reorder_level || 0);
              return (
                <button
                  key={p.id}
                  type="button"
                  className="card clickable product-card"
                  onClick={() => { addToCart(p.id, 1); restoreFocusToScan(30); }}
                  aria-label={`Add ${p.name} to the sale`}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 10, padding: 12, textAlign: 'left', font: 'inherit', color: 'inherit', borderRadius: 14 }}
                >
                  <span className={`tile ${tintFor(p.category)}`}>{initialsOf(p.name)}</span>
                  <span style={{ fontWeight: 600, lineHeight: 1.3 }}>{p.name}</span>
                  <span className="row between" style={{ gap: 6 }}>
                    <span>
                      <span className={`num strong ${isWholesale && Number(p.wholesale_price) > 0 ? 'text-purple' : ''}`} style={{ fontSize: 15 }}>{formatMoney(priceFor(p))}</span>
                      {isWholesale && Number(p.wholesale_price) <= 0 && <span className="small faint" style={{ display: 'block', fontSize: 10 }}>Retail price (no W.S)</span>}
                    </span>
                    {stock <= 0
                      ? <span className="badge badge-danger" style={{ fontSize: 11 }}>{stock < 0 ? `${stock}` : 'Out'}</span>
                      : low
                        ? <span className="badge badge-warning" style={{ fontSize: 11 }}>{stock} left</span>
                        : <span className="badge badge-neutral" style={{ fontSize: 11 }}>{stock} in stock</span>}
                  </span>
                </button>
              );
            })}
          </div>
          {filteredProducts.length === 0 && (
            <div className="empty-state">{products.length === 0 ? 'No products yet. Add them on the Products screen.' : 'No products match your search.'}</div>
          )}
        </section>

        {/* Invoice */}
        <section className="card stack invoice" aria-label="Invoice" style={{ flex: '2 1 360px', minWidth: 0, padding: '18px 20px' }}>
          <div className="row between">
            <h2 className="card-title" style={{ fontSize: 17 }}>Invoice</h2>
            <span className="small muted">Sale #{activeSession?.sessionNumber}{activeSession?.isHeld ? ' · on hold' : ''}</span>
          </div>

          {/* Customer */}
          <div className="stack-sm">
            <div className="row between">
              <span className="field-label">Customer</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNewCustomerError(''); setAddCustomerModalOpen(true); }}>
                <Icon name="userPlus" size={16} /> Add Customer
              </button>
            </div>
            {selectedCustomer ? (
              <div className="row between" style={{ background: 'var(--primary-soft)', border: '1px solid #c9d8fd', borderRadius: 12, padding: '8px 10px 8px 12px' }}>
                <div style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <span className="strong" style={{ color: '#1e3a8a' }}>{selectedCustomer.name}</span>
                    {selectedCustomer.customer_type === 'wholesale'
                      ? <span className="badge badge-purple" style={{ fontSize: 11 }}>Wholesale</span>
                      : <span className="badge badge-info" style={{ fontSize: 11 }}>Retail</span>}
                  </div>
                  <div className="small" style={{ color: '#1d4ed8', marginTop: 2 }}>{selectedCustomer.phone || 'No phone number'}</div>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedCustomer(null)} title="Switch back to Walk-in Customer">Walk-in</button>
              </div>
            ) : (
              <div ref={dropdownRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-block no-drag"
                  style={{ justifyContent: 'space-between', fontWeight: 500 }}
                  onClick={() => setCustomerDropdownOpen(!customerDropdownOpen)}
                  aria-expanded={customerDropdownOpen}
                >
                  <span className="row" style={{ gap: 8 }}><Icon name="user" /> Walk-in Customer</span>
                  <Icon name="chevronDown" size={16} />
                </button>
                {customerDropdownOpen && (
                  <div className="card" style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 50, padding: 6, maxHeight: 280, overflowY: 'auto', boxShadow: 'var(--shadow-lg)' }}>
                    <label className="search-box soft" style={{ minHeight: 38, marginBottom: 4 }}>
                      <Icon name="search" size={16} />
                      <input
                        className="no-drag"
                        placeholder="Search by name or phone..."
                        value={customerSearchQuery}
                        onChange={e => setCustomerSearchQuery(e.target.value)}
                        onFocus={e => e.target.select?.()}
                        autoFocus
                      />
                    </label>
                    <button
                      type="button"
                      className="nav-item"
                      style={{ color: 'var(--text)', fontWeight: 600, minHeight: 40 }}
                      onClick={() => { setSelectedCustomer(null); setCustomerDropdownOpen(false); setCustomerSearchQuery(''); }}
                    >
                      <Icon name="cart" size={16} /> Walk-in Customer (Default)
                    </button>
                    {filteredCustomers.map(c => (
                      <button
                        key={c.id}
                        type="button"
                        className="nav-item"
                        style={{ color: 'var(--text)', minHeight: 48, flexDirection: 'column', alignItems: 'stretch', justifyContent: 'center', gap: 0 }}
                        onClick={() => {
                          setSelectedCustomer(c);
                          setCustomerDropdownOpen(false);
                          setCustomerSearchQuery('');
                          if (c.customer_type === 'wholesale') {
                            togglePricingTier('wholesale');
                            showToast('Wholesale customer selected: Pricing switched to Wholesale', 'info');
                          }
                        }}
                      >
                        <span className="row between"><span style={{ fontWeight: 600 }}>{c.name}</span>{c.customer_type === 'wholesale' ? <span className="badge badge-purple" style={{ fontSize: 10 }}>Wholesale</span> : <span className="badge badge-info" style={{ fontSize: 10 }}>Retail</span>}</span>
                        <span className="small faint">{c.phone || c.email || 'Registered customer'}</span>
                      </button>
                    ))}
                    {filteredCustomers.length === 0 && <div className="empty-state" style={{ padding: 12 }}>No matching customer</div>}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Price list */}
          <div className="segmented block" role="group" aria-label="Price list">
            <button type="button" className={!isWholesale ? 'active blue' : ''} aria-pressed={!isWholesale} onClick={() => togglePricingTier('retail')} title="Sell at regular Retail prices">Retail prices</button>
            <button type="button" className={isWholesale ? 'active purple' : ''} aria-pressed={isWholesale} onClick={() => togglePricingTier('wholesale')} title="Sell at bulk Wholesale prices">Wholesale prices</button>
          </div>

          {/* Cart lines */}
          <div style={{ maxHeight: 360, overflowY: 'auto', margin: '0 -4px', padding: '0 4px' }}>
            {cart.length === 0 && <div className="empty-state">Cart is empty. Scan a barcode or tap a product to start the bill.</div>}
            {cart.map(item => {
              const inStock = stockFor(item.product_id);
              return (
                <div
                  // a new key replays the flash on every scan of the same product
                  key={flash && flash.id === item.product_id ? `${item.product_id}-${flash.at}` : item.product_id}
                  data-line={item.product_id}
                  className={`cart-line${flash && flash.id === item.product_id ? ' flash' : ''}`}
                  style={{ padding: '10px 6px', borderTop: '1px solid var(--line)' }}
                >
                  {/* Line 1: the product name gets the full width */}
                  <div className="row between" style={{ gap: 8, alignItems: 'flex-start' }}>
                    <div className="grow">
                      <div style={{ fontWeight: 600, lineHeight: 1.35 }}>{item.name}</div>
                      {inStock !== null && item.quantity > inStock && (
                        <div className="small text-warning" style={{ fontWeight: 600, marginTop: 2 }}>
                          {inStock <= 0 ? 'Out of stock' : `Only ${inStock} in stock`}
                        </div>
                      )}
                    </div>
                    <button type="button" className="icon-btn danger" style={{ width: 30, height: 30 }} onClick={() => removeFromCart(item.product_id)} aria-label={`Remove ${item.name}`} title="Remove"><Icon name="x" size={16} strokeWidth={2} /></button>
                  </div>
                  {/* Line 2: unit price · quantity · line total */}
                  <div className="row between" style={{ gap: 8, marginTop: 6 }}>
                    <span className="small faint num">{formatMoney(item.unit_price)} each</span>
                  <div className="row" style={{ gap: 0, border: '1px solid var(--border)', borderRadius: 10 }}>
                    <button type="button" className="icon-btn" onClick={() => updateQuantity(item.product_id, String(Math.max(1, Number(item.quantity) - 1)))} aria-label={`One less ${item.name}`}><Icon name="minus" size={16} strokeWidth={2} /></button>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      className="no-drag num"
                      value={String(item.quantity)}
                      onChange={e => updateQuantity(item.product_id, e.target.value)}
                      aria-label={`Quantity of ${item.name}`}
                      title={item.quantity > 0 ? '' : 'Enter a quantity or remove this item'}
                      style={{ width: 46, minHeight: 36, border: 0, textAlign: 'center', fontWeight: 700, font: '700 14px var(--font)', background: 'transparent', color: 'var(--text)', borderRadius: 6, boxShadow: item.quantity > 0 ? 'none' : 'inset 0 0 0 2px var(--danger)' }}
                    />
                    <button type="button" className="icon-btn" onClick={() => updateQuantity(item.product_id, String(Number(item.quantity) + 1))} aria-label={`One more ${item.name}`}><Icon name="plus" size={16} strokeWidth={2} /></button>
                  </div>
                  <div className="num strong text-right" style={{ minWidth: 96 }}>{formatMoney(item.unit_price * item.quantity)}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Totals */}
          <div className="stack-sm">
            <div className="row between muted"><span>Items</span><span className="num">{itemCount}</span></div>
            <div className="row between" style={{ borderTop: '1px dashed var(--border-strong)', paddingTop: 12, alignItems: 'baseline' }}>
              <span style={{ fontWeight: 600, fontSize: 15 }}>Total</span>
              <span className="num" style={{ fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 800 }}>{formatMoney(total())}</span>
            </div>
          </div>

          {/* Actions */}
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => submitSale()} disabled={savingSale}>
            <Icon name="check" size={20} strokeWidth={2.2} />
            {savingSale ? 'Saving...' : 'Complete Sale'}
          </button>
          <div className="grid-2" style={{ gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => submitSale({ print: true })} disabled={savingSale} title="Save the sale, then print its receipt with the bill number">
              <Icon name="printer" /> Complete &amp; Print
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => { if (activeSession?.isHeld) handleResumeSale(activeSessionId); else handleHoldCurrentSale(); }}
              title={activeSession?.isHeld ? 'Resume this sale' : 'Put this sale on hold and open another'}
            >
              <Icon name={activeSession?.isHeld ? 'play' : 'pause'} /> {activeSession?.isHeld ? 'Resume Sale' : 'Hold Sale'}
            </button>
          </div>
          <div className="row between">
            <button type="button" className="btn btn-ghost btn-sm" onClick={printBill} title="Print the current cart before saving (no bill number yet)">
              <Icon name="printer" size={16} /> Print Draft Bill
            </button>
            <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => handlePromptCancelSale(activeSessionId)} title="Discard this sale">
              <Icon name="x" size={16} strokeWidth={2} /> Cancel Sale
            </button>
          </div>
        </section>
      </div>

      {/* Add Customer directly from Sales */}
      {addCustomerModalOpen && (
        <Modal
          title="Add Customer to Sale"
          icon={<span className="modal-icon tint-blue"><Icon name="userPlus" /></span>}
          onClose={() => setAddCustomerModalOpen(false)}
          onSubmit={handleQuickAddCustomer}
          footer={<>
            <button type="button" className="btn btn-secondary" onClick={() => setAddCustomerModalOpen(false)} disabled={savingNewCustomer}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={savingNewCustomer}>{savingNewCustomer ? 'Saving...' : 'Save & Select'}</button>
          </>}
        >
          {newCustomerError && <div className="alert alert-error"><Icon name="alert" /><div className="grow">{newCustomerError}</div></div>}
          <label className="field">
            <span className="field-label">Customer Name *</span>
            <input ref={quickCustNameInputRef} className="input no-drag" required placeholder="e.g. Ali Raza" value={newCustomerForm.name} onChange={e => setNewCustomerForm({ ...newCustomerForm, name: e.target.value })} onFocus={e => e.target.select?.()} />
          </label>
          <div className="grid-2">
            <label className="field">
              <span className="field-label">Phone Number</span>
              <input className="input no-drag" placeholder="e.g. 03001234567" value={newCustomerForm.phone} onChange={e => setNewCustomerForm({ ...newCustomerForm, phone: e.target.value })} onFocus={e => e.target.select?.()} />
            </label>
            <label className="field">
              <span className="field-label">Customer Type</span>
              <select className="select no-drag" value={newCustomerForm.customer_type || 'retail'} onChange={e => setNewCustomerForm({ ...newCustomerForm, customer_type: e.target.value })}>
                <option value="retail">Retail Customer</option>
                <option value="wholesale">Wholesale Customer</option>
              </select>
            </label>
          </div>
          <label className="field">
            <span className="field-label">Email</span>
            <input className="input no-drag" type="email" placeholder="e.g. ali@example.com" value={newCustomerForm.email} onChange={e => setNewCustomerForm({ ...newCustomerForm, email: e.target.value })} onFocus={e => e.target.select?.()} />
          </label>
          <label className="field">
            <span className="field-label">Address</span>
            <input className="input no-drag" placeholder="e.g. Street 4, Sector G-9" value={newCustomerForm.address} onChange={e => setNewCustomerForm({ ...newCustomerForm, address: e.target.value })} />
          </label>
          <label className="field">
            <span className="field-label">Notes</span>
            <textarea className="textarea no-drag" rows={2} placeholder="e.g. Regular wholesale customer" value={newCustomerForm.notes} onChange={e => setNewCustomerForm({ ...newCustomerForm, notes: e.target.value })} />
          </label>
        </Modal>
      )}
    </div>
  );
}
