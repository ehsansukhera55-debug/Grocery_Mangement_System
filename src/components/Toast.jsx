// src/components/Toast.jsx — the pop-up message shown at the top right of every screen.
//
//   const [toast, showToast] = useToast();
//   showToast('Saved', 'success');   // types: success | warning | error | info
//   ...
//   <Toast toast={toast} />
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Icon from './Icon';

const ICONS = { success: 'check', warning: 'alert', error: 'alert', info: 'info' };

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
  const type = ICONS[toast.type] ? toast.type : 'info';
  return (
    <div className={`toast toast-${type}`} role="status">
      <Icon name={ICONS[type]} strokeWidth={2.2} />
      <span>{toast.message}</span>
    </div>
  );
}
