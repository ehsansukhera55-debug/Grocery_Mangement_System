// public/electron-main.js
const { app, BrowserWindow, ipcMain, Menu, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const { copyLegacyDatabase } = require('./legacy-db');
const backup = require('./backup');

const APP_ID = 'com.cartly.pos'; // must match "build.appId" in package.json
const ICON_PATH = path.join(__dirname, 'icon.png');
const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);

// Pick the data folder BEFORE loading db-main, which opens cartly.db as soon as it loads.
// Installed app: %APPDATA%\Cartly. Dev runs get their own folder so testing never touches real sales.
const DATA_FOLDER = isDev ? 'Cartly-dev' : 'Cartly';
app.setPath('userData', path.join(app.getPath('appData'), DATA_FOLDER));

// A computer that ran the old "Nirala Store" build keeps its data: copy it over once.
if (!isDev) {
  try {
    const copied = copyLegacyDatabase(app.getPath('appData'), path.join(app.getPath('userData'), 'cartly.db'));
    if (copied) console.log('Copied existing data from', copied);
  } catch (err) {
    console.error('Could not copy the old Nirala Store database:', err);
  }
}

// Windows uses this to group the taskbar button and show the Cartly icon
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

// Database handler. `let`, because a restore closes the data file, swaps in the backup and
// loads the module again; every IPC handler below reads `db` at call time, so they follow.
let db = require('./db-main');
let restoring = false;

function reopenDb() {
  delete require.cache[require.resolve('./db-main')];
  db = require('./db-main');
}

function createMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        // Reload and Developer Tools are for development only: in a shop, Reload (Ctrl+R) would
        // interrupt the cashier and Developer Tools would allow changing data directly.
        ...(isDev ? [
          { role: 'reload' },
          { role: 'forceReload' },
          { role: 'toggleDevTools' },
          { type: 'separator' },
        ] : []),
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { role: 'close' }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

// Small window with the Cartly logo, shown while the main window loads
function createSplash() {
  const splash = new BrowserWindow({
    width: 360,
    height: 300,
    frame: false,
    resizable: false,
    center: true,
    backgroundColor: '#ffffff',
    icon: ICON_PATH,
    title: 'Cartly',
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  splash.loadFile(path.join(__dirname, 'splash.html'));
  return splash;
}

const SPLASH_MIN_MS = 1200; // keep the logo up long enough to be seen
const SPLASH_MAX_MS = 15000; // never leave the user stuck on the splash

function createWindow() {
  const splash = createSplash();
  const splashShownAt = Date.now();

  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false, // shown once the page is ready, replacing the splash
    // Hide the File/Edit/View/Window bar. The menu still exists, so Ctrl+C/V/Z and zoom keep
    // working, and pressing Alt shows the bar when someone needs it.
    autoHideMenuBar: true,
    backgroundColor: '#f2f6fb',
    icon: ICON_PATH,
    title: 'Cartly',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      devTools: isDev, // no Developer Tools in the installed app
    },
  });

  let shown = false;
  const showMain = () => {
    if (shown || win.isDestroyed()) return;
    shown = true;
    if (!splash.isDestroyed()) splash.destroy();
    win.show();
    win.focus();
  };
  win.once('ready-to-show', () => {
    setTimeout(showMain, Math.max(0, SPLASH_MIN_MS - (Date.now() - splashShownAt)));
  });
  setTimeout(showMain, SPLASH_MAX_MS);

  const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173';
  const prodIndex = path.join(__dirname, '../dist/index.html');

  if (isDev) {
    // 👉 Development mode (served by Vite)
    win.loadURL(devServerUrl);
    win.webContents.openDevTools();
  } else {
    // 👉 Production mode
    if (fs.existsSync(prodIndex)) {
      win.loadFile(prodIndex);
    } else {
      console.error('❌ index.html not found at:', prodIndex);
      win.loadURL('data:text/html,<h2>Build not found. Run npm run build first.</h2>');
    }
  }
}

// App ready
app.whenReady().then(() => {
  createMenu();
  createWindow();

  // Automatic daily backup: shortly after start (not to slow it down), then checked every hour
  // for shops that leave Cartly open all day. It only actually saves once per 24 hours.
  setTimeout(() => runAutoBackup(), 5000);
  setInterval(() => runAutoBackup(), 60 * 60 * 1000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Quit on all windows closed
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/* ──────────────────────────────
   IPC ROUTES (Backend Handlers)
────────────────────────────────*/

// Products
ipcMain.handle('products:get', () => db.getProducts());
ipcMain.handle('products:add', (_, product) => db.addProduct(product));
ipcMain.handle('products:update', (_, product) => db.updateProduct(product));
ipcMain.handle('products:delete', (_, id) => db.deleteProduct(id));

// Customers
ipcMain.handle('customers:get', (_, filter) => db.getCustomers(filter));
ipcMain.handle('customers:getById', (_, id) => db.getCustomerById(id));
ipcMain.handle('customers:getPurchases', (_, id) => db.getCustomerPurchases(id));
ipcMain.handle('customers:add', (_, customer) => db.addCustomer(customer));
ipcMain.handle('customers:update', (_, customer) => db.updateCustomer(customer));
ipcMain.handle('customers:delete', (_, id) => db.deleteCustomer(id));
ipcMain.handle('customers:toggleActive', (_, { id, isActive }) => db.toggleCustomerActive(id, isActive));

// Suppliers
ipcMain.handle('suppliers:get', (_, filter) => db.getSuppliers(filter));
ipcMain.handle('suppliers:getById', (_, id) => db.getSupplierById(id));
ipcMain.handle('suppliers:getProducts', (_, id) => db.getSupplierProducts(id));
ipcMain.handle('suppliers:add', (_, supplier) => db.addSupplier(supplier));
ipcMain.handle('suppliers:update', (_, supplier) => db.updateSupplier(supplier));
ipcMain.handle('suppliers:delete', (_, id) => db.deleteSupplier(id));
ipcMain.handle('suppliers:toggleActive', (_, { id, isActive }) => db.toggleSupplierActive(id, isActive));

// Sales
ipcMain.handle('sales:add', (_, sale) => db.addSale(sale));
ipcMain.handle('sales:get', (_, range) => db.getSales(range));
ipcMain.handle('sales:getDetails', (_, id) => db.getSaleDetails(id));

// Purchases
ipcMain.handle('purchases:add', (_, purchase) => db.addPurchase(purchase));
ipcMain.handle('purchases:get', (_, query) => db.getPurchases(query));
ipcMain.handle('purchases:getDetails', (_, id) => db.getPurchaseDetails(id));

// Stats
ipcMain.handle('stats:get', () => db.getStats());
ipcMain.handle('stats:getDashboard', (_, filter) => db.getDashboardStats(filter?.startDate, filter?.endDate));
// "Clear All Sales" on the Dashboard: restarts Dashboard sales figures from now (deletes nothing)
ipcMain.handle('stats:resetDashboard', () => db.resetDashboard());
ipcMain.handle('stats:getDashboardDetails', (_, query) => db.getDashboardDetails(query || {}));

// Settings: the shop's own name / phone / address printed on receipts
ipcMain.handle('settings:getStoreProfile', () => db.getStoreProfile());
ipcMain.handle('settings:updateStoreProfile', (_, profile) => db.updateStoreProfile(profile));

/* ──────────────────────────────
   BACKUP & RESTORE
────────────────────────────────*/

// Automated UI checks in dev can answer the file dialogs without a person:
// CARTLY_E2E_DIALOGS='{"save":"<folder>","open":"<file>","folder":"<folder>"}'. Ignored in the installed app.
const testDialogs = isDev && process.env.CARTLY_E2E_DIALOGS ? JSON.parse(process.env.CARTLY_E2E_DIALOGS) : null;

async function askSavePath(win, options) {
  if (testDialogs) return testDialogs.save ? path.join(testDialogs.save, path.basename(options.defaultPath)) : null;
  const result = await dialog.showSaveDialog(win, options);
  return result.canceled ? null : result.filePath;
}

async function askOpenFile(win, options) {
  if (testDialogs) return testDialogs.open || null;
  const result = await dialog.showOpenDialog(win, options);
  return result.canceled ? null : result.filePaths[0];
}

async function askFolder(win, options) {
  if (testDialogs) return testDialogs.folder || null;
  const result = await dialog.showOpenDialog(win, options);
  return result.canceled ? null : result.filePaths[0];
}

// Installed app: Documents\Cartly Backups (easy to find, and survives reinstalling Cartly).
// Dev runs keep theirs inside the dev data folder so testing never fills Documents.
function defaultAutoFolder() {
  return isDev ? path.join(app.getPath('userData'), 'auto-backups') : path.join(app.getPath('documents'), 'Cartly Backups');
}

function backupState() {
  const manualAt = db.getSetting('last_backup_at');
  const autoAt = db.getSetting('auto_backup_last_at');
  return {
    lastBackupAt: manualAt,
    lastBackupPath: db.getSetting('last_backup_path'),
    lastAnyBackupAt: [manualAt, autoAt].filter(Boolean).sort().pop() || null,
    auto: {
      enabled: db.getSetting('auto_backup_enabled') !== '0',
      folder: db.getSetting('auto_backup_folder') || defaultAutoFolder(),
      lastAt: autoAt,
      lastPath: db.getSetting('auto_backup_last_path'),
      lastError: db.getSetting('auto_backup_error') || '',
    },
  };
}

async function runAutoBackup(force = false) {
  if (restoring) return;
  const auto = backupState().auto;
  if (!auto.enabled) return;
  try {
    const file = await backup.autoBackupIfDue({ folder: auto.folder, lastAt: force ? null : auto.lastAt, backupTo: f => db.backupTo(f) });
    if (file) {
      db.setSetting('auto_backup_last_at', new Date().toISOString());
      db.setSetting('auto_backup_last_path', file);
      db.setSetting('auto_backup_error', '');
    }
  } catch (err) {
    // e.g. the chosen USB stick is not plugged in: try again at the next check
    console.error('Automatic backup failed:', err);
    db.setSetting('auto_backup_error', err.message);
  }
}

const winFor = event => BrowserWindow.fromWebContents(event.sender);

ipcMain.handle('backup:getInfo', () => backupState());

// "Back Up Now": the shop picks where to save (USB stick, cloud folder, ...)
ipcMain.handle('backup:create', async event => {
  const file = await askSavePath(winFor(event), {
    title: 'Save a backup of your Cartly data',
    defaultPath: path.join(app.getPath('documents'), backup.defaultBackupName()),
    filters: [{ name: 'Cartly backup', extensions: ['db'] }],
  });
  if (!file) return { canceled: true };
  // Recorded before copying, so the backup itself remembers when it was made (shown after a restore)
  const previous = { at: db.getSetting('last_backup_at'), path: db.getSetting('last_backup_path') };
  const at = new Date().toISOString();
  db.setSetting('last_backup_at', at);
  db.setSetting('last_backup_path', file);
  try {
    await db.backupTo(file);
  } catch (err) {
    db.setSetting('last_backup_at', previous.at || '');
    db.setSetting('last_backup_path', previous.path || '');
    throw err;
  }
  return { canceled: false, path: file, at };
});

// Step 1 of a restore: pick a file and see what's in it (nothing changes yet)
ipcMain.handle('backup:chooseRestoreFile', async event => {
  const file = await askOpenFile(winFor(event), {
    title: 'Choose a Cartly backup to restore',
    defaultPath: app.getPath('documents'),
    properties: ['openFile'],
    filters: [{ name: 'Cartly backup', extensions: ['db'] }, { name: 'All files', extensions: ['*'] }],
  });
  if (!file) return { canceled: true };
  return { canceled: false, filePath: file, summary: backup.inspectBackup(file) };
});

// Step 2, after the shop confirms: save a safety copy, swap in the backup, carry on from it
ipcMain.handle('backup:restore', async (_, filePath) => {
  restoring = true;
  try {
    return await backup.restoreDatabase({
      backupFile: filePath,
      dbPath: db.getDbPath(),
      safetyDir: path.join(app.getPath('userData'), 'safety-copies'),
      backupCurrent: f => db.backupTo(f),
      closeDb: () => db.close(),
      reopenDb,
    });
  } finally {
    restoring = false;
  }
});

ipcMain.handle('backup:setAutoEnabled', async (_, enabled) => {
  db.setSetting('auto_backup_enabled', enabled ? '1' : '0');
  if (enabled) await runAutoBackup();
  return backupState();
});

ipcMain.handle('backup:chooseAutoFolder', async event => {
  const folder = await askFolder(winFor(event), {
    title: 'Choose where automatic backups are saved',
    defaultPath: backupState().auto.folder,
    properties: ['openDirectory', 'createDirectory'],
  });
  if (folder) {
    db.setSetting('auto_backup_folder', folder);
    await runAutoBackup(true); // put a first copy in the new folder straight away
  }
  return backupState();
});

ipcMain.handle('backup:showInFolder', (_, filePath) => {
  if (filePath && fs.existsSync(filePath)) shell.showItemInFolder(filePath);
});
