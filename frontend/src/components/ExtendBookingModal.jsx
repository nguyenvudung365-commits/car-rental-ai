import React, { useState, useEffect, useCallback } from 'react';
import axiosClient from '../api/axiosClient';
import { formatCurrency } from '../utils/formatCurrency';
import Modal from './Modal';
import dayjs from 'dayjs';

const ST = { 1: 'Chờ duyệt', 2: 'Đã duyệt', 3: 'Từ chối' }; // API trả enum dạng số
const day = (s) => String(s).slice(0, 10);

/** Gia hạn đơn: chọn ngày trả mới, xem báo giá/kiểm tra lịch, gửi yêu cầu chờ Staff/Admin duyệt. */
const ExtendBookingModal = ({ booking, onClose, onChanged }) => {
  const [newEnd, setNewEnd] = useState('');
  const [quote, setQuote] = useState(null);
  const [history, setHistory] = useState(null);
  const [sent, setSent] = useState(false);
  const [checking, setChecking] = useState(false);
  const earliest = dayjs(booking.EndDate).add(1, 'day').format('YYYY-MM-DD');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadHistory = useCallback(() => {
    setHistory(null);
    axiosClient.get(`/bookings/${booking.Id}/extensions`).then((r) => setHistory(r.data)).catch(() => setHistory(false));
  }, [booking.Id]);
  useEffect(loadHistory, [loadHistory]);

  const fail = (err) => setError(err.response?.data?.message || 'Thao tác thất bại.');

  const check = async () => {
    setChecking(true);
    setError('');
    setQuote(null);
    try {
      setQuote((await axiosClient.get(`/bookings/${booking.Id}/extend/check`, { params: { newEndDate: newEnd } })).data);
    } catch (err) { fail(err); } finally { setChecking(false); }
  };

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await axiosClient.post(`/bookings/${booking.Id}/extend`, { NewEndDate: newEnd });
      setQuote(null);
      setNewEnd('');
      setSent(true);
      loadHistory();
      onChanged?.();
    } catch (err) { fail(err); } finally { setBusy(false); }
  };

  return (
    <Modal title={`Gia hạn đơn #${booking.Id}`} onClose={onClose} busy={busy}>
        <p className="sub">{booking.CarName} · Trả ngày {dayjs(booking.EndDate).format('DD/MM/YYYY')}</p>
        <label className="form-label" htmlFor="extension-end">Ngày trả mới</label>
        <div className="extension-date">
          <input id="extension-end" type="date" className="form-input" value={newEnd} min={earliest} disabled={busy || checking}
            onChange={(e) => { setNewEnd(e.target.value); setQuote(null); setError(''); setSent(false); }} />
          <button className="btn btn-secondary" disabled={newEnd < earliest || busy || checking} onClick={check}>{checking ? 'Đang kiểm tra…' : 'Kiểm tra'}</button>
        </div>
        {newEnd && newEnd < earliest && <p role="alert" className="form-error">Chọn ngày sau ngày trả hiện tại.</p>}
        {sent && <p className="alert alert-success" role="status">Đã gửi yêu cầu gia hạn, đang chờ duyệt.</p>}
        {quote && (
          <div className="refund-box" aria-live="polite">
            <p style={{ margin: '4px 0' }}>Thêm {quote.ExtraDays} ngày, phụ thu <strong>{formatCurrency(quote.ExtraAmount)}</strong>; tổng mới {formatCurrency(quote.NewTotalPrice)}.</p>
            {quote.Available
              ? <button className="btn btn-primary btn-sm" disabled={busy} onClick={send}>Gửi yêu cầu gia hạn</button>
              : <p className="form-error">Xe đã có lịch thuê khác trong khoảng này.</p>}
          </div>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        {history === null && <p role="status">Đang tải lịch sử gia hạn…</p>}
        {history === false && <div role="alert">Không tải được lịch sử gia hạn. <button className="link-btn" onClick={loadHistory}>Thử lại</button></div>}
        {history?.length > 0 && (
          <>
            <h4>Yêu cầu đã gửi</h4>
            {history.map((x) => (
              <p key={x.Id} style={{ margin: '4px 0' }}>
                {day(x.OldEndDate)} → {day(x.NewEndDate)} (+{formatCurrency(x.ExtraAmount)}): {ST[x.Status] || x.Status}
                {x.RejectReason ? ` - ${x.RejectReason}` : ''}
              </p>
            ))}
          </>
        )}
        <div className="cx-modal-actions"><button className="btn btn-secondary" disabled={busy} onClick={onClose}>Đóng</button></div>
    </Modal>
  );
};

export default ExtendBookingModal;
