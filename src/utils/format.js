// src/utils/format.js — one money and one date format for every screen, receipt and copied bill.

// 1450 -> "1,450.00"
export function formatAmount(n) {
  return Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// 1450 -> "Rs 1,450.00"
export function formatMoney(n) {
  return 'Rs ' + formatAmount(n);
}

function toDate(value) {
  if (value instanceof Date) return value;
  // SQLite's CURRENT_TIMESTAMP ("2026-12-05 13:22:00") is UTC but has no zone marker
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(value)) {
    return new Date(value.replace(' ', 'T') + 'Z');
  }
  return new Date(value);
}

// "Dec 5, 2026" (in the computer's own language settings)
export function formatDate(value) {
  const d = toDate(value);
  return isNaN(d.getTime()) ? String(value ?? '') : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

// "Dec 5, 2026, 6:54 PM" — no seconds
export function formatDateTime(value) {
  const d = toDate(value);
  return isNaN(d.getTime())
    ? String(value ?? '')
    : d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
