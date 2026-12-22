import React, { useState } from 'react';
import axiosClient from '../api/axiosClient';
import StarRating from './StarRating';
import Modal from './Modal';

const LABELS = { 1: 'Rất tệ', 2: 'Chưa tốt', 3: 'Bình thường', 4: 'Tốt', 5: 'Tuyệt vời' };

/** Khách đánh giá đơn đã trả xe (POST /bookings/:id/review). */
const ReviewModal = ({ booking, onClose, onDone }) => {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!rating) { setError('Vui lòng chọn số sao.'); return; }
    try {
      setBusy(true);
      setError('');
      await axiosClient.post(`/bookings/${booking.Id}/review`, { rating, comment: comment.trim() || null });
      onDone?.();
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Không gửi được đánh giá.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Đánh giá chuyến đi" onClose={onClose} busy={busy}>
        <p className="sub">{booking.CarName} · Đơn #{booking.Id}</p>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <form onSubmit={submit}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
            <StarRating value={rating} onChange={value => { setRating(value); setError(''); }} size={30} />
            <strong aria-live="polite">{LABELS[rating] || ''}</strong>
          </div>
          <label htmlFor="review-comment" className="form-label">Nhận xét (không bắt buộc)</label>
          <textarea id="review-comment" rows={4} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)}
            placeholder="Xe sạch, chạy êm, nhân viên hỗ trợ nhiệt tình..." />
          <small className="text-muted">{comment.length}/1000</small>
          <div className="cx-modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Để sau</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Đang gửi...' : 'Gửi đánh giá'}</button>
          </div>
        </form>
    </Modal>
  );
};

export default ReviewModal;
