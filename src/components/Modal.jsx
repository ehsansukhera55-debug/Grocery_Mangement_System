// src/components/Modal.jsx — the one pop-up style used across Cartly.
// It only appears when a screen renders it (after a click); it never opens on its own.
//
//   {open && (
//     <Modal title="Add product" onClose={close} onSubmit={save} footer={<>…buttons…</>}>
//       …fields…
//     </Modal>
//   )}
//
// onSubmit turns the pop-up into a <form>, so Enter and type="submit" buttons work.
import React from 'react';
import Icon from './Icon';

export default function Modal({
  title,
  icon,
  onClose,
  onSubmit,
  footer,
  size = 'md',
  closeOnBackdrop = true,
  children,
}) {
  const Box = onSubmit ? 'form' : 'div';
  return (
    <div
      className="modal-backdrop no-drag"
      // mousedown (not click) so selecting text inside and releasing outside doesn't close it
      onMouseDown={e => { if (closeOnBackdrop && e.target === e.currentTarget) onClose?.(); }}
    >
      <Box
        className={`modal modal-${size} no-drag`}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        onSubmit={onSubmit}
      >
        <div className="modal-header">
          <h2>{icon}{title}</h2>
          {onClose && (
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <Icon name="x" />
            </button>
          )}
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </Box>
    </div>
  );
}
