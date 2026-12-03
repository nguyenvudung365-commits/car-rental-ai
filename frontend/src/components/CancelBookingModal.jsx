import React, { useEffect, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { formatCurrency } from '../utils/formatCurrency';

/**
 * Hủy đơn: xem trước số tiền hoàn theo chính sách (GET /bookings/:id/cancel-preview) rồi xác nhận.
 */
const CancelBookingModal = ({ booking, onClose, onDone }) => {
  const [preview, setPreview] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    axiosClient.get(`/bookings/${booking.Id}/cancel-preview`)
      .then((res) => setPreview(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Không tải được chính sách hoàn tiền.'));
  }, [booking.Id]);

  const submit = async (e) => {
    e.preventDefault();
    if (!reason.trim()) { setError('Vui lòng nhập lý do hủy.'); return; }
    try {
      setBusy(true);
      setError('');
      await axiosClient.post(`/bookings/${booking.Id}/cancel`, { reason: reason.trim() });
      onDone?.();
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Không thể hủy đơn thuê.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cx-modal-overlay" onClick={onClose}>
      <div className="cx-modal" role="dialog" aria-modal="true" aria-labelledby="cancel-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="cancel-title">Hủy đơn #{booking.Id}</h2>
        <p className="sub">{booking.CarName}</p>

        {error && <div className="alert alert-error" role="alert">{error}</div>}

        {preview && (
          <div className="refund-box">
            <div className="row"><span>Đã thanh toán</span><strong>{formatCurrency(preview.PaidAmount)}</strong></div>
            <div className="row"><span>Tỉ lệ hoàn</span><strong>{preview.RefundPercent}%</strong></div>
            {preview.CancellationFee > 0 && (
              <div className="row"><span>Phí hủy</span><strong>{formatCurrency(preview.CancellationFee)}</strong></div>
            )}
            <div className="row"><span>Bạn được hoàn</span><strong className="big">{formatCurrency(preview.RefundAmount)}</strong></div>
            <p style={{ fontSize: '.85rem', color: '#4b5563', marginTop: 6 }}>{preview.PolicyLabel}</p>
            <ul className="policy-list" aria-label="Chính sách hoàn tiền">
              {preview.Tiers.map((t) => (
                <li key={t.Label} className={t.Label === preview.PolicyLabel ? 'current' : ''}>• {t.Label}</li>
              ))}
            </ul>
          </div>
        )}

        {preview && !preview.CanCancel ? (
          <div className="cx-modal-actions"><button type="button" className="btn btn-secondary" onClick={onClose}>Đóng</button></div>
        ) : (
          <form onSubmit={submit}>
            <label htmlFor="cancel-reason" className="form-label">Lý do hủy <span className="req">*</span></label>
            <textarea id="cancel-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)}
              placeholder="Ví dụ: thay đổi lịch trình" />
            <div className="cx-modal-actions">
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Giữ đơn</button>
              <button type="submit" className="btn btn-danger" disabled={busy || !preview}>{busy ? 'Đang hủy...' : 'Xác nhận hủy'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default CancelBookingModal;
