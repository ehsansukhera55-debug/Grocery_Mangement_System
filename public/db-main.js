// public/db-main.js
console.log("✅ db-main.js loaded successfully");

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const { app } = require('electron');

// GROCERY_DB_DIR lets tests point at a throwaway folder instead of the real database.
const dbDir = process.env.GROCERY_DB_DIR
  || (app ? app.getPath('userData') : path.join(__dirname, '..', 'database'));
const dbPath = path.join(dbDir, 'cartly.db');

if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(dbPath);

function init() {
  // Table: suppliers
  db.prepare(`CREATE TABLE IF NOT EXISTS suppliers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    contact TEXT,
    phone TEXT,
    email TEXT,
    address TEXT,
    notes TEXT,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );`).run();

  // Table: products
  db.prepare(`CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sku TEXT UNIQUE,
    category TEXT,
    price REAL NOT NULL DEFAULT 0,            -- selling price
    purchase_price REAL NOT NULL DEFAULT 0,   -- purchase/cost price
    stock_qty INTEGER DEFAULT 0,
    reorder_level INTEGER DEFAULT 0,
    supplier_id INTEGER,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(supplier_id) REFERENCES suppliers(id)
  );`).run();

  // Table: customers
  db.prepare(`CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    address TEXT,
    notes TEXT,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );`).run();

  // Table: sales
  db.prepare(`CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER,
    customer_name TEXT,
    date DATETIME DEFAULT CURRENT_TIMESTAMP,
    total_amount REAL,
    FOREIGN KEY(customer_id) REFERENCES customers(id)
  );`).run();

  // Table: sales_items
  db.prepare(`CREATE TABLE IF NOT EXISTS sales_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER,
    product_id INTEGER,
    quantity INTEGER,
    unit_price REAL,
    FOREIGN KEY(sale_id) REFERENCES sales(id),
    FOREIGN KEY(product_id) REFERENCES products(id)
  );`).run();

  // Table: stock_history
  db.prepare(`CREATE TABLE IF NOT EXISTS stock_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER,
    change_qty INTEGER,
    note TEXT,
    date DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(product_id) REFERENCES products(id)
  );`).run();

  // Table: purchases
  db.prepare(`CREATE TABLE IF NOT EXISTS purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_number TEXT UNIQUE,
    supplier_id INTEGER NOT NULL,
    supplier_name TEXT,
    purchase_date DATETIME DEFAULT CURRENT_TIMESTAMP,
    total_amount REAL NOT NULL DEFAULT 0,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(supplier_id) REFERENCES suppliers(id)
  );`).run();

  // Table: purchase_items
  db.prepare(`CREATE TABLE IF NOT EXISTS purchase_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT,
    product_sku TEXT,
    quantity INTEGER NOT NULL,
    unit_cost REAL NOT NULL,
    line_total REAL NOT NULL,
    FOREIGN KEY(purchase_id) REFERENCES purchases(id),
    FOREIGN KEY(product_id) REFERENCES products(id)
  );`).run();

  // Table: settings (simple key/value store, e.g. when the Dashboard was last reset)
  db.prepare(`CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );`).run();

  // Backwards compatibility: ensure columns exist on products
  const prodCols = db.prepare(`PRAGMA table_info(products);`).all().map(c => c.name);
  if (!prodCols.includes('purchase_price')) {
    db.prepare(`ALTER TABLE products ADD COLUMN purchase_price REAL DEFAULT 0;`).run();
  }
  if (!prodCols.includes('wholesale_price')) {
    db.prepare(`ALTER TABLE products ADD COLUMN wholesale_price REAL DEFAULT 0;`).run();
  }
  if (!prodCols.includes('is_active')) {
    db.prepare(`ALTER TABLE products ADD COLUMN is_active INTEGER DEFAULT 1;`).run();
  }
  if (!prodCols.includes('supplier_id')) {
    db.prepare(`ALTER TABLE products ADD COLUMN supplier_id INTEGER REFERENCES suppliers(id);`).run();
  }

  // Backwards compatibility: ensure columns exist on customers
  const custCols = db.prepare(`PRAGMA table_info(customers);`).all().map(c => c.name);
  if (!custCols.includes('notes')) {
    db.prepare(`ALTER TABLE customers ADD COLUMN notes TEXT;`).run();
  }
  if (!custCols.includes('is_active')) {
    db.prepare(`ALTER TABLE customers ADD COLUMN is_active INTEGER DEFAULT 1;`).run();
  }
  if (!custCols.includes('customer_type')) {
    db.prepare(`ALTER TABLE customers ADD COLUMN customer_type TEXT DEFAULT 'retail';`).run();
  }

  // Backwards compatibility: ensure columns exist on suppliers
  const supCols = db.prepare(`PRAGMA table_info(suppliers);`).all().map(c => c.name);
  if (!supCols.includes('contact')) {
    db.prepare(`ALTER TABLE suppliers ADD COLUMN contact TEXT;`).run();
  }
  if (!supCols.includes('email')) {
    db.prepare(`ALTER TABLE suppliers ADD COLUMN email TEXT;`).run();
  }
  if (!supCols.includes('address')) {
    db.prepare(`ALTER TABLE suppliers ADD COLUMN address TEXT;`).run();
  }
  if (!supCols.includes('notes')) {
    db.prepare(`ALTER TABLE suppliers ADD COLUMN notes TEXT;`).run();
  }
  if (!supCols.includes('is_active')) {
    db.prepare(`ALTER TABLE suppliers ADD COLUMN is_active INTEGER DEFAULT 1;`).run();
  }

  // Backwards compatibility: ensure columns exist on sales
  const salesCols = db.prepare(`PRAGMA table_info(sales);`).all().map(c => c.name);
  if (!salesCols.includes('customer_name')) {
    db.prepare(`ALTER TABLE sales ADD COLUMN customer_name TEXT;`).run();
  }
  if (!salesCols.includes('pricing_tier')) {
    db.prepare(`ALTER TABLE sales ADD COLUMN pricing_tier TEXT DEFAULT 'retail';`).run();
  }

  // Each sale line remembers the product's cost at the moment of sale, so later purchases
  // (which update products.purchase_price) no longer rewrite the profit of past sales.
  // Sales made before this column existed can only be filled with today's cost.
  const saleItemCols = db.prepare(`PRAGMA table_info(sales_items);`).all().map(c => c.name);
  if (!saleItemCols.includes('unit_cost')) {
    db.transaction(() => {
      db.prepare(`ALTER TABLE sales_items ADD COLUMN unit_cost REAL;`).run();
      db.prepare(`
        UPDATE sales_items
        SET unit_cost = (SELECT purchase_price FROM products WHERE products.id = sales_items.product_id)
        WHERE unit_cost IS NULL
      `).run();
    })();
  }
}
init();

// Profit per sale line: uses the cost saved with the sale, falling back to the product's
// current cost only for a line whose cost was never recorded.
const LINE_PROFIT_SQL = `(si.unit_price - COALESCE(si.unit_cost, p.purchase_price, 0)) * si.quantity`;

/* --------------------------- Product functions --------------------------- */
function getProducts() {
  return db.prepare(`
    SELECT p.*, s.name AS supplier_name
    FROM products p
    LEFT JOIN suppliers s ON s.id = p.supplier_id
    WHERE p.is_active = 1
    ORDER BY p.name
  `).all();
}

const insertStockHistoryStmt = db.prepare('INSERT INTO stock_history (product_id, change_qty, note) VALUES (?,?,?)');

function addProduct(p) {
  return db.transaction(() => addProductTx(p))();
}

function addProductTx(p) {
  const cleanSku = p.sku ? String(p.sku).trim() : null;
  const stockQty = Number(p.stock_qty) || 0;

  if (cleanSku) {
    // 1. Check if another ACTIVE product already uses this barcode/SKU
    const activeProd = db.prepare('SELECT id, name FROM products WHERE sku = ? AND is_active = 1').get(cleanSku);
    if (activeProd) {
      throw new Error(`A product with Barcode / SKU "${cleanSku}" already exists (${activeProd.name}).`);
    }

    // 2. If a soft-deleted / inactive product has this SKU, free it up so barcode can be reused
    db.prepare('UPDATE products SET sku = NULL WHERE sku = ? AND is_active = 0').run(cleanSku);
  }

  const stmt = db.prepare(`
    INSERT INTO products (name, sku, category, price, purchase_price, wholesale_price, stock_qty, reorder_level, supplier_id, is_active)
    VALUES (@name, @sku, @category, @price, @purchase_price, @wholesale_price, @stock_qty, @reorder_level, @supplier_id, 1)
  `);
  const info = stmt.run({
    name: p.name,
    sku: cleanSku || null,
    category: p.category || null,
    price: Number(p.price) || 0,
    purchase_price: Number(p.purchase_price) || 0,
    wholesale_price: Number(p.wholesale_price) || 0,
    stock_qty: stockQty,
    reorder_level: p.reorder_level || 0,
    supplier_id: p.supplier_id ? Number(p.supplier_id) : null
  });
  if (stockQty !== 0) {
    insertStockHistoryStmt.run(info.lastInsertRowid, stockQty, 'Opening stock');
  }
  // id last: the screen sends `id: undefined` for a new product, which must not overwrite the real one
  return { ...p, id: Number(info.lastInsertRowid) };
}

function updateProduct(p) {
  return db.transaction(() => updateProductTx(p))();
}

function updateProductTx(p) {
  const cleanSku = p.sku ? String(p.sku).trim() : null;
  const newStockQty = Number(p.stock_qty) || 0;
  const current = db.prepare('SELECT stock_qty FROM products WHERE id = ? AND is_active = 1').get(p.id);

  if (cleanSku) {
    // 1. Check if another ACTIVE product already uses this barcode/SKU
    const activeProd = db.prepare('SELECT id, name FROM products WHERE sku = ? AND id != ? AND is_active = 1').get(cleanSku, p.id);
    if (activeProd) {
      throw new Error(`A product with Barcode / SKU "${cleanSku}" already exists (${activeProd.name}).`);
    }

    // 2. If a soft-deleted / inactive product has this SKU, free it up
    db.prepare('UPDATE products SET sku = NULL WHERE sku = ? AND id != ? AND is_active = 0').run(cleanSku, p.id);
  }

  const stmt = db.prepare(`
    UPDATE products 
    SET name=@name, sku=@sku, category=@category, price=@price, purchase_price=@purchase_price, wholesale_price=@wholesale_price, stock_qty=@stock_qty, reorder_level=@reorder_level, supplier_id=@supplier_id 
    WHERE id=@id AND is_active = 1
  `);
  stmt.run({
    id: p.id,
    name: p.name,
    sku: cleanSku || null,
    category: p.category || null,
    price: Number(p.price) || 0,
    purchase_price: Number(p.purchase_price) || 0,
    wholesale_price: Number(p.wholesale_price) || 0,
    stock_qty: newStockQty,
    reorder_level: p.reorder_level || 0,
    supplier_id: p.supplier_id ? Number(p.supplier_id) : null
  });
  if (current && newStockQty !== current.stock_qty) {
    insertStockHistoryStmt.run(p.id, newStockQty - current.stock_qty, 'Manual stock adjustment (product edit)');
  }
  return p;
}

// Soft delete (mark as inactive and release SKU so barcode can be reused)
function deleteProduct(id) {
  const stmt = db.prepare('UPDATE products SET is_active = 0, sku = NULL WHERE id = ?');
  stmt.run(id);
  return { deleted: true };
}

/* --------------------------- Customer functions --------------------------- */
function getCustomers(options = {}) {
  const query = options?.query || '';
  const includeInactive = options?.includeInactive || false;

  let sql = `
    SELECT c.*,
           COUNT(s.id) AS orders_count,
           IFNULL(SUM(s.total_amount), 0) AS total_spent,
           MAX(s.date) AS last_purchase_date
    FROM customers c
    LEFT JOIN sales s ON s.customer_id = c.id
  `;
  const conditions = [];
  const params = [];

  if (!includeInactive) {
    conditions.push(`c.is_active = 1`);
  }

  if (query && query.trim()) {
    conditions.push(`(c.name LIKE ? OR c.phone LIKE ? OR c.email LIKE ?)`);
    const q = `%${query.trim()}%`;
    params.push(q, q, q);
  }

  if (conditions.length > 0) {
    sql += ` WHERE ` + conditions.join(' AND ');
  }

  sql += ` GROUP BY c.id ORDER BY c.name COLLATE NOCASE ASC`;
  return db.prepare(sql).all(...params);
}

function getCustomerById(id) {
  const sql = `
    SELECT c.*,
           COUNT(s.id) AS orders_count,
           IFNULL(SUM(s.total_amount), 0) AS total_spent,
           MAX(s.date) AS last_purchase_date
    FROM customers c
    LEFT JOIN sales s ON s.customer_id = c.id
    WHERE c.id = ?
    GROUP BY c.id
  `;
  return db.prepare(sql).get(id) || null;
}

function getCustomerPurchases(customerId) {
  const sql = `
    SELECT s.id, s.date, s.total_amount,
           COUNT(si.id) AS total_items
    FROM sales s
    LEFT JOIN sales_items si ON si.sale_id = s.id
    WHERE s.customer_id = ?
    GROUP BY s.id
    ORDER BY s.date DESC
  `;
  return db.prepare(sql).all(customerId);
}

function addCustomer(c) {
  if (!c || !c.name || !c.name.trim()) {
    throw new Error('Customer name is required');
  }

  const cleanPhone = (c.phone || '').trim();
  if (cleanPhone) {
    const existing = db.prepare(`SELECT id, name FROM customers WHERE phone = ? AND is_active = 1`).get(cleanPhone);
    if (existing) {
      throw new Error(`Customer "${existing.name}" already exists with phone "${cleanPhone}".`);
    }
  }

  const custType = c.customer_type === 'wholesale' ? 'wholesale' : 'retail';

  const insertStmt = db.prepare(`
    INSERT INTO customers (name, phone, email, address, notes, customer_type, is_active) 
    VALUES (@name, @phone, @email, @address, @notes, @customer_type, 1)
  `);
  const info = insertStmt.run({
    name: c.name.trim(),
    phone: cleanPhone || null,
    email: (c.email || '').trim() || null,
    address: (c.address || '').trim() || null,
    notes: (c.notes || '').trim() || null,
    customer_type: custType
  });
  return getCustomerById(info.lastInsertRowid);
}

function updateCustomer(c) {
  if (!c || !c.id) throw new Error('Customer ID is required');
  if (!c.name || !c.name.trim()) throw new Error('Customer name is required');

  const cleanPhone = (c.phone || '').trim();
  if (cleanPhone) {
    const existing = db.prepare(`SELECT id, name FROM customers WHERE phone = ? AND id != ? AND is_active = 1`).get(cleanPhone, c.id);
    if (existing) {
      throw new Error(`Another customer "${existing.name}" is already registered with phone "${cleanPhone}".`);
    }
  }

  const custType = c.customer_type === 'wholesale' ? 'wholesale' : 'retail';

  const updateStmt = db.prepare(`
    UPDATE customers 
    SET name = @name, phone = @phone, email = @email, address = @address, notes = @notes, customer_type = @customer_type
    WHERE id = @id
  `);
  updateStmt.run({
    id: c.id,
    name: c.name.trim(),
    phone: cleanPhone || null,
    email: (c.email || '').trim() || null,
    address: (c.address || '').trim() || null,
    notes: (c.notes || '').trim() || null,
    customer_type: custType
  });
  return getCustomerById(c.id);
}

function deleteCustomer(id) {
  // Soft delete — deactivate customer so previous sales remain intact
  db.prepare(`UPDATE customers SET is_active = 0 WHERE id = ?`).run(id);
  return { id, is_active: 0 };
}

function toggleCustomerActive(id, isActive) {
  if (isActive) {
    // Same rule as add/edit: no two active customers may share a phone number
    const c = db.prepare(`SELECT phone FROM customers WHERE id = ?`).get(id);
    const phone = (c?.phone || '').trim();
    if (phone) {
      const other = db.prepare(`SELECT name FROM customers WHERE phone = ? AND id != ? AND is_active = 1`).get(phone, id);
      if (other) {
        throw new Error(`Can't activate: active customer "${other.name}" already uses phone "${phone}". Change one of the phone numbers first.`);
      }
    }
  }
  db.prepare(`UPDATE customers SET is_active = ? WHERE id = ?`).run(isActive ? 1 : 0, id);
  return { id, is_active: isActive ? 1 : 0 };
}

/* --------------------------- Supplier functions --------------------------- */
function getSuppliers(options = {}) {
  const query = options?.query || '';
  const includeInactive = options?.includeInactive || false;

  let sql = `
    SELECT s.*,
           COUNT(p.id) AS products_count
    FROM suppliers s
    LEFT JOIN products p ON p.supplier_id = s.id AND p.is_active = 1
  `;
  const conditions = [];
  const params = [];

  if (!includeInactive) {
    conditions.push(`s.is_active = 1`);
  }

  if (query && query.trim()) {
    conditions.push(`(s.name LIKE ? OR s.contact LIKE ? OR s.phone LIKE ? OR s.email LIKE ?)`);
    const q = `%${query.trim()}%`;
    params.push(q, q, q, q);
  }

  if (conditions.length > 0) {
    sql += ` WHERE ` + conditions.join(' AND ');
  }

  sql += ` GROUP BY s.id ORDER BY s.name COLLATE NOCASE ASC`;
  return db.prepare(sql).all(...params);
}

function getSupplierById(id) {
  const sql = `
    SELECT s.*,
           COUNT(p.id) AS products_count
    FROM suppliers s
    LEFT JOIN products p ON p.supplier_id = s.id AND p.is_active = 1
    WHERE s.id = ?
    GROUP BY s.id
  `;
  return db.prepare(sql).get(id) || null;
}

function getSupplierProducts(supplierId) {
  return db.prepare(`
    SELECT id, name, sku, category, price, purchase_price, stock_qty, reorder_level
    FROM products
    WHERE supplier_id = ? AND is_active = 1
    ORDER BY name
  `).all(supplierId);
}

function addSupplier(s) {
  if (!s || !s.name || !s.name.trim()) {
    throw new Error('Supplier company name is required');
  }

  const cleanName = s.name.trim();
  const existing = db.prepare(`SELECT id, name FROM suppliers WHERE LOWER(TRIM(name)) = LOWER(?) AND is_active = 1`).get(cleanName);
  if (existing) {
    throw new Error(`Supplier company "${existing.name}" is already registered.`);
  }

  const insertStmt = db.prepare(`
    INSERT INTO suppliers (name, contact, phone, email, address, notes, is_active)
    VALUES (@name, @contact, @phone, @email, @address, @notes, 1)
  `);
  const info = insertStmt.run({
    name: cleanName,
    contact: (s.contact || s.contact_person || '').trim() || null,
    phone: (s.phone || '').trim() || null,
    email: (s.email || '').trim() || null,
    address: (s.address || '').trim() || null,
    notes: (s.notes || '').trim() || null
  });
  return getSupplierById(info.lastInsertRowid);
}

function updateSupplier(s) {
  if (!s || !s.id) throw new Error('Supplier ID is required');
  if (!s.name || !s.name.trim()) throw new Error('Supplier company name is required');

  const cleanName = s.name.trim();
  const existing = db.prepare(`SELECT id, name FROM suppliers WHERE LOWER(TRIM(name)) = LOWER(?) AND id != ? AND is_active = 1`).get(cleanName, s.id);
  if (existing) {
    throw new Error(`Another supplier company "${existing.name}" already uses this name.`);
  }

  const updateStmt = db.prepare(`
    UPDATE suppliers
    SET name = @name, contact = @contact, phone = @phone, email = @email, address = @address, notes = @notes
    WHERE id = @id
  `);
  updateStmt.run({
    id: s.id,
    name: cleanName,
    contact: (s.contact || s.contact_person || '').trim() || null,
    phone: (s.phone || '').trim() || null,
    email: (s.email || '').trim() || null,
    address: (s.address || '').trim() || null,
    notes: (s.notes || '').trim() || null
  });
  return getSupplierById(s.id);
}

function toggleSupplierActive(id, isActive) {
  if (isActive) {
    // Same rule as add/edit: no two active suppliers may share a company name
    const s = db.prepare(`SELECT name FROM suppliers WHERE id = ?`).get(id);
    const name = (s?.name || '').trim();
    const other = name && db.prepare(`SELECT name FROM suppliers WHERE LOWER(TRIM(name)) = LOWER(?) AND id != ? AND is_active = 1`).get(name, id);
    if (other) {
      throw new Error(`Can't activate: an active supplier named "${other.name}" already exists. Rename one of them first.`);
    }
  }
  db.prepare(`UPDATE suppliers SET is_active = ? WHERE id = ?`).run(isActive ? 1 : 0, id);
  return { id, is_active: isActive ? 1 : 0 };
}

function deleteSupplier(id) {
  // 1. Check if any ACTIVE products are associated with this supplier
  const activeProductsCount = db.prepare(`SELECT COUNT(*) AS cnt FROM products WHERE supplier_id = ? AND is_active = 1`).get(id);
  if (activeProductsCount && activeProductsCount.cnt > 0) {
    const err = new Error('This supplier is attached to active products and cannot be deleted. Please remove or reassign those products first.');
    err.hasProducts = true;
    throw err;
  }

  // 2. Check if any purchases reference this supplier
  const purchasesCount = db.prepare(`SELECT COUNT(*) AS cnt FROM purchases WHERE supplier_id = ?`).get(id);
  if (purchasesCount && purchasesCount.cnt > 0) {
    const err = new Error('This supplier has historical purchase records and cannot be permanently deleted. You can deactivate the supplier instead.');
    err.hasPurchases = true;
    throw err;
  }

  // 3. If only inactive/soft-deleted products reference this supplier,
  // safely set their supplier_id to NULL to preserve SQLite foreign key integrity,
  // then permanently delete the supplier.
  const updateInactive = db.prepare(`UPDATE products SET supplier_id = NULL WHERE supplier_id = ? AND is_active = 0`);
  const deleteSupplierStmt = db.prepare(`DELETE FROM suppliers WHERE id = ?`);

  const trx = db.transaction(() => {
    updateInactive.run(id);
    deleteSupplierStmt.run(id);
  });
  trx();

  return { id, deleted: true };
}

/* --------------------------- Sales functions --------------------------- */
function addSale(sale) {
  if (!sale || !sale.items || !Array.isArray(sale.items) || sale.items.length === 0) {
    throw new Error('Sale must contain at least one product item');
  }

  let custId = sale.customer_id ? Number(sale.customer_id) : null;
  if (custId) {
    const c = db.prepare('SELECT id, name FROM customers WHERE id = ?').get(custId);
    if (!c) {
      custId = null; // Prevent foreign key constraint failure if customer was permanently deleted
    }
  }

  const custName = (sale.customer_name || 'Walk-in Customer').trim();
  const saleDate = sale.date || new Date().toISOString();
  const pricingTier = sale.pricing_tier === 'wholesale' ? 'wholesale' : 'retail';

  const getProduct = db.prepare('SELECT id, name, stock_qty, purchase_price FROM products WHERE id = ? AND is_active = 1');
  const insertSale = db.prepare('INSERT INTO sales (customer_id, customer_name, date, total_amount, pricing_tier) VALUES (?,?,?,?,?)');
  const insertItem = db.prepare('INSERT INTO sales_items (sale_id, product_id, quantity, unit_price, unit_cost) VALUES (?,?,?,?,?)');
  const updateStock = db.prepare('UPDATE products SET stock_qty = stock_qty - ? WHERE id = ?');

  const trx = db.transaction((data) => {
    // 1. Validate every line before writing anything
    const lines = data.items.map(item => {
      const product = getProduct.get(Number(item.product_id));
      if (!product) {
        throw new Error(`A product in this cart (ID ${item.product_id}) no longer exists. Remove it and try again.`);
      }
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty <= 0) {
        throw new Error(`Quantity for "${product.name}" must be a whole number greater than 0.`);
      }
      const unitPrice = Number(item.unit_price);
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new Error(`Price for "${product.name}" is not valid.`);
      }
      return { product, qty, unitPrice };
    });

    // 2. Stock check (the cashier can override after confirming, via allow_oversell)
    if (!data.allow_oversell) {
      const wanted = new Map();
      for (const l of lines) {
        const prev = wanted.get(l.product.id) || { product: l.product, qty: 0 };
        wanted.set(l.product.id, { product: l.product, qty: prev.qty + l.qty });
      }
      const short = [...wanted.values()].filter(w => w.qty > w.product.stock_qty);
      if (short.length > 0) {
        const list = short.map(w => `${w.product.name} (in stock: ${w.product.stock_qty}, in cart: ${w.qty})`).join(', ');
        throw new Error(`Not enough stock for: ${list}`);
      }
    }

    // 3. The total is calculated here from the validated lines, never taken from the screen
    const totalAmount = Math.round(lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0) * 100) / 100;

    const info = insertSale.run(custId, custName, saleDate, totalAmount, pricingTier);
    const saleId = info.lastInsertRowid;
    for (const l of lines) {
      insertItem.run(saleId, l.product.id, l.qty, l.unitPrice, Number(l.product.purchase_price) || 0);
      updateStock.run(l.qty, l.product.id);
      insertStockHistoryStmt.run(l.product.id, -l.qty, `Sale #${saleId}`);
    }
    return saleId;
  });

  return trx(sale);
}

function getSales(startOrFilter, end) {
  let start = null;
  let endDate = null;
  let search = '';

  if (startOrFilter && typeof startOrFilter === 'object') {
    start = startOrFilter.start || startOrFilter.startDate || null;
    endDate = startOrFilter.end || startOrFilter.endDate || null;
    search = (startOrFilter.search || startOrFilter.customerName || startOrFilter.query || '').trim();
  } else {
    start = startOrFilter || null;
    endDate = end || null;
  }

  let sql = `
    SELECT s.*,
           COUNT(si.id) AS items_count,
           IFNULL(SUM(si.quantity), 0) AS total_quantity
    FROM sales s
    LEFT JOIN sales_items si ON si.sale_id = s.id
  `;

  const conditions = [];
  const params = [];

  if (start && endDate) {
    conditions.push(`s.date >= ? AND s.date <= ?`);
    params.push(start, endDate);
  } else if (start) {
    conditions.push(`s.date >= ?`);
    params.push(start);
  } else if (endDate) {
    conditions.push(`s.date <= ?`);
    params.push(endDate);
  }

  if (search) {
    conditions.push(`(s.customer_name LIKE ? OR CAST(s.id AS TEXT) LIKE ? OR s.date LIKE ?)`);
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  if (conditions.length > 0) {
    sql += ` WHERE ` + conditions.join(' AND ');
  }

  sql += ` GROUP BY s.id ORDER BY s.id DESC`;

  return db.prepare(sql).all(...params);
}

function getSaleDetails(saleId) {
  const sale = db.prepare(`
    SELECT s.*, c.phone AS customer_phone, c.email AS customer_email, c.address AS customer_address
    FROM sales s
    LEFT JOIN customers c ON c.id = s.customer_id
    WHERE s.id = ?
  `).get(saleId);
  if (!sale) return null;

  const items = db.prepare(`
    SELECT si.*, 
           IFNULL(p.name, 'Item #' || si.product_id) AS product_name, 
           p.sku AS product_sku
    FROM sales_items si
    LEFT JOIN products p ON p.id = si.product_id
    WHERE si.sale_id = ?
  `).all(saleId);

  return { ...sale, items };
}

/* --------------------------- Settings --------------------------- */
function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : null;
}

function setSetting(key, value) {
  db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, value);
}

/* --------------------------- Shop profile (printed on receipts) --------------------------- */
// Each shop that buys Cartly enters its own details in Settings.
const STORE_PROFILE_FIELDS = {
  name: { key: 'store_name', label: 'Shop name', max: 80 },
  phone: { key: 'store_phone', label: 'Phone', max: 40 },
  address: { key: 'store_address', label: 'Address', max: 160 },
  receiptFooter: { key: 'receipt_footer', label: 'Receipt message', max: 120, defaultValue: 'Thank You For Shopping!' },
};

function getStoreProfile() {
  const profile = {};
  for (const [field, { key, defaultValue = '' }] of Object.entries(STORE_PROFILE_FIELDS)) {
    const value = getSetting(key);
    profile[field] = value === null ? defaultValue : value;
  }
  return profile;
}

function updateStoreProfile(input = {}) {
  if (!String(input.name ?? '').trim()) throw new Error('Shop name is required');

  db.transaction(() => {
    for (const [field, { key, label, max }] of Object.entries(STORE_PROFILE_FIELDS)) {
      const value = String(input[field] ?? '').trim();
      if (value.length > max) throw new Error(`${label} is too long (maximum ${max} characters)`);
      setSetting(key, value);
    }
  })();
  return getStoreProfile();
}

/* --------------------------- Stats --------------------------- */
// "Clear All Sales" on the Dashboard only sets a reset point. Dashboard sales figures count
// sales made after it; nothing is deleted, so bills stay in Sales History and customer
// history, and stock is not touched.
const DASHBOARD_RESET_KEY = 'dashboard_reset_at';

function resetDashboard() {
  const resetAt = new Date().toISOString();
  setSetting(DASHBOARD_RESET_KEY, resetAt);
  return { dashboardResetAt: resetAt };
}

// Sales, transactions, profit and units sold for sales dated from..to (either may be null).
function salesSummary(from, to) {
  const conditions = [];
  const params = [];
  if (from) { conditions.push('s.date >= ?'); params.push(from); }
  if (to) { conditions.push('s.date <= ?'); params.push(to); }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const totals = db.prepare(
    `SELECT IFNULL(SUM(s.total_amount), 0) AS sales, COUNT(*) AS transactions FROM sales s ${where}`
  ).get(...params);
  const lines = db.prepare(
    `SELECT IFNULL(SUM(${LINE_PROFIT_SQL}), 0) AS profit,
            IFNULL(SUM(si.quantity), 0) AS itemsSold
     FROM sales_items si
     JOIN sales s ON s.id = si.sale_id
     LEFT JOIN products p ON p.id = si.product_id
     ${where}`
  ).get(...params);

  return { sales: totals.sales, transactions: totals.transactions, profit: lines.profit, itemsSold: lines.itemsSold };
}

// ISO date strings compare correctly as text, so the later one is simply the larger string.
const laterOf = (a, b) => (!a ? b : !b ? a : (a > b ? a : b));

function getStats() {
  const totalProducts = db.prepare('SELECT COUNT(*) as cnt FROM products WHERE is_active = 1').get().cnt;
  const lowStock = db.prepare('SELECT COUNT(*) as cnt FROM products WHERE is_active = 1 AND stock_qty <= reorder_level').get().cnt;
  const sinceReset = salesSummary(getSetting(DASHBOARD_RESET_KEY), null);

  return { totalProducts, lowStock, totalSales: sinceReset.sales, totalProfit: sinceReset.profit };
}

function getDashboardStats(startDate, endDate) {
  const resetAt = getSetting(DASHBOARD_RESET_KEY);

  // 1. Overall sales figures (since the last reset, or since the beginning if never reset)
  const overall = salesSummary(resetAt, null);

  // 2. Period figures: the chosen range, but never before the last reset
  const period = (startDate && endDate) ? salesSummary(laterOf(startDate, resetAt), endDate) : overall;

  // 3. Store counts and current inventory status (not affected by dates or resets)
  const totalProducts = db.prepare('SELECT COUNT(*) as cnt FROM products WHERE is_active = 1').get().cnt;
  const totalCustomers = db.prepare('SELECT COUNT(*) as cnt FROM customers WHERE is_active = 1').get().cnt;
  const totalSuppliers = db.prepare('SELECT COUNT(*) as cnt FROM suppliers WHERE is_active = 1').get().cnt;
  const lowStock = db.prepare('SELECT COUNT(*) as cnt FROM products WHERE is_active = 1 AND stock_qty <= reorder_level').get().cnt;

  return {
    // Period Overview
    periodSales: period.sales,
    periodProfit: period.profit,
    periodProductsSold: period.itemsSold,
    periodTransactions: period.transactions,
    lowStock,

    // Overall Overview
    totalSales: overall.sales,
    totalProfit: overall.profit,
    totalTransactions: overall.transactions,
    totalProducts,
    totalCustomers,
    totalSuppliers,

    // When the Dashboard was last reset (null = never)
    dashboardResetAt: resetAt
  };
}

// Extra Dashboard panels (read-only). Sales-based panels respect the Dashboard reset point
// like the figures above; low stock is current inventory and is never reset.
//   days: [{ label, start, end }] — the screen sends its own local-day boundaries (ISO strings)
//   startDate / endDate: the selected period, for top products
function getDashboardDetails({ days = [], startDate = null, endDate = null } = {}) {
  const resetAt = getSetting(DASHBOARD_RESET_KEY);

  const daily = days.map(d => ({
    label: d.label,
    total: salesSummary(laterOf(d.start, resetAt), d.end).sales
  }));

  const periodConds = [];
  const periodParams = [];
  const from = laterOf(startDate, resetAt);
  if (from) { periodConds.push('s.date >= ?'); periodParams.push(from); }
  if (endDate) { periodConds.push('s.date <= ?'); periodParams.push(endDate); }
  const periodWhere = periodConds.length ? `WHERE ${periodConds.join(' AND ')}` : '';

  const topProducts = db.prepare(`
    SELECT IFNULL(p.name, 'Item #' || si.product_id) AS name,
           SUM(si.quantity) AS quantity,
           SUM(si.quantity * si.unit_price) AS revenue
    FROM sales_items si
    JOIN sales s ON s.id = si.sale_id
    LEFT JOIN products p ON p.id = si.product_id
    ${periodWhere}
    GROUP BY si.product_id
    ORDER BY quantity DESC, revenue DESC
    LIMIT 5
  `).all(...periodParams);

  const recentSales = db.prepare(`
    SELECT s.id, s.date, s.customer_name, s.pricing_tier, s.total_amount,
           IFNULL(SUM(si.quantity), 0) AS total_quantity
    FROM sales s
    LEFT JOIN sales_items si ON si.sale_id = s.id
    ${resetAt ? 'WHERE s.date >= ?' : ''}
    GROUP BY s.id
    ORDER BY s.id DESC
    LIMIT 5
  `).all(...(resetAt ? [resetAt] : []));

  const lowStockItems = db.prepare(`
    SELECT id, name, stock_qty, reorder_level
    FROM products
    WHERE is_active = 1 AND stock_qty <= reorder_level
    ORDER BY stock_qty ASC, name COLLATE NOCASE
    LIMIT 6
  `).all();

  return { daily, topProducts, recentSales, lowStockItems };
}

/* --------------------------- Backup support --------------------------- */
// Writes a complete, consistent copy of the database to filePath. SQLite's online backup
// makes this safe while Cartly is running and other screens are reading or writing.
async function backupTo(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  await db.backup(filePath);
  return filePath;
}

function getDbPath() {
  return dbPath;
}

// Used only by restore: the file is replaced while closed, then the module is loaded again
function close() {
  if (db.open) db.close();
}

/* --------------------------- Purchases functions --------------------------- */
function addPurchase(purchase) {
  // Validate basic payload
  if (!purchase.supplier_id) {
    throw new Error('Supplier is required for purchase');
  }
  if (!purchase.items || !Array.isArray(purchase.items) || purchase.items.length === 0) {
    throw new Error('At least one product item is required for purchase');
  }

  // Generate sequential purchase number (e.g. PUR-0001)
  const maxRow = db.prepare('SELECT MAX(id) as maxId FROM purchases').get();
  const nextId = (maxRow && maxRow.maxId ? maxRow.maxId : 0) + 1;
  const purchaseNumber = `PUR-${String(nextId).padStart(4, '0')}`;

  // Fetch supplier name for snapshot
  const supplierRow = db.prepare('SELECT name FROM suppliers WHERE id = ?').get(purchase.supplier_id);
  const supplierName = supplierRow ? supplierRow.name : 'Unknown Supplier';

  const insertPurchase = db.prepare(`
    INSERT INTO purchases (purchase_number, supplier_id, supplier_name, purchase_date, total_amount, notes)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertItem = db.prepare(`
    INSERT INTO purchase_items (purchase_id, product_id, product_name, product_sku, quantity, unit_cost, line_total)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const updateProductStock = db.prepare(`
    UPDATE products
    SET stock_qty = stock_qty + ?, purchase_price = ?
    WHERE id = ?
  `);

  const insertStockHistory = db.prepare(`
    INSERT INTO stock_history (product_id, change_qty, note)
    VALUES (?, ?, ?)
  `);

  const trx = db.transaction((data) => {
    // 1. Calculate total and validate items (quantities are whole units, like stock)
    let totalAmount = 0;
    for (const item of data.items) {
      const product = db.prepare('SELECT name FROM products WHERE id = ? AND is_active = 1').get(item.product_id);
      if (!product) {
        throw new Error(`A product in this purchase (ID ${item.product_id}) no longer exists. Remove it and try again.`);
      }
      const qty = Number(item.quantity);
      const cost = Number(item.unit_cost);
      if (!Number.isInteger(qty) || qty <= 0) {
        throw new Error(`Quantity for "${product.name}" must be a whole number greater than 0.`);
      }
      if (!Number.isFinite(cost) || cost < 0) {
        throw new Error(`Unit cost for "${product.name}" must be 0 or more.`);
      }
      totalAmount += qty * cost;
    }
    totalAmount = Math.round(totalAmount * 100) / 100;

    // 2. Insert main purchase header
    const pDate = data.purchase_date ? new Date(data.purchase_date).toISOString() : new Date().toISOString();
    const purchaseInfo = insertPurchase.run(
      purchaseNumber,
      data.supplier_id,
      supplierName,
      pDate,
      totalAmount,
      data.notes || null
    );
    const purchaseId = purchaseInfo.lastInsertRowid;

    // 3. Insert purchase items and update product inventory
    for (const item of data.items) {
      const qty = Number(item.quantity);
      const cost = Number(item.unit_cost);
      const lineTotal = qty * cost;

      // Fetch product name/sku snapshot if not passed
      let prodName = item.product_name;
      let prodSku = item.product_sku;
      if (!prodName) {
        const prod = db.prepare('SELECT name, sku FROM products WHERE id = ?').get(item.product_id);
        if (prod) {
          prodName = prod.name;
          prodSku = prod.sku;
        }
      }

      insertItem.run(
        purchaseId,
        item.product_id,
        prodName || null,
        prodSku || null,
        qty,
        cost,
        lineTotal
      );

      // Increase stock and update purchase price
      updateProductStock.run(qty, cost, item.product_id);

      // Log stock change history
      insertStockHistory.run(item.product_id, qty, `Purchase #${purchaseNumber}`);
    }

    return { id: purchaseId, purchase_number: purchaseNumber, total_amount: totalAmount };
  });

  return trx(purchase);
}

function getPurchases(query = '') {
  const q = `%${query.trim()}%`;
  return db.prepare(`
    SELECT p.*,
           COUNT(pi.id) as items_count,
           IFNULL(SUM(pi.quantity), 0) as total_quantity
    FROM purchases p
    LEFT JOIN purchase_items pi ON pi.purchase_id = p.id
    WHERE p.purchase_number LIKE ? OR p.supplier_name LIKE ?
    GROUP BY p.id
    ORDER BY p.id DESC
  `).all(q, q);
}

function getPurchaseDetails(purchaseId) {
  const purchase = db.prepare(`
    SELECT p.*, s.phone AS supplier_phone, s.contact AS supplier_contact
    FROM purchases p
    LEFT JOIN suppliers s ON s.id = p.supplier_id
    WHERE p.id = ?
  `).get(purchaseId);

  if (!purchase) return null;

  const items = db.prepare(`
    SELECT pi.*, p.stock_qty as current_stock
    FROM purchase_items pi
    LEFT JOIN products p ON p.id = pi.product_id
    WHERE pi.purchase_id = ?
  `).all(purchaseId);

  return { ...purchase, items };
}

module.exports = {
  getProducts,
  addProduct,
  updateProduct,
  deleteProduct,
  getCustomers,
  getCustomerById,
  getCustomerPurchases,
  addCustomer,
  updateCustomer,
  deleteCustomer,
  toggleCustomerActive,
  getSuppliers,
  getSupplierById,
  getSupplierProducts,
  addSupplier,
  updateSupplier,
  toggleSupplierActive,
  deleteSupplier,
  addSale,
  getSales,
  getSaleDetails,
  addPurchase,
  getPurchases,
  getPurchaseDetails,
  getStats,
  getDashboardStats,
  resetDashboard,
  getDashboardDetails,
  getStoreProfile,
  updateStoreProfile,
  getSetting,
  setSetting,
  backupTo,
  getDbPath,
  close,
  _db: db
};
