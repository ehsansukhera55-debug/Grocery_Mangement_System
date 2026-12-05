// src/App.jsx
import React, { useEffect, useState } from 'react';
import Sidebar from './components/Sidebar';
import Dashboard from './components/Dashboard';
import ProductList from './components/ProductList';
import SalesPanel from './components/SalesPanel';
import Customers from './components/Customers';
import Suppliers from './components/Suppliers';
import Purchases from './components/Purchases';
import SalesHistory from './components/SalesHistory';
import Settings from './components/Settings';
import { loadStoreProfile } from './config/store';

// Cartly reopens on the screen the cashier was last using
const LAST_VIEW_KEY = 'cartly.lastView';
const VIEWS = ['dashboard', 'sales', 'sales-history', 'customers', 'products', 'purchases', 'suppliers', 'settings'];

function loadLastView() {
  try {
    const saved = localStorage.getItem(LAST_VIEW_KEY);
    return VIEWS.includes(saved) ? saved : 'dashboard';
  } catch (_) {
    return 'dashboard';
  }
}

export default function App() {
  // state to track which view is active
  const [view, setView] = useState(loadLastView);

  useEffect(() => {
    try { localStorage.setItem(LAST_VIEW_KEY, view); } catch (_) { /* not critical */ }
  }, [view]);

  // A screen can be opened with a filter already on (Dashboard low stock -> Products "Low stock")
  const [productsFilter, setProductsFilter] = useState(null);

  function navigate(next, options = {}) {
    setProductsFilter(options.stockFilter || null);
    setView(next);
  }

  // Load the shop's details (name, phone...) once, for the sidebar and receipts
  useEffect(() => {
    loadStoreProfile().catch(err => console.error('Could not load shop details', err));
  }, []);

  // Sales -> "Add as New Product" for a scan that matched nothing -> back to Sales with it in the cart
  const [productPrefill, setProductPrefill] = useState(null); // { sku } or { name }
  const [pendingCartAddId, setPendingCartAddId] = useState(null);

  function addProductFromSale(prefill) {
    setProductPrefill(prefill);
    navigate('products');
  }

  function returnToSale(newProductId) {
    setProductPrefill(null);
    setPendingCartAddId(newProductId || null);
    navigate('sales');
  }

  return (
    <div className="app-shell">
      {/* Sidebar controls navigation */}
      <Sidebar active={view} onNavigate={navigate} />

      {/* Main area switches content */}
      <main className="main">
        {view === 'dashboard' && <Dashboard onNavigate={navigate} />}
        {view === 'products' && <ProductList prefill={productPrefill} onPrefillDone={returnToSale} initialStockFilter={productsFilter} />}
        {view === 'customers' && <Customers />}
        {view === 'suppliers' && <Suppliers />}
        {view === 'purchases' && <Purchases />}
        {view === 'sales-history' && <SalesHistory onNavigate={navigate} />}
        {view === 'settings' && <Settings />}
        {/* Keep SalesPanel mounted to preserve active multiple sales sessions and carts */}
        <div style={{ display: view === 'sales' ? 'block' : 'none' }}>
          <SalesPanel
            isActiveView={view === 'sales'}
            onAddProduct={addProductFromSale}
            pendingCartAddId={pendingCartAddId}
            onPendingCartAddHandled={() => setPendingCartAddId(null)}
          />
        </div>
      </main>
    </div>
  );
}
