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
