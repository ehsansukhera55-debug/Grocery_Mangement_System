// scripts/install-electron.js — runs from "postinstall" in package.json.
//
// Since Electron 42 the `electron` package downloads its program the first time it runs and
// unpacks it with a small native helper (@electron-internal/extract-zip). Windows Smart App
// Control blocks that unsigned helper (electron/electron#52481), so Electron cannot start.
// On Windows this script does the same download (same checksums) but unpacks it with Windows'
// own tar.exe, which is signed by Microsoft. Once unpacked, Electron never needs the helper.
// On other systems it does nothing and Electron's normal first-run download is used.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

if (process.platform !== 'win32') process.exit(0);

const electronDir = path.dirname(require.resolve('electron/package.json'));
const { version } = require(path.join(electronDir, 'package.json'));
const distDir = path.join(electronDir, 'dist');
const exeName = 'electron.exe';

function isInstalled() {
  try {
    return fs.readFileSync(path.join(distDir, 'version'), 'utf8').trim().replace(/^v/, '') === version &&
      fs.readFileSync(path.join(electronDir, 'path.txt'), 'utf8') === exeName &&
      fs.existsSync(path.join(distDir, exeName));
  } catch {
    return false;
  }
}

async function main() {
  if (isInstalled()) return;

  const { downloadArtifact } = require(require.resolve('@electron/get', { paths: [electronDir] }));
  const zipPath = await downloadArtifact({
    version,
    artifactName: 'electron',
    platform: 'win32',
    arch: process.env.npm_config_arch || process.arch,
    checksums: require(path.join(electronDir, 'checksums.json')), // verified like Electron's own installer
  });

  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  execFileSync(tar, ['-xf', zipPath, '-C', distDir], { stdio: 'inherit' });

  // Same finishing steps as Electron's install.js
  const typeDefs = path.join(distDir, 'electron.d.ts');
  if (fs.existsSync(typeDefs)) fs.renameSync(typeDefs, path.join(electronDir, 'electron.d.ts'));
  fs.writeFileSync(path.join(electronDir, 'path.txt'), exeName);

  if (!isInstalled()) throw new Error('unpacked files are incomplete');
  console.log(`Electron ${version} installed`);
}

main().catch(err => {
  console.error(`Could not install Electron ${version}: ${err.message}`);
  process.exit(1);
});
