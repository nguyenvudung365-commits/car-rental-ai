import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams, useNavigate } from 'react-router-dom';
import axiosClient from '../../api/axiosClient';
import HandoverView from '../../components/HandoverView';
import DepositPanel from '../../components/DepositPanel';
import { apiMessage, card } from '../../utils/adminUi';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatLocalDateTime } from '../../utils/utcTime';

export function BookingDetails({ id, children }) {
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!/^[1-9]\d*$/.test(id)) {
      setError('Mã đơn phải là số nguyên dương.');
      return;
    }
    const controller = new AbortController();
    axiosClient.get(`/bookings/${id}`, { signal: controller.signal })
      .then(({ data }) => {
        if (!data?.Id) return setError('Không tìm thấy đơn thuê.');
        setBooking(data);
      })
      .catch(err => {
        if (!controller.signal.aborted) setError(apiMessage(err, 'Không thể tải thông tin đơn thuê.'));
      });
    return () => controller.abort();
  }, [id, attempt]);

  if (error) return (
    <div className="handover-actions">
      <p className="form-error" role="alert">{error}</p>
      <button className="btn btn-secondary" type="button" onClick={() => { setError(''); setAttempt(attempt + 1); }}>Thử lại</button>
    </div>
  );
  if (!booking) return <p role="status">Đang tải thông tin đơn thuê…</p>;
  const hourly = booking.Mode === 2;
  const date = value => !value ? '—' : hourly ? formatLocalDateTime(value) : new Date(value).toLocaleDateString('vi-VN');
  return (
    <>
      <section style={card}>
        <h2>Đơn #{booking.Id} · {booking.CustomerName || 'Chưa có tên khách'}</h2>
        <dl className="handover-facts">
          <div><dt>Xe thuê</dt><dd>{booking.CarName || '—'}{booking.LicensePlate && <div>{booking.LicensePlate}</div>}</dd></div>
          <div><dt>Ngày nhận xe</dt><dd>{date(booking.StartDate)}</dd></div>
          <div><dt>Hạn trả</dt><dd>{date(booking.EndDate)}</dd></div>
          <div><dt>{hourly ? 'Tiền thuê' : 'Giá thuê/ngày'}</dt><dd>{formatCurrency(hourly ? booking.TotalPrice : booking.FinalPricePerDay)}</dd></div>
        </dl>
      </section>
      {children(booking)}
    </>
  );
}

function Handover({ booking, type }) {
  const navigate = useNavigate();
  const [deposit, setDeposit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const alert = useRef(null);
  const pickup = type === 'Giao';
  const canPickup = deposit && (deposit.Required <= 0 || deposit.Status === 'DangGiu');

  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [error]);

  const confirmPickup = async () => {
    setError('');
    setBusy(true);
    try {
      await axiosClient.post(`/bookings/${booking.Id}/pickup`);
      navigate(`/admin/bookings?q=%23${booking.Id}`);
    } catch (err) {
      setError(apiMessage(err, 'Không thể giao xe.'));
      setBusy(false);
    }
  };

  if (booking.Status !== (pickup ? 'DaXacNhan' : 'DangThue')) {
    return <p role="alert" className="form-error">{pickup ? 'Chỉ giao xe cho đơn đã xác nhận.' : 'Chỉ nhận xe cho đơn đang thuê.'}</p>;
  }
  return (
    <>
      {pickup && (
        <section id="pickup-deposit" style={card}>
          <h2>Đặt cọc</h2>
          <DepositPanel booking={booking} canManage onLoaded={setDeposit} onChanged={setDeposit} />
        </section>
      )}
      <HandoverView bookingId={booking.Id} type={type}>
        {pickup ? (
          <div className="handover-actions">
            {!canPickup && <a href="#pickup-deposit" className="btn btn-secondary">Kiểm tra và thu cọc trước khi giao xe</a>}
            {error && <p ref={alert} className="form-error" role="alert">{error}</p>}
            <button className="btn btn-primary" type="button" disabled={busy || !canPickup} onClick={confirmPickup}>
              {busy ? 'Đang giao xe…' : 'Xác nhận giao xe'}
            </button>
          </div>
        ) : (
          <Link className="btn btn-primary" to={`/admin/returns?bookingId=${booking.Id}`}>Tiếp tục trả xe và quyết toán</Link>
        )}
      </HandoverView>
    </>
  );
}

export default function AdminHandoverPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const type = params.get('type') === 'nhan' ? 'Nhan' : 'Giao';
  return (
    <div className="handover-page">
      <header className="handover-actions">
        <h1>{type === 'Giao' ? 'Giao xe' : 'Nhận xe'} · Đơn #{id}</h1>
        <Link className="btn btn-secondary" to="/admin/bookings">Danh sách đơn</Link>
      </header>
      <BookingDetails id={id} key={`${id}-${type}`}>
        {booking => <Handover booking={booking} type={type} />}
      </BookingDetails>
    </div>
  );
}
