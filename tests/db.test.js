// tests/db.test.js — backend tests for public/db-main.js
// Run with `npm test`. It runs under Electron's built-in Node so the compiled SQLite
// module matches; every test gets its own throwaway database in the temp folder.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DB_MAIN = path.join(__dirname, '..', 'public', 'db-main.js');

// Load a fresh copy of db-main pointed at a new empty folder (optionally pre-seeded).
function openTestDb(seed) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cartly-test-'));
  if (seed) seed(dir);
  process.env.GROCERY_DB_DIR = dir;
  delete require.cache[require.resolve(DB_MAIN)];
  const db = require(DB_MAIN);
  const raw = db._db;
  return {
    db,
    stock: id => raw.prepare('SELECT stock_qty FROM products WHERE id = ?').get(id).stock_qty,
    count: table => raw.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c,
    raw,
    close() {
      raw.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

function withShop(fn) {
  const t = openTestDb();
  try {
    const supplier = t.db.addSupplier({ name: 'Test Supplier' });
    const milk = t.db.addProduct({ name: 'Milk', price: 100, purchase_price: 60, stock_qty: 10, supplier_id: supplier.id });
    const bread = t.db.addProduct({ name: 'Bread', price: 50, purchase_price: 30, stock_qty: 10 });
    fn({ ...t, supplier, milk: Number(milk.id), bread: Number(bread.id) });
  } finally {
    t.close();
  }
}

test('a sale with quantity 0 is rejected and nothing is saved', () => withShop(({ db, milk, bread, stock, count }) => {
  assert.throws(
    () => db.addSale({ items: [
      { product_id: milk, quantity: 2, unit_price: 100 },
      { product_id: bread, quantity: 0, unit_price: 50 },
    ] }),
    /Bread.*greater than 0/
  );
  assert.equal(count('sales'), 0);
  assert.equal(stock(milk), 10);
  assert.equal(stock(bread), 10);
}));

test('negative and fractional quantities are rejected', () => withShop(({ db, bread, stock }) => {
  assert.throws(() => db.addSale({ items: [{ product_id: bread, quantity: -3, unit_price: 50 }] }), /greater than 0/);
  assert.throws(() => db.addSale({ items: [{ product_id: bread, quantity: 1.5, unit_price: 50 }] }), /whole number/);
  assert.equal(stock(bread), 10);
}));

test('the saved total comes from the sale lines, not from the screen', () => withShop(({ db, milk, bread }) => {
  const saleId = db.addSale({
    total_amount: 1, // deliberately wrong
    items: [
      { product_id: milk, quantity: 2, unit_price: 100 },
      { product_id: bread, quantity: 1, unit_price: 50 },
    ],
  });
  assert.equal(db.getSaleDetails(saleId).total_amount, 250);
}));

test('selling more than is in stock needs the cashier to confirm', () => withShop(({ db, milk, stock, count }) => {
  assert.throws(
    () => db.addSale({ items: [{ product_id: milk, quantity: 11, unit_price: 100 }] }),
    /Not enough stock for: Milk \(in stock: 10, in cart: 11\)/
  );
  assert.equal(count('sales'), 0);

  db.addSale({ allow_oversell: true, items: [{ product_id: milk, quantity: 11, unit_price: 100 }] });
  assert.equal(stock(milk), -1);
}));

test('the stock check adds up the same product across lines', () => withShop(({ db, milk }) => {
  assert.throws(
    () => db.addSale({ items: [
      { product_id: milk, quantity: 6, unit_price: 100 },
      { product_id: milk, quantity: 6, unit_price: 100 },
    ] }),
    /in cart: 12/
  );
}));

test('a deleted product in a cart gives a clear error', () => withShop(({ db, milk }) => {
  db.deleteProduct(milk);
  assert.throws(() => db.addSale({ items: [{ product_id: milk, quantity: 1, unit_price: 100 }] }), /no longer exists/);
}));

test('profit of past sales does not change when a purchase changes the cost', () => withShop(({ db, milk, supplier }) => {
  db.addSale({ items: [{ product_id: milk, quantity: 2, unit_price: 100 }] }); // profit 2 x (100 - 60) = 80
  assert.equal(db.getStats().totalProfit, 80);

  db.addPurchase({ supplier_id: supplier.id, items: [{ product_id: milk, quantity: 5, unit_cost: 90 }] });
  assert.equal(db.getStats().totalProfit, 80, 'old sale keeps its original cost');
  assert.equal(db.getDashboardStats().totalProfit, 80);

  db.addSale({ items: [{ product_id: milk, quantity: 1, unit_price: 100 }] }); // new sale uses cost 90 -> profit 10
  assert.equal(db.getStats().totalProfit, 90);
}));

test('adding and editing a product records the stock change in history', () => withShop(({ db, milk, raw, stock }) => {
  const history = () => raw.prepare('SELECT change_qty, note FROM stock_history WHERE product_id = ? ORDER BY id').all(milk);
  assert.deepEqual(history(), [{ change_qty: 10, note: 'Opening stock' }]);

  const product = db.getProducts().find(p => p.id === milk);
  db.updateProduct({ ...product, stock_qty: 25 });
  assert.equal(stock(milk), 25);
  assert.deepEqual(history().at(-1), { change_qty: 15, note: 'Manual stock adjustment (product edit)' });

  db.updateProduct({ ...product, stock_qty: 25, price: 120 }); // stock unchanged -> no new entry
  assert.equal(history().length, 2);
}));

test('clearing the Dashboard figures zeroes sales totals but deletes nothing', () => withShop(({ db, milk, stock, count }) => {
  db.addSale({ date: '2026-01-01T10:00:00.000Z', items: [{ product_id: milk, quantity: 2, unit_price: 100 }] });
  assert.equal(db.getDashboardStats().totalSales, 200);
  assert.equal(db.getDashboardStats().dashboardResetAt, null);

  db.resetDashboard();
  const cleared = db.getDashboardStats('2026-01-01T00:00:00.000Z', '2099-01-01T00:00:00.000Z');
  assert.equal(cleared.totalSales, 0);
  assert.equal(cleared.totalProfit, 0);
  assert.equal(cleared.totalTransactions, 0);
  assert.equal(cleared.periodSales, 0, 'a date range reaching back before the reset still starts at the reset');
  assert.equal(db.getStats().totalSales, 0);
  assert.ok(cleared.dashboardResetAt);

  // Nothing deleted, nothing restored
  assert.equal(count('sales'), 1);
  assert.equal(db.getSales({}).length, 1, 'the bill is still in Sales History');
  assert.equal(stock(milk), 8, 'stock does not come back');
  assert.equal(cleared.totalProducts, 2);

  // Sales after the reset are counted again
  db.addSale({ date: new Date(Date.now() + 1000).toISOString(), items: [{ product_id: milk, quantity: 1, unit_price: 100 }] });
  const later = db.getDashboardStats('2026-01-01T00:00:00.000Z', '2099-01-01T00:00:00.000Z');
  assert.equal(later.totalSales, 100);
  assert.equal(later.periodSales, 100);
  assert.equal(later.periodProductsSold, 1);
  assert.equal(later.totalProfit, 40);
}));

test('an old database gets each past sale line costed at today\'s cost', () => {
  const Database = require('better-sqlite3');
  const t = openTestDb(dir => {
    // Shape of a database created before sales_items.unit_cost existed
    const old = new Database(path.join(dir, 'cartly.db'));
    old.exec(`
      CREATE TABLE products (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, sku TEXT UNIQUE, category TEXT,
        price REAL NOT NULL DEFAULT 0, purchase_price REAL NOT NULL DEFAULT 0, stock_qty INTEGER DEFAULT 0, reorder_level INTEGER DEFAULT 0);
      CREATE TABLE sales (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER, date DATETIME DEFAULT CURRENT_TIMESTAMP, total_amount REAL);
      CREATE TABLE sales_items (id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER, product_id INTEGER, quantity INTEGER, unit_price REAL);
      INSERT INTO products (name, price, purchase_price, stock_qty) VALUES ('Old Milk', 100, 70, 5);
      INSERT INTO sales (total_amount) VALUES (200);
      INSERT INTO sales_items (sale_id, product_id, quantity, unit_price) VALUES (1, 1, 2, 100);
    `);
    old.close();
  });
  try {
    assert.equal(t.raw.prepare('SELECT unit_cost FROM sales_items WHERE id = 1').get().unit_cost, 70);
    assert.equal(t.db.getStats().totalProfit, 60);
  } finally {
    t.close();
  }
});

test('shop details start empty with a default receipt message, and can be saved', () => {
  const t = openTestDb();
  try {
    assert.deepEqual(t.db.getStoreProfile(), { name: '', phone: '', address: '', receiptFooter: 'Thank You For Shopping!' });

    const saved = t.db.updateStoreProfile({ name: '  Al-Madina Store ', phone: '0300-1234567', address: 'Main Bazaar', receiptFooter: '' });
    assert.deepEqual(saved, { name: 'Al-Madina Store', phone: '0300-1234567', address: 'Main Bazaar', receiptFooter: '' });
    assert.deepEqual(t.db.getStoreProfile(), saved, 'an emptied receipt message stays empty');

    assert.throws(() => t.db.updateStoreProfile({ name: '   ' }), /Shop name is required/);
    assert.throws(() => t.db.updateStoreProfile({ name: 'x'.repeat(81) }), /too long/);
    assert.equal(t.db.getStoreProfile().name, 'Al-Madina Store', 'a failed save changes nothing');
  } finally {
    t.close();
  }
});

test('an old Nirala Store database is copied once, and never over existing Cartly data', () => {
  const { copyLegacyDatabase } = require(path.join(__dirname, '..', 'public', 'legacy-db.js'));
  const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'cartly-appdata-'));
  try {
    const newDb = path.join(appData, 'Cartly', 'cartly.db');
    assert.equal(copyLegacyDatabase(appData, newDb), null, 'nothing to copy on a fresh computer');
    assert.equal(fs.existsSync(newDb), false);

    fs.mkdirSync(path.join(appData, 'nirala-store'));
    fs.writeFileSync(path.join(appData, 'nirala-store', 'grocery.db'), 'old shop data');
    assert.ok(copyLegacyDatabase(appData, newDb));
    assert.equal(fs.readFileSync(newDb, 'utf8'), 'old shop data');
    assert.ok(fs.existsSync(path.join(appData, 'nirala-store', 'grocery.db')), 'old file kept as a backup');

    fs.writeFileSync(newDb, 'new cartly data');
    assert.equal(copyLegacyDatabase(appData, newDb), null);
    assert.equal(fs.readFileSync(newDb, 'utf8'), 'new cartly data', 'existing Cartly data is never overwritten');
  } finally {
    fs.rmSync(appData, { recursive: true, force: true });
  }
});

test('reactivating a customer or supplier cannot create duplicates', () => {
  const t = openTestDb();
  try {
    const ali = t.db.addCustomer({ name: 'Ali', phone: '0300-1111111' });
    t.db.toggleCustomerActive(ali.id, false);
    t.db.addCustomer({ name: 'Ali Raza', phone: '0300-1111111' }); // phone is free while Ali is inactive
    assert.throws(() => t.db.toggleCustomerActive(ali.id, true), /Ali Raza.*0300-1111111/);
    assert.equal(t.db.getCustomerById(ali.id).is_active, 0, 'stays inactive');

    const noPhone = t.db.addCustomer({ name: 'Walk-in Regular' });
    t.db.toggleCustomerActive(noPhone.id, false);
    t.db.toggleCustomerActive(noPhone.id, true); // no phone -> nothing to clash with
    assert.equal(t.db.getCustomerById(noPhone.id).is_active, 1);

    const nestle = t.db.addSupplier({ name: 'Nestle' });
    t.db.toggleSupplierActive(nestle.id, false);
    t.db.addSupplier({ name: 'nestle ' });
    assert.throws(() => t.db.toggleSupplierActive(nestle.id, true), /already exists/);
  } finally {
    t.close();
  }
});

test('purchase quantities must be whole numbers', () => withShop(({ db, milk, supplier, stock, count }) => {
  assert.throws(
    () => db.addPurchase({ supplier_id: supplier.id, items: [{ product_id: milk, quantity: 2.5, unit_cost: 60 }] }),
    /Quantity for "Milk" must be a whole number/
  );
  assert.throws(
    () => db.addPurchase({ supplier_id: supplier.id, items: [{ product_id: 99999, quantity: 1, unit_cost: 60 }] }),
    /no longer exists/
  );
  assert.equal(stock(milk), 10, 'stock unchanged');
  assert.equal(count('purchases'), 0);

  const result = db.addPurchase({ supplier_id: supplier.id, items: [{ product_id: milk, quantity: 3, unit_cost: 60.1 }] });
  assert.equal(result.total_amount, 180.3);
  assert.equal(stock(milk), 13);
}));

test('adding a product returns its new id even when the screen sends id: undefined', () => {
  const t = openTestDb();
  try {
    const created = t.db.addProduct({ id: undefined, name: 'Sugar 1kg', price: 160, stock_qty: 0 });
    assert.equal(typeof created.id, 'number');
    assert.equal(t.db.getProducts().find(p => p.id === created.id).name, 'Sugar 1kg');
  } finally {
    t.close();
  }
});

test('dashboard details: daily totals, top products, recent bills and low stock', () => withShop(({ db, milk, bread }) => {
  db.addSale({ date: '2026-03-01T10:00:00.000Z', items: [{ product_id: milk, quantity: 3, unit_price: 100 }] });
  db.addSale({ date: '2026-03-02T10:00:00.000Z', items: [{ product_id: bread, quantity: 1, unit_price: 50 }, { product_id: milk, quantity: 1, unit_price: 100 }] });

  const days = [
    { label: 'Sun', start: '2026-03-01T00:00:00.000Z', end: '2026-03-01T23:59:59.999Z' },
    { label: 'Mon', start: '2026-03-02T00:00:00.000Z', end: '2026-03-02T23:59:59.999Z' },
  ];
  const d = db.getDashboardDetails({ days, startDate: '2026-03-01T00:00:00.000Z', endDate: '2026-03-02T23:59:59.999Z' });
  assert.deepEqual(d.daily, [{ label: 'Sun', total: 300 }, { label: 'Mon', total: 150 }]);
  assert.deepEqual(d.topProducts.map(p => [p.name, p.quantity]), [['Milk', 4], ['Bread', 1]]);
  assert.deepEqual(d.recentSales.map(s => s.total_amount), [150, 300], 'newest first');
  assert.equal(d.recentSales[0].total_quantity, 2);
  assert.deepEqual(d.lowStockItems.map(p => p.name), [], 'nothing at or below its reorder level yet');

  db.updateProduct({ ...db.getProducts().find(p => p.id === milk), stock_qty: 2, reorder_level: 5 });
  assert.deepEqual(db.getDashboardDetails({}).lowStockItems.map(p => [p.name, p.stock_qty]), [['Milk', 2]]);

  db.resetDashboard();
  const cleared = db.getDashboardDetails({ days, startDate: '2026-03-01T00:00:00.000Z', endDate: '2026-03-02T23:59:59.999Z' });
  assert.deepEqual(cleared.daily.map(x => x.total), [0, 0]);
  assert.equal(cleared.topProducts.length, 0);
  assert.equal(cleared.recentSales.length, 0);
  assert.equal(cleared.lowStockItems.length, 1, 'low stock is current inventory, not reset');
}));

// ---------- Backup & restore ----------
const backup = require(path.join(__dirname, '..', 'public', 'backup.js'));

test('a backup is a complete copy that inspectBackup can read and summarise', async () => {
  const t = openTestDb();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'cartly-backups-'));
  try {
    t.db.updateStoreProfile({ name: 'Madina Mart' });
    const milk = t.db.addProduct({ name: 'Milk', price: 100, stock_qty: 10 });
    t.db.addCustomer({ name: 'Ali' });
    t.db.addSale({ date: '2026-11-30T10:00:00.000Z', items: [{ product_id: milk.id, quantity: 2, unit_price: 100 }] });

    const file = await t.db.backupTo(path.join(out, 'Cartly-backup.db'));
    const s = backup.inspectBackup(file);
    assert.equal(s.shopName, 'Madina Mart');
    assert.equal(s.products, 1);
    assert.equal(s.customers, 1);
    assert.equal(s.sales, 1);
    assert.equal(s.lastSaleDate, '2026-11-30T10:00:00.000Z');
  } finally {
    t.close();
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('inspectBackup refuses files that are missing, not databases, or not Cartly data', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cartly-bad-'));
  try {
    assert.throws(() => backup.inspectBackup(path.join(dir, 'nope.db')), /could not be found/);
    fs.writeFileSync(path.join(dir, 'notes.db'), 'just some text, not a database');
    assert.throws(() => backup.inspectBackup(path.join(dir, 'notes.db')), /not a Cartly backup/);
    const Database = require('better-sqlite3');
    const other = new Database(path.join(dir, 'other.db'));
    other.exec('CREATE TABLE recipes (id INTEGER PRIMARY KEY, name TEXT)');
    other.close();
    assert.throws(() => backup.inspectBackup(path.join(dir, 'other.db')), /not a Cartly backup/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('restoring brings back the backup exactly, and keeps a safety copy of what was replaced', async () => {
  const t = openTestDb();
  const dbMainPath = require.resolve(DB_MAIN);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'cartly-restore-'));
  let live = t.db;
  try {
    live.addProduct({ name: 'Milk', price: 100, stock_qty: 10 });
    const file = await live.backupTo(path.join(out, 'backup.db'));

    // Work continues after the backup...
    live.addProduct({ name: 'Bread', price: 50, stock_qty: 5 });
    assert.equal(live.getProducts().length, 2);

    const { safetyCopy } = await backup.restoreDatabase({
      backupFile: file,
      dbPath: live.getDbPath(),
      safetyDir: path.join(out, 'safety'),
      backupCurrent: f => live.backupTo(f),
      closeDb: () => live.close(),
      reopenDb: () => { delete require.cache[dbMainPath]; live = require(DB_MAIN); },
    });

    assert.deepEqual(live.getProducts().map(p => p.name), ['Milk'], 'back to the state at backup time');
    assert.equal(backup.inspectBackup(safetyCopy).products, 2, 'the replaced data is kept as a safety copy');
    const milk = live.getProducts()[0];
    live.addSale({ items: [{ product_id: milk.id, quantity: 1, unit_price: 100 }] });
    assert.equal(live.getSales({}).length, 1, 'Cartly carries on normally after a restore');
  } finally {
    live.close();
    fs.rmSync(out, { recursive: true, force: true });
    fs.rmSync(process.env.GROCERY_DB_DIR, { recursive: true, force: true });
  }
});

test('restore refuses a bad file and leaves the current data untouched', async () => {
  const t = openTestDb();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'cartly-restore-bad-'));
  try {
    t.db.addProduct({ name: 'Milk', price: 100 });
    fs.writeFileSync(path.join(out, 'fake.db'), 'not a database');
    let closed = false;
    await assert.rejects(
      backup.restoreDatabase({
        backupFile: path.join(out, 'fake.db'), dbPath: t.db.getDbPath(), safetyDir: path.join(out, 'safety'),
        backupCurrent: f => t.db.backupTo(f), closeDb: () => { closed = true; }, reopenDb: () => {},
      }),
      /not a Cartly backup/
    );
    assert.equal(closed, false, 'the live data file was never closed or replaced');
    assert.equal(t.db.getProducts().length, 1);
  } finally {
    t.close();
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('automatic backup runs once a day and keeps only the newest 7', async () => {
  const t = openTestDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cartly-auto-'));
  try {
    fs.writeFileSync(path.join(folder, 'my-own-file.db'), 'keep me');
    const day = n => new Date(2026, 10, n, 9, 0);
    for (let n = 1; n <= 9; n++) {
      const made = await backup.autoBackupIfDue({ folder, lastAt: null, backupTo: f => t.db.backupTo(f), now: day(n) });
      assert.ok(made);
    }
    const autos = fs.readdirSync(folder).filter(f => f.startsWith('Cartly-auto-'));
    assert.equal(autos.length, 7);
    assert.ok(autos.includes('Cartly-auto-2026-11-09_09-00.db') && !autos.includes('Cartly-auto-2026-11-02_09-00.db'), 'oldest removed first');
    assert.ok(fs.existsSync(path.join(folder, 'my-own-file.db')), 'other files in the folder are never touched');

    const notDue = await backup.autoBackupIfDue({ folder, lastAt: day(9).toISOString(), backupTo: f => t.db.backupTo(f), now: new Date(2026, 10, 9, 20, 0) });
    assert.equal(notDue, null, 'not again within 24 hours');
  } finally {
    t.close();
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
