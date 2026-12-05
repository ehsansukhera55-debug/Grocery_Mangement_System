// src/components/ConfirmDialog.jsx — "Are you sure?" in Cartly's pop-up style
// (replaces the grey Windows confirm box, which also stole keyboard focus in Electron).
//
//   const [confirmDialog, confirm] = useConfirm();
//   if (!(await confirm({ title: 'Delete product?', message: '…', confirmLabel: 'Delete', tone: 'danger' }))) return;
//   …
//   return <>…{confirmDialog}</>;
import React, { useCallback, useRef, useState } from 'react';
import Modal from './Modal';
import Icon from './Icon';

const TONES = {
  danger: { button: 'btn-danger', icon: 'alert', iconStyle: { background: 'var(--danger-soft)', color: 'var(--danger)' } },
  warning: { button: 'btn-warning', icon: 'alert', iconStyle: { background: 'var(--warning-soft)', color: 'var(--warning)' } },
  primary: { button: 'btn-primary', icon: 'info', iconStyle: { background: 'var(--primary-soft)', color: 'var(--primary)' } },
};

export function useConfirm() {
  const [dialog, setDialog] = useState(null);
  const resolveRef = useRef(null);

  const confirm = useCallback(options => new Promise(resolve => {
    resolveRef.current?.(false); // a newer question replaces an unanswered one
    resolveRef.current = resolve;
    setDialog(options);
  }), []);

  const finish = useCallback(result => {
    const resolve = resolveRef.current;
    resolveRef.current = null;
    setDialog(null);
    resolve?.(result);
  }, []);

  const tone = TONES[dialog?.tone] || TONES.primary;
  const element = dialog ? (
    <Modal
      size="sm"
      title={dialog.title}
      icon={<span className="modal-icon" style={tone.iconStyle}><Icon name={tone.icon} /></span>}
      onClose={() => finish(false)}
      footer={<>
        {/* Cancel has focus, so an accidental Enter never confirms something destructive */}
        <button type="button" className="btn btn-secondary" onClick={() => finish(false)} autoFocus>{dialog.cancelLabel || 'Cancel'}</button>
        <button type="button" className={`btn ${tone.button}`} onClick={() => finish(true)}>{dialog.confirmLabel || 'Confirm'}</button>
      </>}
    >
      <p className="muted" style={{ lineHeight: 1.55, whiteSpace: 'pre-line' }}>{dialog.message}</p>
    </Modal>
  ) : null;

  return [element, confirm];
}
