import { useId, useLayoutEffect, useRef } from 'react';
import { FiX } from 'react-icons/fi';

export default function Modal({ title, children, onClose, busy = false, className = '', dismissOutside = true }) {
  const ref = useRef(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} className={`cx-modal ${className}`} role="dialog" aria-labelledby={titleId}
      onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}
      onClick={e => { if (dismissOutside && !busy && e.target === e.currentTarget) onClose(); }}>
      <div className="dialog-panel">
        <header className="dialog-heading">
          <h2 id={titleId}>{title}</h2>
          <button type="button" aria-label="Đóng hộp thoại" disabled={busy} onClick={onClose}><FiX aria-hidden="true" /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
