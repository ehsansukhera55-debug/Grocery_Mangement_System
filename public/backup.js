// public/backup.js — backup & restore of Cartly's data file.
// No Electron APIs in here (the main process supplies dialogs), so all of it can be tested.
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const AUTO_PREFIX = 'Cartly-auto-';
const KEEP_AUTO = 7;

// Local time, safe for file names: 2026-12-05_19-30
function stamp(date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}-${p(date.getMinutes())}`;
}

function defaultBackupName(date = new Date()) {
  return `Cartly-backup-${stamp(date)}.db`;
}

// Checks that a file is a readable, undamaged Cartly database and summarises what's in it.
// Throws an Error with a message meant for the shop user when it is not.
function inspectBackup(filePath) {
  if (!filePath || !fs.existsSync(filePath)) throw new Error('The backup file could not be found.');
  let file;
  try {
    file = new Database(filePath, { readonly: true, fileMustExist: true });
    const tables = new Set(file.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(t => t.name));
    if (!['products', 'sales', 'sales_items', 'customers'].every(t => tables.has(t))) {
      throw new Error('This file is not a Cartly backup.');
    }
    const check = file.prepare('PRAGMA quick_check').get();
    if (Object.values(check)[0] !== 'ok') throw new Error('This backup file is damaged and cannot be restored.');

    const count = sql => file.prepare(sql).get().c;
    const hasColumn = (table, col) => file.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === col);
    const shop = tables.has('settings') ? file.prepare("SELECT value FROM settings WHERE key = 'store_name'").get() : null;
    return {
      shopName: shop?.value || '',
      products: count(`SELECT COUNT(*) AS c FROM products${hasColumn('products', 'is_active') ? ' WHERE is_active = 1' : ''}`),
      customers: count(`SELECT COUNT(*) AS c FROM customers${hasColumn('customers', 'is_active') ? ' WHERE is_active = 1' : ''}`),
      suppliers: tables.has('suppliers') ? count('SELECT COUNT(*) AS c FROM suppliers') : 0,
      sales: count('SELECT COUNT(*) AS c FROM sales'),
      lastSaleDate: file.prepare('SELECT MAX(date) AS d FROM sales').get().d || null,
      fileSize: fs.statSync(filePath).size,
    };
  } catch (err) {
    if (err.code === 'SQLITE_NOTADB' || /not a database/i.test(err.message)) throw new Error('This file is not a Cartly backup.');
    throw err;
  } finally {
    if (file && file.open) file.close();
  }
}

// Replaces the live data file with a backup. The current data is saved to safetyDir first,
// so a restore can always be undone by restoring that safety copy.
//   backupCurrent(file): writes a copy of the live data   closeDb() / reopenDb(): from the caller
async function restoreDatabase({ backupFile, dbPath, safetyDir, backupCurrent, closeDb, reopenDb, now = new Date() }) {
  inspectBackup(backupFile); // never swap in a file that is not a valid Cartly backup

  fs.mkdirSync(safetyDir, { recursive: true });
  const safetyCopy = path.join(safetyDir, `Cartly-before-restore-${stamp(now)}.db`);
  await backupCurrent(safetyCopy);

  // Copy first, so a failed copy leaves the live data untouched
  const temp = `${dbPath}.restoring`;
  fs.copyFileSync(backupFile, temp);

  closeDb();
  try {
    // A leftover journal from the old file must not be applied to the restored one
    for (const ext of ['-journal', '-wal', '-shm']) fs.rmSync(dbPath + ext, { force: true });
    fs.renameSync(temp, dbPath);
  } catch (err) {
    fs.rmSync(temp, { force: true });
    reopenDb(); // the original file was not replaced
    throw new Error(`Could not replace the data file: ${err.message}`);
  }
  reopenDb(); // loading it again also brings an older backup up to date
  return { safetyCopy };
}

// Saves one automatic backup a day into `folder` and keeps the newest `keep` of them.
// Only files Cartly named "Cartly-auto-…" are ever removed from that folder.
async function autoBackupIfDue({ folder, lastAt, backupTo, now = new Date(), everyHours = 24, keep = KEEP_AUTO }) {
  if (lastAt && now - new Date(lastAt) < everyHours * 3600 * 1000) return null;
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `${AUTO_PREFIX}${stamp(now)}.db`);
  await backupTo(file);

  const autos = fs.readdirSync(folder).filter(f => f.startsWith(AUTO_PREFIX) && f.endsWith('.db')).sort();
  for (const old of autos.slice(0, Math.max(0, autos.length - keep))) {
    fs.rmSync(path.join(folder, old), { force: true });
  }
  return file;
}

module.exports = { inspectBackup, restoreDatabase, autoBackupIfDue, defaultBackupName, stamp, KEEP_AUTO };
