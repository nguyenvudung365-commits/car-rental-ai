import { useState, useEffect, useCallback } from 'react';
import PriceBreakdown from '../components/PriceBreakdown';
import { formatLocalDateTime } from '../utils/utcTime';
import axiosClient from '../api/axiosClient';
import { formatCurrency } from '../utils/formatCurrency';
import PaymentsModal from '../components/PaymentsModal';
import ExtendBookingModal from '../components/ExtendBookingModal';
import RebookButton from '../components/RebookButton';
import HandoverView from '../components/HandoverView';
import DepositPanel from '../components/DepositPanel';
import CancelBookingModal from '../components/CancelBookingModal';
import ReviewModal from '../components/ReviewModal';
import StarRating from '../components/StarRating';

const STATUS_MAP = {
  ChoXacNhan: { label: 'Chờ duyệt',  className: 'badge badge-pending'   },
  DaXacNhan:  { label: 'Đã duyệt',   className: 'badge badge-confirmed' },
  DangThue:   { label: 'Đang thuê',  className: 'badge badge-confirmed' },
  DaTraXe:    { label: 'Hoàn thành', className: 'badge badge-completed' },
  DaHuy:      { label: 'Đã hủy',     className: 'badge badge-cancelled' },
};

const canPay = (b) => b.Status === 'DaXacNhan' || b.Status === 'DangThue' || b.Status === 'DaTraXe';
// Khách hủy được đơn chưa nhận xe; số tiền hoàn theo chính sách hiển thị trước khi xác nhận.
const canCancel = (b) => b.Status === 'ChoXacNhan' || b.Status === 'DaXacNhan';
const canExtend = (b) => b.Status === 'DaXacNhan' || b.Status === 'DangThue';
const canRebook = (b) => b.Status === 'DaTraXe' || b.Status === 'DaHuy';

const formatDate = (dateStr) => {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? dateStr : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

export default function MyBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [reviews, setReviews] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [paymentBooking, setPaymentBooking] = useState(null);
  const [extendBooking, setExtendBooking] = useState(null);
  const [cancelBooking, setCancelBooking] = useState(null);
  const [reviewBooking, setReviewBooking] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const fetchBookings = useCallback(() => {
    setLoading(true);
    axiosClient.get('/bookings', { params: { PageSize: 200 } })
      .then((res) => setBookings(res.data?.items || res.data || []))
      .catch(() => setError('Không thể tải lịch sử thuê xe'))
      .finally(() => setLoading(false));
    axiosClient.get('/reviews/mine')
      .then((res) => setReviews(Object.fromEntries((res.data || []).map((r) => [r.BookingId, r]))))
      .catch(() => setReviews({}));
  }, []);

  useEffect(() => { fetchBookings(); }, [fetchBookings]);

  if (loading) return <div className="page-container"><div className="loading-spinner"></div></div>;

  const fmtRange = (b) => (b.Mode === 2
    ? `${formatLocalDateTime(b.StartDate)} → ${formatLocalDateTime(b.EndDate)}`
    : `${formatDate(b.StartDate)} → ${formatDate(b.EndDate)}`);

  const shown = bookings.filter((b) => (!statusFilter || b.Status === statusFilter)
    && (!fromDate || String(b.StartDate).slice(0, 10) >= fromDate)
    && (!toDate || String(b.StartDate).slice(0, 10) <= toDate));
  const detail = bookings.find((b) => b.Id === detailId);

  const reviewCell = (b) => {
    if (b.Status !== 'DaTraXe') return null;
    const r = reviews[b.Id];
    return r
      ? <span title={r.Comment || ''}><StarRating value={r.Rating} size={13} label={`Bạn đã đánh giá ${r.Rating} sao`} /></span>
      : <button onClick={() => setReviewBooking(b)} className="btn btn-sm btn-primary">Đánh giá</button>;
  };

  const refundNote = (b) => (b.Status === 'DaHuy' && b.RefundAmount > 0
    ? <div style={{ fontSize: '.8rem', color: '#047857' }}>Hoàn {b.RefundPercent}%: {formatCurrency(b.RefundAmount)}</div>
    : null);

  const actions = (b) => (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      {canCancel(b) && <button onClick={() => setCancelBooking(b)} className="btn btn-sm btn-danger">Hủy đơn</button>}
      {canPay(b) && <button onClick={() => setPaymentBooking(b)} className="btn btn-sm btn-secondary">Thanh toán</button>}
      {reviewCell(b)}
      {canExtend(b) && <button onClick={() => setExtendBooking(b)} className="btn btn-sm btn-secondary">Gia hạn</button>}
      {canRebook(b) && <RebookButton booking={b} />}
      {b.Status !== 'ChoXacNhan' && b.Status !== 'DaHuy' && (
        <button onClick={() => setDetailId(detailId === b.Id ? null : b.Id)} className="btn btn-sm btn-secondary">Bàn giao / cọc</button>
      )}
    </div>
  );

  return (
    <div className="page-container">
      <h1 className="page-title">Lịch sử thuê xe</h1>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Lọc theo trạng thái">
          <option value="">Tất cả trạng thái</option>
          {Object.entries(STATUS_MAP).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} title="Từ ngày nhận xe" aria-label="Từ ngày nhận xe" />
        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} title="Đến ngày nhận xe" aria-label="Đến ngày nhận xe" />
      </div>

      {detail && (
        <div className="admin-card" style={{ marginBottom: 16 }}>
          <strong>Đơn #{detail.Id} - {detail.CarName}</strong>
          <HandoverView bookingId={detail.Id} />
          <DepositPanel booking={detail} />
        </div>
      )}

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {bookings.length === 0 ? (
        <div className="empty-state">
          <h2>Bạn chưa có đơn thuê nào</h2>
          <p className="text-muted">Chọn một chiếc xe và đặt chuyến đầu tiên của bạn.</p>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="table-responsive">
            <table className="table">
              <thead>
                <tr>
                  <th>Xe</th><th>Biển số</th><th>Ngày thuê</th><th>Số ngày</th><th>Tổng giá</th><th>Trạng thái</th><th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((b) => {
                  const st = STATUS_MAP[b.Status] || { label: b.Status, className: 'badge' };
                  return (
                    <tr key={b.Id}>
                      <td>{b.CarName}</td>
                      <td>{b.LicensePlate}</td>
                      <td>{fmtRange(b)}</td>
                      <td>{b.RentalDays} ngày</td>
                      <td>{formatCurrency(b.TotalPrice)}{refundNote(b)}</td>
                      <td><span className={st.className}>{st.label}</span></td>
                      <td>{actions(b)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="mobile-cards">
            {shown.map((b) => {
              const st = STATUS_MAP[b.Status] || { label: b.Status, className: 'badge' };
              return (
                <div key={b.Id} className="admin-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <strong>{b.CarName}</strong>
                    <span className={st.className}>{st.label}</span>
                  </div>
                  <p style={{ color: '#6b7280', margin: '4px 0' }}>Biển số: {b.LicensePlate}</p>
                  <p style={{ margin: '4px 0' }}>{fmtRange(b)} · {b.RentalDays} ngày</p>
                  {b.Charges?.length > 0 ? (
                    <PriceBreakdown rentalAmount={b.TotalPrice - b.Charges.reduce((t, c) => t + c.Amount, 0)} charges={b.Charges} total={b.TotalPrice} />
                  ) : (
                    <p style={{ fontWeight: 600, color: 'var(--primary-color)', margin: '4px 0' }}>{formatCurrency(b.TotalPrice)}</p>
                  )}
                  {refundNote(b)}
                  <div style={{ marginTop: 8 }}>{actions(b)}</div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {extendBooking && <ExtendBookingModal booking={extendBooking} onClose={() => setExtendBooking(null)} onChanged={fetchBookings} />}
      {cancelBooking && <CancelBookingModal booking={cancelBooking} onClose={() => setCancelBooking(null)} onDone={fetchBookings} />}
      {reviewBooking && <ReviewModal booking={reviewBooking} onClose={() => setReviewBooking(null)} onDone={fetchBookings} />}
      {paymentBooking && <PaymentsModal booking={paymentBooking} onClose={() => setPaymentBooking(null)} />}
    </div>
  );
}
