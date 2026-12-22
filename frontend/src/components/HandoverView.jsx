import React, { useEffect, useRef, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { apiMessage, card } from '../utils/adminUi';
import HandoverForm from './HandoverForm';
import HandoverPhoto from './HandoverPhoto';
import '../styles/handover.css';

const LABEL = { 1: 'Biên bản giao xe', 2: 'Biên bản nhận xe' };

function Record({ item }) {
  return (
    <div className="handover-record">
      <strong>{LABEL[item.Type] || 'Biên bản bàn giao'}</strong>
      <p>Số km: {item.Odometer?.toLocaleString('vi-VN') ?? '—'} · Nhiên liệu: {item.FuelLevel == null ? '—' : `${item.FuelLevel}%`}</p>
      {item.ConditionNote && <p>Ghi chú: {item.ConditionNote}</p>}
      {item.Photos?.length > 0 && (
        <div className="handover-actions">
          {item.Photos.map(photo => <HandoverPhoto key={photo.Id} id={photo.Id} />)}
        </div>
      )}
    </div>
  );
}

// Chỉ trang nhân viên truyền type. Mỗi đơn chỉ được lập một biên bản cho mỗi loại.
function Handovers({ bookingId, type, children }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState(null);
  const notice = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    axiosClient.get(`/bookings/${bookingId}/handovers`, { signal: controller.signal })
      .then(({ data }) => setItems(data || []))
      .catch(err => {
        if (!controller.signal.aborted) setError(apiMessage(err, 'Không thể tải biên bản bàn giao.'));
      });
    return () => controller.abort();
  }, [bookingId, attempt]);

  useEffect(() => {
    if (!saved) return;
    notice.current.focus({ preventScroll: true });
    notice.current.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [saved]);

  if (error) return (
    <div className="handover-actions">
      <p role="alert" className="form-error">{error}</p>
      <button className="btn btn-secondary" type="button" onClick={() => { setError(''); setAttempt(attempt + 1); }}>Tải lại biên bản</button>
    </div>
  );
  if (!items) return <p role="status">Đang tải biên bản…</p>;
  if (!type) return items.length
    ? items.map(item => <Record key={item.Id} item={item} />)
    : <p className="text-muted">Chưa có biên bản bàn giao.</p>;

  const code = type === 'Giao' ? 1 : 2;
  const record = saved || items.find(item => item.Type === code);
  const initialKm = items.find(item => item.Type === 1)?.Odometer;
  return (
    <>
      <section style={card} className="handover-step">
        {record ? (
          <>
            <p ref={notice} tabIndex={-1} role="status" className="handover-success">Đã lưu {LABEL[code].toLowerCase()} · Đơn #{bookingId}</p>
            <Record item={record} />
          </>
        ) : (
          <>
            <h2>{LABEL[code]}</h2>
            {code === 2 && initialKm != null && <p className="text-muted">Số km lúc giao: {initialKm.toLocaleString('vi-VN')}</p>}
            <HandoverForm bookingId={bookingId} type={type} onDone={setSaved} />
          </>
        )}
      </section>
      {record && children}
    </>
  );
}

export default function HandoverView(props) {
  return <Handovers key={`${props.bookingId}-${props.type}`} {...props} />;
}
