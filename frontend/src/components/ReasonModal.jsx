import { useState } from 'react';
import { apiMessage } from '../utils/adminUi';
import Modal from './Modal';

export default function ReasonModal({ title, subject, onClose, onConfirm, withPoints = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const reason = fields.get('reason').trim();
    const points = Number(fields.get('points'));
    if (withPoints && (!Number.isSafeInteger(points) || !points)) return setError('Nhập số điểm nguyên khác 0.');
    if (!reason) return setError('Vui lòng nhập lý do.');
    setBusy(true);
    setError('');
    try {
      await onConfirm(reason, points);
      onClose();
    } catch (err) {
      setError(apiMessage(err, 'Thao tác thất bại. Vui lòng thử lại.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={title} onClose={onClose} busy={busy}>
      <p className="sub">{subject}</p>
      <form onSubmit={submit}>
        {withPoints && <label className="form-label">Số điểm cộng hoặc trừ
          <input type="number" name="points" className="form-input" placeholder="Ví dụ: 50 hoặc -50" required />
        </label>}
        <label className="form-label">Lý do
          <textarea name="reason" rows={3} required />
        </label>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <div className="cx-modal-actions">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>Đóng</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang xử lý…' : title}</button>
        </div>
      </form>
    </Modal>
  );
}
