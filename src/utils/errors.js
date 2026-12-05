// src/utils/errors.js
// Errors thrown by the backend reach the screens as
//   "Error invoking remote method 'customers:add': Error: <message>"
// This returns just <message>, which is written for the shop user.
export function errorMessage(err, fallback = 'Something went wrong') {
  const clean = String(err?.message || '')
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^(Sqlite)?Error:\s*/i, '')
    .trim();
  return clean || fallback;
}
