import React, { useState, useEffect, useCallback } from 'react';
import axiosClient from '../api/axiosClient';
import { formatCurrency } from '../utils/formatCurrency';
import ReasonModal from './ReasonModal';

const day = (s) => String(s).slice(0, 10);

/** Staff/Admin: danh sách yêu cầu gia hạn chờ duyệt, duyệt hoặc từ chối (cần lý do). */
const PendingExtensionsPanel = ({ onChanged }) => {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [rejecting, setRejecting] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setError('');
    axiosClient.get('/booking-extensions/pending').then((r) => setItems(r.data)).catch(() => setError('Không thể tải yêu cầu gia hạn.'));
  }, []);
  useEffect(load, [load]);

  const approve = async id => {
    setError('');
    setBusy(true);
    try {
      await axiosClient.post(`/booking-extensions/${id}/approve`);
      load();
      onChanged?.();
    } catch (err) {
      setError(err.response?.data?.message || 'Thao tác thất bại.');
    } finally { setBusy(false); }
  };

  if (items.length === 0 && !error) return null;
  return (
    <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 12, padding: 16, marginBottom: 20 }}>
      <strong>Yêu cầu gia hạn chờ duyệt ({items.length})</strong>
      {error && <p role="alert" className="form-error">{error} <button className="link-btn" onClick={load}>Tải lại</button></p>}
      {rejecting && <ReasonModal title="Từ chối gia hạn" subject={`Đơn #${rejecting.BookingId} · ${rejecting.CustomerName}`}
        onClose={() => setRejecting(null)} onConfirm={async Reason => {
          await axiosClient.post(`/booking-extensions/${rejecting.Id}/reject`, { Reason });
          load();
          onChanged?.();
        }} />}
      {items.map((x) => (
        <div key={x.Id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
          <span>#{x.BookingId} {x.CustomerName} - {x.CarName}: {day(x.OldEndDate)} → {day(x.NewEndDate)} (+{x.ExtraDays} ngày, {formatCurrency(x.ExtraAmount)})</span>
          <button disabled={busy} className="btn btn-primary btn-sm" onClick={() => approve(x.Id)}>Duyệt</button>
          <button disabled={busy} className="btn btn-secondary btn-sm" onClick={() => setRejecting(x)}>Từ chối</button>
        </div>
      ))}
    </div>
  );
};

export default PendingExtensionsPanel;
