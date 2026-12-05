// public/legacy-db.js
// Cartly was first released as "Nirala Store", which kept its data in
// %APPDATA%\nirala-store\grocery.db. The first time Cartly starts on such a computer,
// copy that database into Cartly's own folder so the shop keeps all its data.
// The old file is left untouched as a backup.
const fs = require('fs');
const path = require('path');

/**
 * @param {string} appDataDir  e.g. C:\Users\<user>\AppData\Roaming
 * @param {string} newDbPath   full path of Cartly's database file
 * @returns {string|null}      the file that was copied, or null if nothing was done
 */
function copyLegacyDatabase(appDataDir, newDbPath) {
  const legacyDbPath = path.join(appDataDir, 'nirala-store', 'grocery.db');
  if (fs.existsSync(newDbPath) || !fs.existsSync(legacyDbPath)) return null;

  fs.mkdirSync(path.dirname(newDbPath), { recursive: true });
  fs.copyFileSync(legacyDbPath, newDbPath);
  return legacyDbPath;
}

module.exports = { copyLegacyDatabase };
