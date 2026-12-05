// src/components/Settings.jsx — the shop's own details, printed on every receipt.
import React, { useEffect, useState } from 'react';
import Toast, { useToast } from './Toast';
import Icon from './Icon';
import BackupSection from './BackupSection';
import { APP_NAME, DEVELOPER, saveStoreProfile, useStoreProfile } from '../config/store';
import { errorMessage } from '../utils/errors';

export default function Settings() {
  const profile = useStoreProfile();
  const [form, setForm] = useState(profile);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, showToast] = useToast();

  // Fill the form once the saved details have loaded
  useEffect(() => { setForm(profile); }, [profile]);

  const set = field => e => setForm(prev => ({ ...prev, [field]: e.target.value }));

  async function handleSave(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Shop name is required');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await saveStoreProfile(form);
      showToast('Shop details saved. New receipts will use them.', 'success');
    } catch (err) {
      setError(errorMessage(err, 'Could not save'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page" style={{ maxWidth: 1040 }}>
      <Toast toast={toast} />

      <header className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">Your shop's details. They are printed at the top of every receipt and copied bill.</p>
        </div>
      </header>

      {/* Both columns stretch to the same height so their tops and bottoms line up */}
      <div className="split" style={{ gap: 20, alignItems: 'stretch' }}>
        {/* Shop details form */}
        <form className="card stack" style={{ flex: '1 1 440px', minWidth: 0 }} onSubmit={handleSave}>
          <h2 className="card-title"><Icon name="store" /> Shop Details</h2>

          {error && <div className="alert alert-error"><Icon name="alert" /><div className="grow">{error}</div></div>}

          <label className="field">
            <span className="field-label">Shop Name *</span>
            <input className="input no-drag" required maxLength={80} placeholder="e.g. Al-Madina General Store" value={form.name} onChange={set('name')} />
          </label>
          <label className="field">
            <span className="field-label">Phone</span>
            <input className="input no-drag" maxLength={40} placeholder="e.g. 0300-1234567 (Call & WhatsApp)" value={form.phone} onChange={set('phone')} />
          </label>
          <label className="field">
            <span className="field-label">Address</span>
            <input className="input no-drag" maxLength={160} placeholder="e.g. Shop 12, Main Bazaar, Lahore" value={form.address} onChange={set('address')} />
          </label>
          <label className="field">
            <span className="field-label">Receipt Message</span>
            <input className="input no-drag" maxLength={120} placeholder="e.g. Thank You For Shopping!" value={form.receiptFooter} onChange={set('receiptFooter')} />
            <span className="field-hint">Printed at the bottom of each receipt. Leave empty for none.</span>
          </label>

          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 'auto', paddingTop: 4 }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Icon name="check" strokeWidth={2.2} /> {saving ? 'Saving...' : 'Save Details'}
            </button>
          </div>
        </form>

        {/* Live receipt preview + about */}
        <div className="stack" style={{ flex: '0 1 340px', minWidth: 0 }}>
          <section className="card stack" aria-label="Receipt preview" style={{ flex: 1 }}>
            <h2 className="card-title"><Icon name="receipt" /> Receipt Preview</h2>
            <div className="receipt" style={{ fontFamily: 'Arial, sans-serif', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div className="receipt-shop">
                <h3 style={{ color: form.name ? 'var(--text)' : 'var(--faint)' }}>{form.name || 'Your Shop Name'}</h3>
                {form.address && <div className="small">{form.address}</div>}
                {form.phone && <div className="small">{form.phone}</div>}
              </div>
              <hr />
              <div className="small faint">Bill #, customer, items and total…</div>
              {form.receiptFooter && (
                <>
                  <hr />
                  <div className="text-center small">{form.receiptFooter}</div>
                </>
              )}
            </div>
          </section>

          <section className="card stack" aria-label={`About ${APP_NAME}`}>
            <div className="row" style={{ gap: 14 }}>
              <img src="./icon.png" alt={`${APP_NAME} logo`} style={{ width: 52, height: 52 }} />
              <div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 17, color: '#0b2a6f' }}>{APP_NAME}</div>
                <div className="small muted">Point of Sale &amp; Store Management</div>
              </div>
            </div>
            <div className="stack-sm" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
              <div className="small muted">Developed by <strong style={{ color: 'var(--text)' }}>{DEVELOPER.name}</strong></div>
              <div className="row small" style={{ gap: 8, color: 'var(--text-2)' }}>
                <Icon name="phone" size={15} className="faint" />
                <span className="num">{DEVELOPER.phone}</span>
              </div>
              <div className="row small" style={{ gap: 8, color: 'var(--text-2)' }}>
                <Icon name="mail" size={15} className="faint" />
                <span>{DEVELOPER.email}</span>
              </div>
            </div>
          </section>
        </div>
      </div>

      <BackupSection showToast={showToast} />
    </div>
  );
}
