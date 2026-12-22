import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import Modal from '../components/Modal';
import PriceBreakdown from '../components/PriceBreakdown';
import { formatLocalDateTime, parseUtc } from '../utils/utcTime';
import axiosClient from '../api/axiosClient';
import { listMyBookings } from '../api/listAll';
import useAuth from '../auth/AuthContext';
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
  const { user } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [reviews, setReviews] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [paymentBooking, setPaymentBooking] = useState(null);
  const [extendBooking, setExtendBooking] = useState(null);
  const [cancelBooking, setCancelBooking] = useState(null);
  const [reviewBooking, setReviewBooking] = useState(null);
  const [detail, setDetail] = useState(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const fetchBookings = useCallback(async () => {
    setError('');
    setLoading(true);
    axiosClient.get('/reviews/mine')
      .then((res) => setReviews(Object.fromEntries((res.data || []).map((r) => [r.BookingId, r]))))
      .catch(() => setReviews(false));
    try {
      setBookings(await listMyBookings(user.role));
    } catch {
      setError('Không thể tải lịch sử thuê xe');
    } finally {
      setLoading(false);
    }
  }, [user.role]);

  useEffect(() => { fetchBookings(); }, [fetchBookings]);

  const fmtRange = (b) => (b.Mode === 2
    ? `${formatLocalDateTime(b.StartDate)} → ${formatLocalDateTime(b.EndDate)}`
    : `${formatDate(b.StartDate)} → ${formatDate(b.EndDate)}`);

  const shown = bookings.filter((b) => {
    const date = b.Mode === 2 ? dayjs(parseUtc(b.StartDate)).format('YYYY-MM-DD') : b.StartDate.slice(0, 10);
    return (!statusFilter || b.Status === statusFilter) && (!fromDate || date >= fromDate) && (!toDate || date <= toDate);
  });
  const duration = b => b.Mode === 2 ? 'Theo giờ' : `${b.RentalDays} ngày`;

  const reviewCell = (b) => {
    if (b.Status !== 'DaTraXe' || !reviews) return null;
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
        <button type="button" aria-haspopup="dialog" onClick={() => setDetail(b)} className="btn btn-sm btn-secondary">Bàn giao / cọc</button>
      )}
    </div>
  );

  return (
    <div className="page-container">
      <h1 className="page-title">Lịch sử thuê xe</h1>
      {reviews === false && <p className="alert alert-error" role="alert">Không tải được đánh giá. <button className="link-btn" onClick={fetchBookings}>Thử lại</button></p>}

      <div className="history-filters">
        <label>Trạng thái
        <select className="form-input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Lọc theo trạng thái">
          <option value="">Tất cả trạng thái</option>
          {Object.entries(STATUS_MAP).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        </label>
        <label>Nhận xe từ ngày<input className="form-input" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} aria-label="Từ ngày nhận xe" /></label>
        <label>Đến ngày<input className="form-input" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} aria-label="Đến ngày nhận xe" /></label>
      </div>

      {error ? (
        <div className="alert alert-error" role="alert">{error}. <button className="link-btn" onClick={fetchBookings}>Thử lại</button></div>
      ) : loading && !bookings.length ? (
        <p role="status">Đang tải lịch sử thuê xe…</p>
      ) : bookings.length === 0 ? (
        <div className="empty-state">
          <h2>Bạn chưa có đơn thuê nào</h2>
          <p className="text-muted">Chọn một chiếc xe và đặt chuyến đầu tiên của bạn.</p>
          <Link className="btn btn-primary" to="/cars">Xem danh sách xe</Link>
        </div>
      ) : shown.length === 0 ? (
        <div className="empty-state" role="status">
          <h2>{toDate && fromDate > toDate ? 'Ngày kết thúc phải từ ngày bắt đầu trở đi' : 'Không có đơn phù hợp với bộ lọc'}</h2>
          <button className="btn btn-secondary" onClick={() => { setStatusFilter(''); setFromDate(''); setToDate(''); }}>Xóa bộ lọc</button>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="table-responsive">
            <table className="table">
              <thead>
                <tr>
                  <th>Đơn / Xe</th><th>Biển số</th><th>Ngày thuê</th><th>Thời lượng</th><th>Tổng giá</th><th>Trạng thái</th><th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((b) => {
                  const st = STATUS_MAP[b.Status] || { label: b.Status, className: 'badge' };
                  return (
                    <tr key={b.Id}>
                      <td><strong>#{b.Id}</strong><br />{b.CarName}</td>
                      <td>{b.LicensePlate}</td>
                      <td>{fmtRange(b)}</td>
                      <td>{duration(b)}</td>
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
                    <strong>#{b.Id} · {b.CarName}</strong>
                    <span className={st.className}>{st.label}</span>
                  </div>
                  <p style={{ color: '#6b7280', margin: '4px 0' }}>Biển số: {b.LicensePlate}</p>
                  <p style={{ margin: '4px 0' }}>{fmtRange(b)} · {duration(b)}</p>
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

      {detail && (
        <Modal title={`Bàn giao và tiền cọc · Đơn #${detail.Id}`} className="handover-dialog" onClose={() => setDetail(null)}>
            <p className="sub">{detail.CarName} · {detail.LicensePlate}</p>
            <HandoverView bookingId={detail.Id} />
            <section className="refund-box" aria-label="Tiền cọc">
              <DepositPanel booking={detail} />
            </section>
            <div className="cx-modal-actions">
              <button className="btn btn-secondary" onClick={() => setDetail(null)}>Đóng</button>
            </div>
        </Modal>
      )}
      {extendBooking && <ExtendBookingModal booking={extendBooking} onClose={() => setExtendBooking(null)} onChanged={fetchBookings} />}
      {cancelBooking && <CancelBookingModal booking={cancelBooking} onClose={() => setCancelBooking(null)} onDone={fetchBookings} />}
      {reviewBooking && <ReviewModal booking={reviewBooking} onClose={() => setReviewBooking(null)} onDone={fetchBookings} />}
      {paymentBooking && <PaymentsModal booking={paymentBooking} onClose={() => setPaymentBooking(null)} />}
    </div>
  );
}
