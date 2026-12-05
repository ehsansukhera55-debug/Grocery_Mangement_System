// src/utils/receipt.js — the one receipt layout used by Sales, Sales History and Customers.
//
// A "bill" has the same shape as window.api.sales.getDetails() returns:
//   { id?, date, customer_name, customer_phone?, pricing_tier, total_amount,
//     items: [{ product_name (or name), quantity, unit_price }] }
// id is left out for a cart that has not been saved yet.
//
// The header and footer come from the shop's own details (Settings), not from Cartly.
import { getStoreProfile } from '../config/store';
import { formatAmount, formatDateTime } from './format';

// Names typed by users go into HTML, so characters like < and & must be escaped
// or they break the printed receipt.
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

const money = formatAmount; // "1,450.00" — callers add the "Rs "
const itemName = item => item.product_name || item.name || 'Product';
const lineTotal = item => (Number(item.quantity) || 0) * (Number(item.unit_price) || 0);
const tierLabel = bill => (bill.pricing_tier === 'wholesale' ? 'Wholesale' : 'Retail');

function receiptHtml(bill, shop) {
  const rows = (bill.items || []).map(item => `
      <tr>
        <td>${escapeHtml(itemName(item))} x ${escapeHtml(item.quantity)}</td>
        <td style="text-align: right;">Rs ${money(lineTotal(item))}</td>
      </tr>`).join('');

  const title = `${shop.name ? `${shop.name} - ` : ''}${bill.id ? `Bill #${bill.id}` : 'Bill'}`;

  return `<!DOCTYPE html>
<html>
<head>
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 15px; font-size: 14px; color: #000; }
    .center { text-align: center; }
    hr { border: none; border-top: 1px dashed #000; margin: 8px 0; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 4px 0; }
    .total { font-size: 18px; font-weight: bold; }
  </style>
</head>
<body>
  <div class="center">
    ${shop.name ? `<h2 style="margin: 0 0 4px 0;">${escapeHtml(shop.name)}</h2>` : ''}
    ${shop.address ? `<div>${escapeHtml(shop.address)}</div>` : ''}
    ${shop.phone ? `<div>${escapeHtml(shop.phone)}</div>` : ''}
  </div>
  <hr>
  ${bill.id ? `<div><strong>Bill #:</strong> #${escapeHtml(bill.id)}</div>` : ''}
  <div><strong>Customer:</strong> ${escapeHtml(bill.customer_name || 'Walk-in Customer')}</div>
  ${bill.customer_phone ? `<div><strong>Phone:</strong> ${escapeHtml(bill.customer_phone)}</div>` : ''}
  <div><strong>Pricing:</strong> ${tierLabel(bill)}</div>
  <div><strong>Date:</strong> ${escapeHtml(formatDateTime(bill.date || new Date()))}</div>
  <hr>
  <table>${rows}
  </table>
  <hr>
  <div class="total">Total: Rs ${money(bill.total_amount)}</div>
  ${shop.receiptFooter ? `<hr>\n  <div class="center" style="margin-top: 10px;">${escapeHtml(shop.receiptFooter)}</div>` : ''}
</body>
</html>`;
}

// Opens the receipt in a small window and sends it to the printer.
// Returns false if the window could not be opened (e.g. pop-ups blocked).
export function printReceipt(bill) {
  const win = window.open('', '', 'width=400,height=700');
  if (!win) return false;
  win.document.write(receiptHtml(bill, getStoreProfile()));
  win.document.close();
  win.focus();
  win.print();
  win.close();
  return true;
}

// Plain-text version for pasting into WhatsApp / SMS.
export function receiptText(bill) {
  if (!bill) return '';
  const shop = getStoreProfile();
  const divider = '--------------------------------';
  const items = (bill.items || [])
    .map(item => `${itemName(item)} x ${item.quantity} = Rs ${money(lineTotal(item))}`)
    .join('\n');

  return [
    shop.name ? `🧾 *${shop.name.toUpperCase()}*` : '🧾 *BILL*',
    shop.address,
    shop.phone,
    divider,
    bill.id ? `Bill #: #${bill.id}` : '',
    `Date: ${formatDateTime(bill.date || new Date())}`,
    `Customer: ${bill.customer_name || 'Walk-in Customer'}`,
    bill.customer_phone ? `Phone: ${bill.customer_phone}` : '',
    `Pricing: ${tierLabel(bill)}`,
    divider,
    items,
    divider,
    `*TOTAL: Rs ${money(bill.total_amount)}*`,
    shop.receiptFooter ? divider : '',
    shop.receiptFooter,
  ].filter(Boolean).join('\n');
}
