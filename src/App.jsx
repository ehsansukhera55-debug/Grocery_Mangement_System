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

export default function App() {
  // state to track which view is active
  const [view, setView] = useState('dashboard');

  // Load the shop's details (name, phone...) once, for the sidebar and receipts
  useEffect(() => {
    loadStoreProfile().catch(err => console.error('Could not load shop details', err));
  }, []);

  return (
    <div style={{ display: 'flex', height: '100vh' }}>
      {/* Sidebar controls navigation */}
      <Sidebar active={view} onNavigate={setView} />

      {/* Main area switches content */}
      <main style={{ flex: 1, padding: '1rem', overflowY: 'auto' }}>
        {view === 'dashboard' && <Dashboard onNavigate={setView} />}
        {view === 'products' && <ProductList />}
        {view === 'customers' && <Customers />}
        {view === 'suppliers' && <Suppliers />}
        {view === 'purchases' && <Purchases />}
        {view === 'sales-history' && <SalesHistory onNavigate={setView} />}
        {view === 'settings' && <Settings />}
        {/* Keep SalesPanel mounted to preserve active multiple sales sessions and carts */}
        <div style={{ display: view === 'sales' ? 'block' : 'none' }}>
          <SalesPanel isActiveView={view === 'sales'} />
        </div>
      </main>
    </div>
  );
}
