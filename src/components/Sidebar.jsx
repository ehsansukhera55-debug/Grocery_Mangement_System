// src/components/Sidebar.jsx
import React from "react";
import { APP_NAME, useStoreProfile } from "../config/store";

const NAV_ITEMS = [
  { view: "dashboard", label: "📊 Dashboard" },
  { view: "products", label: "🧾 Products" },
  { view: "customers", label: "👥 Customers" },
  { view: "suppliers", label: "🏷 Suppliers" },
  { view: "purchases", label: "🛒 Purchases" },
  { view: "sales", label: "💳 Sales" },
  { view: "sales-history", label: "📜 Sales History" },
];

export default function Sidebar({ active, onNavigate }) {
  const shop = useStoreProfile();

  const navItem = ({ view, label }) => (
    <div key={view} className={`nav-item ${active === view ? "active" : ""}`} onClick={() => onNavigate(view)}>
      {label}
    </div>
  );

  return (
    <aside className="sidebar">
      <div className="logo">
        <img src="./icon.png" alt={`${APP_NAME} logo`} style={{ width: 40, height: 40, flexShrink: 0 }} />
        <div style={{ minWidth: 0 }}>
          <div>{APP_NAME}</div>
          <div
            style={{ fontSize: 12, opacity: 0.85, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            title={shop.name || "Point of Sale"}
          >
            {shop.name || "Point of Sale"}
          </div>
        </div>
      </div>

      {NAV_ITEMS.map(navItem)}

      <div style={{ marginTop: "auto" }}>
        {navItem({ view: "settings", label: "⚙️ Settings" })}
      </div>
    </aside>
  );
}
