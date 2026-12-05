// src/utils/date.js

// A date as YYYY-MM-DD in this computer's own timezone, for <input type="date"> defaults.
// new Date().toISOString() gives the UTC date instead, which is still "yesterday"
// between midnight and 5 AM in Pakistan.
export function localDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
