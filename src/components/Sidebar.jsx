// src/components/Sidebar.jsx
import React from "react";
import Icon from "./Icon";
import { APP_NAME, useStoreProfile } from "../config/store";

// Grouped so the cashier finds things by task: selling vs. stock
const NAV = [
  { section: "Overview", items: [{ view: "dashboard", label: "Dashboard", icon: "dashboard" }] },
  {
    section: "Selling",
    items: [
      { view: "sales", label: "Sales", icon: "cart" },
      { view: "sales-history", label: "Sales History", icon: "receipt" },
      { view: "customers", label: "Customers", icon: "users" },
    ],
  },
  {
    section: "Stock",
    items: [
      { view: "products", label: "Products", icon: "box" },
      { view: "purchases", label: "Purchases", icon: "clipboard" },
      { view: "suppliers", label: "Suppliers", icon: "truck" },
    ],
  },
];

export default function Sidebar({ active, onNavigate }) {
  const shop = useStoreProfile();

  const item = ({ view, label, icon }) => (
    <button
      key={view}
      type="button"
      className={`nav-item ${active === view ? "active" : ""}`}
      aria-current={active === view ? "page" : undefined}
      onClick={() => onNavigate(view)}
    >
      <Icon name={icon} />
      {label}
    </button>
  );

  return (
    <aside className="sidebar" aria-label="Main navigation">
      <div className="brand">
        <img src="./icon.png" alt={`${APP_NAME} logo`} />
        <div style={{ minWidth: 0 }}>
          <div className="brand-name">{APP_NAME}</div>
          <div className="brand-shop" title={shop.name || "Point of Sale"}>{shop.name || "Point of Sale"}</div>
        </div>
      </div>

      {NAV.map(group => (
        <React.Fragment key={group.section}>
          <div className="nav-section">{group.section}</div>
          {group.items.map(item)}
        </React.Fragment>
      ))}

      <div className="nav-bottom">{item({ view: "settings", label: "Settings", icon: "settings" })}</div>
    </aside>
  );
}
