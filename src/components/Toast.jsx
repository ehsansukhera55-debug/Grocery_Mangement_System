// src/components/Toast.jsx — the pop-up message shown at the top right of every screen.
//
//   const [toast, showToast] = useToast();
//   showToast('Saved', 'success');   // types: success | warning | error | info
//   ...
//   <Toast toast={toast} />
import React, { useCallback, useEffect, useRef, useState } from 'react';

const COLORS = { success: '#22c55e', warning: '#f59e0b', error: '#ef4444', info: '#2563eb' };
const ICONS = { success: '✅ ', warning: '⚠️ ', error: '❌ ', info: 'ℹ️ ' };

export function useToast() {
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const timerRef = useRef(null);

  const showToast = useCallback((message, type = 'success') => {
    // Restart the timer so a second message is not hidden early by the first one's timer
    clearTimeout(timerRef.current);
    setToast({ show: true, message, type });
    timerRef.current = setTimeout(() => setToast(t => ({ ...t, show: false })), 3000);
  }, []);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  return [toast, showToast];
}

export default function Toast({ toast }) {
  if (!toast?.show) return null;
  return (
    <div
      style={{
        position: 'fixed',
        top: '20px',
        right: '20px',
        background: COLORS[toast.type] || COLORS.info,
        color: '#fff',
        padding: '12px 20px',
        borderRadius: '8px',
        fontWeight: '600',
        zIndex: 10005, // above every modal
        boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
        minWidth: '220px',
      }}
    >
      {ICONS[toast.type] || ''}
      {toast.message}
    </div>
  );
}
