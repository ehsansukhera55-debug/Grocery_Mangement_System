// src/components/Settings.jsx — the shop's own details, printed on every receipt.
import React, { useEffect, useState } from 'react';
import Toast, { useToast } from './Toast';
import { APP_NAME, saveStoreProfile, useStoreProfile } from '../config/store';

const inputStyle = { width: '100%', padding: 8, borderRadius: 6, border: '1px solid #d1d5db', fontSize: 13 };
const labelStyle = { fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 };
const hintStyle = { fontSize: 11, color: '#6b7280', marginTop: 3 };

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
      setError((err.message || 'Could not save').replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, ''));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ padding: 20, maxWidth: 1000, margin: '0 auto' }}>
      <Toast toast={toast} />

      <div style={{ marginBottom: 16 }}>
        <h2 style={{ margin: 0, color: '#1e3a8a' }}>⚙️ Settings</h2>
        <div style={{ fontSize: 13, color: '#6b7280', marginTop: 4 }}>
          Your shop's details. They are printed at the top of every receipt and copied bill.
        </div>
      </div>

      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {/* Shop details form */}
        <form className="card" style={{ flex: '1 1 420px', padding: 20 }} onSubmit={handleSave}>
          <h3 style={{ marginTop: 0 }}>Shop Details</h3>

          {error && (
            <div style={{ background: '#fee2e2', color: '#b91c1c', padding: 10, borderRadius: 6, fontSize: 13, marginBottom: 14 }}>
              ⚠️ {error}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={labelStyle}>Shop Name *</label>
              <input className="no-drag" required maxLength={80} placeholder="e.g. Al-Madina General Store" value={form.name} onChange={set('name')} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Phone</label>
              <input className="no-drag" maxLength={40} placeholder="e.g. 0300-1234567 (Call & WhatsApp)" value={form.phone} onChange={set('phone')} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Address</label>
              <input className="no-drag" maxLength={160} placeholder="e.g. Shop 12, Main Bazaar, Lahore" value={form.address} onChange={set('address')} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Receipt Message</label>
              <input className="no-drag" maxLength={120} placeholder="e.g. Thank You For Shopping!" value={form.receiptFooter} onChange={set('receiptFooter')} style={inputStyle} />
              <div style={hintStyle}>Printed at the bottom of each receipt. Leave empty for none.</div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
              <button type="submit" className="btn" disabled={saving}>
                {saving ? 'Saving...' : 'Save Details'}
              </button>
            </div>
          </div>
        </form>

        {/* Live receipt preview */}
        <div style={{ flex: '0 1 320px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card" style={{ padding: 20 }}>
            <h3 style={{ marginTop: 0 }}>Receipt Preview</h3>
            <div style={{ border: '1px dashed #9ca3af', borderRadius: 6, padding: '14px 12px', fontFamily: 'Arial, sans-serif', fontSize: 13, background: '#fcfcfc' }}>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 700, fontSize: 17, color: form.name ? '#111827' : '#9ca3af' }}>
                  {form.name || 'Your Shop Name'}
                </div>
                {form.address && <div>{form.address}</div>}
                {form.phone && <div>{form.phone}</div>}
              </div>
              <div style={{ borderTop: '1px dashed #6b7280', margin: '8px 0' }} />
              <div style={{ color: '#6b7280', fontSize: 12 }}>Bill #, customer, items and total…</div>
              {form.receiptFooter && (
                <>
                  <div style={{ borderTop: '1px dashed #6b7280', margin: '8px 0' }} />
                  <div style={{ textAlign: 'center' }}>{form.receiptFooter}</div>
                </>
              )}
            </div>
          </div>

          <div className="card" style={{ padding: 20, display: 'flex', alignItems: 'center', gap: 14 }}>
            <img src="./icon.png" alt={`${APP_NAME} logo`} style={{ width: 52, height: 52 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 16, color: '#0b2a6f' }}>{APP_NAME}</div>
              <div style={{ fontSize: 12, color: '#6b7280' }}>Point of Sale &amp; Store Management</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
