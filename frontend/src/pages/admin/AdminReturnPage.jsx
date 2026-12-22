import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import axiosClient from '../../api/axiosClient';
import { listAll } from '../../api/listAll';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatLocalDateTime } from '../../utils/utcTime';
import { apiMessage, card } from '../../utils/adminUi';
import HandoverView from '../../components/HandoverView';
import DepositPanel from '../../components/DepositPanel';
import { BookingDetails } from './AdminHandoverPage';

function BookingPicker({ select }) {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const active = await listAll('/bookings', { status: 'DangThue' }, controller.signal);
      setBookings(active.filter(b => (b.Status ?? b.status) === 'DangThue'));
    }
    load().catch(err => {
      if (!controller.signal.aborted) setError(apiMessage(err, 'Không thể tải danh sách đơn đang thuê.'));
    });
    return () => controller.abort();
  }, [attempt]);

  return (
    <section style={card} className="handover-step">
      <h2>Chọn đơn thuê cần trả xe</h2>
      {error ? (
        <div className="handover-actions">
          <p className="form-error" role="alert">{error}</p>
          <button className="btn btn-secondary" type="button" onClick={() => { setError(''); setAttempt(attempt + 1); }}>Tải lại danh sách</button>
        </div>
      ) : !bookings ? <p role="status">Đang tải danh sách đơn đang thuê…</p>
        : !bookings.length ? <p className="text-muted" role="status">Hiện không có đơn đang thuê.</p> : (
          <label>Đơn đang thuê ({bookings.length})
            <select id="bookingSelect" className="form-input" defaultValue="" onChange={e => select(e.target.value)}>
              <option disabled value="">Chọn đơn từ danh sách</option>
              {bookings.map(b => {
                const id = b.Id ?? b.id;
                const end = b.EndDate || b.endDate;
                const due = end && (b.Mode === 2 ? formatLocalDateTime(end) : new Date(end).toLocaleDateString('vi-VN'));
                return <option key={id} value={id}>{[`#${id}`, b.LicensePlate, b.CarName, b.CustomerName, due && `Hạn trả: ${due}`].filter(Boolean).join(' · ')}</option>;
              })}
            </select>
          </label>
        )}
      <form className="handover-lookup" onSubmit={e => { e.preventDefault(); select(e.currentTarget.elements.bookingId.value); }}>
        <label>Nhập mã đơn thuê
          <input className="form-input" name="bookingId" id="bookingIdInput" inputMode="numeric" pattern="[1-9][0-9]*" required title="Mã đơn là số nguyên dương" placeholder="Ví dụ: 12" />
        </label>
        <button type="submit" className="btn btn-secondary">Tra cứu đơn</button>
      </form>
      <p className="text-muted">Bạn cũng có thể nhập mã đơn đã trả xe để xem lại chi phí và quyết toán cọc.</p>
    </section>
  );
}

function ReturnForm({ booking, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const alert = useRef(null);
  const [now] = useState(() => {
    const date = new Date();
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
  });
  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [error]);

  const submit = async e => {
    e.preventDefault();
    if (busy) return;
    const { returnedAt, damageFee, damageNote } = e.currentTarget.elements;
    setBusy(true);
    setError('');
    try {
      const { data } = await axiosClient.post(`/bookings/${booking.Id}/return`, {
        returnedAt: new Date(returnedAt.value).toISOString(),
        damageFee: Number(damageFee.value),
        damageNote: damageNote.value.trim() || null,
      });
      onDone(data);
    } catch (err) {
      setError(apiMessage(err, 'Không thể xử lý trả xe. Vui lòng kiểm tra lại thông tin.'));
      setBusy(false);
    }
  };
  return (
    <section style={card}>
      <h2>Thời điểm trả và chi phí</h2>
      <form onSubmit={submit}>
        <div className="handover-fields">
          <label>Thời điểm trả xe thực tế
            <input id="returnDateInput" className="form-input" type="datetime-local" name="returnedAt" required disabled={busy} defaultValue={now} />
          </label>
          <label>Phí hư hỏng (₫)
            <input id="damageFeeInput" className="form-input" type="number" name="damageFee" min="0" max="1000000000" step="1000" defaultValue="0" disabled={busy} />
          </label>
        </div>
        <label>Ghi chú hư hỏng (nếu có)
          <textarea id="notesTextarea" className="form-input" rows={3} name="damageNote" maxLength={1000} disabled={busy} />
        </label>
        <p className="text-muted">Phí trễ hạn được tính theo thời điểm trả xe thực tế.</p>
        {error && <p ref={alert} role="alert" className="form-error">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Đang xử lý…' : 'Xác nhận trả xe'}</button>
      </form>
    </section>
  );
}

function ReturnBooking({ booking, reset }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const summary = useRef(null);
  useEffect(() => {
    if (booking.Status !== 'DaTraXe') return;
    const controller = new AbortController();
    axiosClient.get(`/bookings/${booking.Id}/return`, { signal: controller.signal })
      .then(({ data }) => setResult(data))
      .catch(err => {
        if (!controller.signal.aborted) setError(apiMessage(err, 'Không thể tải chi phí trả xe.'));
      });
    return () => controller.abort();
  }, [booking]);
  useEffect(() => {
    if (!result) return;
    summary.current.focus({ preventScroll: true });
    summary.current.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [result]);

  if (error) return <p role="alert" className="form-error">{error}</p>;
  if (result) return (
    <>
      <section style={card}>
        <h2 ref={summary} tabIndex={-1} className="handover-success">Đã nhận trả xe · Đơn #{booking.Id}</h2>
        <dl className="handover-facts">
          <div><dt>Tiền thuê</dt><dd>{formatCurrency(result.TotalPrice ?? result.totalPrice)}</dd></div>
          {booking.Mode !== 2 && <div><dt>Số ngày trễ</dt><dd>{result.LateDays ?? result.lateDays ?? '—'}</dd></div>}
          <div><dt>Phí trễ hạn</dt><dd>{formatCurrency(result.LateFee ?? result.lateFee)}</dd></div>
          <div><dt>Phí hư hỏng</dt><dd>{formatCurrency(result.DamageFee ?? result.damageFee)}</dd></div>
          <div><dt>Tổng chi phí</dt><dd>{formatCurrency(result.FinalAmount ?? result.finalAmount)}</dd></div>
        </dl>
      </section>
      <section style={card}>
        <h2>Quyết toán tiền cọc</h2>
        <DepositPanel booking={{ ...booking, Status: 'DaTraXe' }} canManage />
      </section>
      <button type="button" className="btn btn-secondary" onClick={reset}>Tiếp tục trả xe khác</button>
    </>
  );
  if (booking.Status === 'DaTraXe') return <p role="status">Đang tải chi phí trả xe…</p>;
  if (booking.Status !== 'DangThue') return <p role="alert" className="form-error">Chỉ nhận trả xe với đơn đang thuê.</p>;
  return (
    <HandoverView bookingId={booking.Id} type="Nhan">
      <ReturnForm booking={booking} onDone={setResult} />
    </HandoverView>
  );
}

export default function AdminReturnPage() {
  const [params, setParams] = useSearchParams();
  const id = params.get('bookingId');
  const reset = () => setParams({}, { replace: true });
  const heading = useRef(null);
  useEffect(() => {
    heading.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [id]);
  return (
    <div className="handover-page">
      <header ref={heading} className="handover-actions">
        <h1>Trả xe và quyết toán</h1>
        {id && <button className="btn btn-secondary" type="button" onClick={reset}>Chọn đơn khác</button>}
      </header>
      {id ? (
        <BookingDetails key={id} id={id}>
          {booking => <ReturnBooking booking={booking} reset={reset} />}
        </BookingDetails>
      ) : (
        <BookingPicker select={bookingId => setParams({ bookingId }, { replace: true })} />
      )}
    </div>
  );
}
