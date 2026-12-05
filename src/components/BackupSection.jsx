// src/components/BackupSection.jsx — Settings › Backup & Restore.
// Back up whenever you like, an automatic copy every day, and restore from a backup file.
import React, { useEffect, useState } from 'react';
import Icon from './Icon';
import Modal from './Modal';
import { formatDateTime } from '../utils/format';
import { errorMessage } from '../utils/errors';

const OPEN_SALES_KEY = 'cartly.openSales.v1'; // open carts on the Sales screen (see SalesPanel)
const RESTORED_KEY = 'cartly.restoredFrom';    // tells the reloaded screen a restore just happened

const fileName = p => (p || '').split(/[\\/]/).pop();

export function daysSince(iso) {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
}

function ageLabel(iso) {
  const days = daysSince(iso);
  if (days === null) return 'Never';
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return `${days} days ago`;
}

export default function BackupSection({ showToast }) {
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(''); // 'backup' | 'choose' | 'restore' | 'auto' | 'folder'
  const [preview, setPreview] = useState(null); // { filePath, summary } while confirming a restore

  function load() {
    if (!window.api?.backup) return;
    window.api.backup.getInfo().then(setInfo).catch(err => console.error('Could not read backup status', err));
  }

  useEffect(() => {
    load();
    // The page reloads after a restore; confirm it once
    const restored = localStorage.getItem(RESTORED_KEY);
    if (restored) {
      localStorage.removeItem(RESTORED_KEY);
      showToast(`Data restored from ${restored}. Cartly is now using the backup.`, 'success');
    }
  }, []);

  async function handleBackupNow() {
    setBusy('backup');
    try {
      const result = await window.api.backup.create();
      if (!result.canceled) {
        showToast(`Backup saved: ${fileName(result.path)}`, 'success');
        load();
      }
    } catch (err) {
      showToast(errorMessage(err, 'Could not save the backup'), 'error');
    } finally {
      setBusy('');
    }
  }

  async function handleChooseRestore() {
    setBusy('choose');
    try {
      const result = await window.api.backup.chooseRestoreFile();
      if (!result.canceled) setPreview(result);
    } catch (err) {
      showToast(errorMessage(err, 'Could not open that file'), 'error');
    } finally {
      setBusy('');
    }
  }

  async function handleRestore() {
    setBusy('restore');
    try {
      await window.api.backup.restore(preview.filePath);
      // Open carts belonged to the data that was just replaced
      localStorage.removeItem(OPEN_SALES_KEY);
      localStorage.setItem(RESTORED_KEY, fileName(preview.filePath));
      window.location.reload(); // every screen starts again from the restored data
    } catch (err) {
      showToast(errorMessage(err, 'Could not restore the backup'), 'error');
      setPreview(null);
      setBusy('');
    }
  }

  async function handleToggleAuto(enabled) {
    setBusy('auto');
    try {
      setInfo(await window.api.backup.setAutoEnabled(enabled));
    } catch (err) {
      showToast(errorMessage(err, 'Could not change the setting'), 'error');
    } finally {
      setBusy('');
    }
  }

  async function handleChooseFolder() {
    setBusy('folder');
    try {
      const next = await window.api.backup.chooseAutoFolder();
      if (next.auto.folder !== info?.auto.folder) showToast('Automatic backups will be saved in the new folder.', 'success');
      setInfo(next);
    } catch (err) {
      showToast(errorMessage(err, 'Could not use that folder'), 'error');
    } finally {
      setBusy('');
    }
  }

  const lastAny = info?.lastAnyBackupAt;
  const stale = info && (daysSince(lastAny) === null || daysSince(lastAny) > 7);
  const summary = preview?.summary;

  return (
    <section className="card stack" aria-label="Backup and restore">
      <div className="card-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="card-title"><Icon name="download" /> Backup &amp; Restore</h2>
          <p className="small muted" style={{ marginTop: 4 }}>
            Keep a copy of your shop's data (products, stock, customers, suppliers and every bill) somewhere safe,
            like a USB stick or a Google Drive / OneDrive folder.
          </p>
        </div>
        {info && (
          <span className={`badge ${stale ? 'badge-warning' : 'badge-success'}`} title={lastAny ? formatDateTime(lastAny) : ''}>
            Last backup: {ageLabel(lastAny)}
          </span>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
        {/* Back up now */}
        <div className="card card-tight stack" style={{ background: 'var(--surface-2)' }}>
          <div className="row" style={{ gap: 10 }}>
            <span className="stat-icon tint-blue"><Icon name="download" /></span>
            <div style={{ fontWeight: 700 }}>Back up now</div>
          </div>
          <p className="small muted" style={{ lineHeight: 1.5 }}>Save a copy of all your data now. You choose where it goes.</p>
          <button type="button" className="btn btn-primary" onClick={handleBackupNow} disabled={!!busy}>
            <Icon name="download" /> {busy === 'backup' ? 'Saving...' : 'Back Up Now'}
          </button>
          {info?.lastBackupAt && (
            <div className="small faint" style={{ lineHeight: 1.5 }}>
              Last saved {formatDateTime(info.lastBackupAt)}
              <div style={{ wordBreak: 'break-all' }}>{fileName(info.lastBackupPath)}</div>
              <button type="button" className="btn btn-ghost btn-sm" style={{ paddingLeft: 0 }} onClick={() => window.api.backup.showInFolder(info.lastBackupPath)}>Show in folder</button>
            </div>
          )}
        </div>

        {/* Automatic daily backup */}
        <div className="card card-tight stack" style={{ background: 'var(--surface-2)' }}>
          <div className="row" style={{ gap: 10 }}>
            <span className="stat-icon tint-green"><Icon name="calendar" /></span>
            <div style={{ fontWeight: 700 }}>Automatic daily backup</div>
          </div>
          <label className="checkbox" style={{ minHeight: 'auto' }}>
            <input type="checkbox" checked={!!info?.auto.enabled} disabled={!info || !!busy} onChange={e => handleToggleAuto(e.target.checked)} />
            Save a copy every day (keeps the last 7)
          </label>
          {info?.auto.enabled && (
            <>
              <div className="small faint" style={{ wordBreak: 'break-all', lineHeight: 1.5 }}>
                Saved in: <span style={{ color: 'var(--text-2)' }}>{info.auto.folder}</span>
              </div>
              <div className="row-wrap" style={{ gap: 6 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleChooseFolder} disabled={!!busy}>
                  {busy === 'folder' ? 'Saving...' : 'Change Folder'}
                </button>
                {info.auto.lastPath && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.api.backup.showInFolder(info.auto.lastPath)}>Show in folder</button>
                )}
              </div>
              <div className="small faint">Last automatic backup: {info.auto.lastAt ? formatDateTime(info.auto.lastAt) : 'not yet'}</div>
              {info.auto.lastError && (
                <div className="alert alert-warning" style={{ padding: '8px 10px' }}>
                  <Icon name="alert" size={16} />
                  <div className="grow" style={{ fontWeight: 500 }}>The last automatic backup failed: {info.auto.lastError}. Is the folder (or USB stick) available?</div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Restore */}
        <div className="card card-tight stack" style={{ background: 'var(--surface-2)' }}>
          <div className="row" style={{ gap: 10 }}>
            <span className="stat-icon tint-amber"><Icon name="refresh" /></span>
            <div style={{ fontWeight: 700 }}>Restore from backup</div>
          </div>
          <p className="small muted" style={{ lineHeight: 1.5 }}>
            Pick a backup file to carry on from it, for example on a new computer. You see what's in it before anything changes.
          </p>
          <button type="button" className="btn btn-outline" onClick={handleChooseRestore} disabled={!!busy}>
            <Icon name="refresh" /> {busy === 'choose' ? 'Checking...' : 'Restore From Backup...'}
          </button>
          <div className="small faint" style={{ lineHeight: 1.5 }}>A safety copy of the current data is saved first, so a restore can be undone.</div>
        </div>
      </div>

      {/* Confirm a restore, showing what the backup contains */}
      {preview && (
        <Modal
          title="Restore this backup?"
          icon={<span className="modal-icon tint-amber"><Icon name="refresh" /></span>}
          onClose={() => busy !== 'restore' && setPreview(null)}
          closeOnBackdrop={busy !== 'restore'}
          footer={<>
            <button type="button" className="btn btn-secondary" onClick={() => setPreview(null)} disabled={busy === 'restore'} autoFocus>Cancel</button>
            <button type="button" className="btn btn-danger" onClick={handleRestore} disabled={busy === 'restore'}>
              <Icon name="refresh" size={16} /> {busy === 'restore' ? 'Restoring...' : 'Restore Backup'}
            </button>
          </>}
        >
          <div className="note-box">
            <div style={{ fontWeight: 700, wordBreak: 'break-all' }}>{fileName(preview.filePath)}</div>
            <div className="small faint" style={{ wordBreak: 'break-all', marginTop: 2 }}>{preview.filePath}</div>
          </div>
          <div>
            <div className="detail-row"><span>Shop</span><span>{summary.shopName || '—'}</span></div>
            <div className="detail-row"><span>Products</span><span className="num">{summary.products.toLocaleString()}</span></div>
            <div className="detail-row"><span>Customers</span><span className="num">{summary.customers.toLocaleString()}</span></div>
            <div className="detail-row"><span>Suppliers</span><span className="num">{summary.suppliers.toLocaleString()}</span></div>
            <div className="detail-row"><span>Bills</span><span className="num">{summary.sales.toLocaleString()}</span></div>
            <div className="detail-row"><span>Last sale</span><span>{summary.lastSaleDate ? formatDateTime(summary.lastSaleDate) : 'No sales yet'}</span></div>
          </div>
          <div className="alert alert-warning">
            <Icon name="alert" />
            <div className="grow" style={{ fontWeight: 500, lineHeight: 1.5 }}>
              <strong>Everything currently in Cartly will be replaced by this backup.</strong> Open sales on the Sales screen will be cleared.
              A safety copy of the current data is saved first, so this can be undone.
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
