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

Requires Node.js 20 or newer (tested with Node 24) on Windows.

```bash
npm install
```

`npm install` also rebuilds the SQLite module for Electron (the `postinstall` script). If you ever
see an error mentioning `NODE_MODULE_VERSION`, run that step by hand:

```bash
npx electron-builder install-app-deps
```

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

To back up the shop's data, close the app and copy `cartly.db` somewhere safe.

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
  components/        One file per screen (incl. Settings), plus Sidebar and Toast
  config/store.js    App name, and the shop's saved details used by receipts and the sidebar
  utils/             Receipt printing and date helpers
tests/
  db.test.js         Backend tests
```

The screens never touch the database directly: they call `window.api.*` (defined in
`public/preload.js`), which goes over IPC to `public/db-main.js`.
