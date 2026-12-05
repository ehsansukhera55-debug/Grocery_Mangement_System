<img src="public/icon.png" alt="Cartly logo" width="96" />

# Cartly — Point of Sale

An offline Windows point-of-sale and store management app for shops: products and stock,
customers, suppliers, stock purchases, a sales screen with several open carts, sales history with
receipt printing, and a dashboard.

Built with **Electron**, **React** (Vite) and **SQLite** (better-sqlite3). All data stays on the
computer in a single database file.

Each shop enters its own name, phone, address and receipt message under **Settings**; receipts
print those details, not Cartly's.

## Setup

Requires Node.js 22.12 or newer (tested with Node 24) on Windows. No C++ build tools are needed.

```bash
npm install
```

`npm install` also downloads Electron's program (`scripts/install-electron.js`, run as `postinstall`).
It unpacks the download with Windows' own `tar.exe`, because Windows Smart App Control blocks the
unsigned helper Electron normally uses for that. The SQLite module (better-sqlite3 13) ships prebuilt
Node-API binaries that work with any Electron version, so nothing has to be compiled.

### Upgrading Electron

Cartly uses Electron **43.x**, which Electron still supports with security fixes (it patches the
latest three major versions). Electron's Windows program is not digitally signed, so on a PC with
Smart App Control turned on, Windows only lets it run once Microsoft has seen that exact build
widely. In December 2026, 44.x and 45.x were still blocked on such PCs while 43.9.1 ran. Before
moving to a newer Electron, check that `npm run dev` starts on a PC with Smart App Control on, and
stay within Electron's supported versions.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app in development mode with live reload and DevTools |
| `npm test` | Runs the backend tests (`tests/db.test.js`) against throwaway databases |
| `npm run build` | Builds the Windows installer into `dist_electron/` |
| `npm start` | Runs the last build (`dist/`) without the dev server |

The installer is `dist_electron/Cartly Setup <version>.exe`. It uses the logo in `assets/icon.ico`
for the installer, the desktop and Start-menu shortcuts and the app itself; `public/icon.png` is the
same logo for the window, the loading screen and the sidebar.

## Where the data lives

| Run | Database file |
|---|---|
| Installed app (and `npm start`) | `%APPDATA%\Cartly\cartly.db` |
| `npm run dev` | `%APPDATA%\Cartly-dev\cartly.db` (separate, so testing never touches real sales) |

### Backup & restore (Settings › Backup & Restore)

- **Back Up Now** saves a complete copy (`Cartly-backup-<date>_<time>.db`) wherever the shop chooses,
  e.g. a USB stick or a Google Drive / OneDrive folder. Safe to do while Cartly is in use.
- **Automatic daily backup** (on by default) saves one copy a day and keeps the last 7, in
  `Documents\Cartly Backups` for the installed app, or any folder the shop picks. Dev runs keep them
  in the dev data folder instead. The Dashboard reminds the shop if nothing was backed up for a week.
- **Restore From Backup** shows what a backup file contains, then replaces the current data with it
  and carries on from there. A safety copy of the replaced data is saved first, in
  `%APPDATA%\Cartly\safety-copies`, so a restore can be undone by restoring that copy.

The backup code is in `public/backup.js` (tested in `tests/db.test.js`).

This app was first released as "Nirala Store". On a computer that has that version's data
(`%APPDATA%\nirala-store\grocery.db`), Cartly copies it into its own folder the first time it starts;
the old file is left in place as a backup.

## Project layout

```
assets/
  icon.ico           App and installer icon (Windows)
public/
  electron-main.js   Electron main process: window, loading screen, menu, IPC routes
  preload.js         Exposes window.api to the screens
  db-main.js         Database schema, upgrades and all business rules
  legacy-db.js       One-time copy of data from the old "Nirala Store" version
  splash.html        Loading screen with the logo
  icon.png           Logo for the window, loading screen and sidebar
src/
  App.jsx            Switches between screens
  index.css          The design system: colours, type, buttons, fields, tables, pop-ups
  components/        One file per screen (incl. Settings), plus the shared Sidebar,
                     Modal (the one pop-up style), Icon (line icons) and Toast
  config/store.js    App name, and the shop's saved details used by receipts and the sidebar
  utils/             Receipt printing, date, error-message and product display helpers
tests/
  db.test.js         Backend tests
```

The screens never touch the database directly: they call `window.api.*` (defined in
`public/preload.js`), which goes over IPC to `public/db-main.js`.
