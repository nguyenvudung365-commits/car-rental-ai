import { useState, useEffect, useMemo, useRef } from 'react';
import { primaryImageOf } from '../utils/imageUrl';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { formatCurrency } from '../utils/formatCurrency';
import { carTypeLabel, normalizeCarStatus } from '../utils/carLabels';
import { parseApiError } from '../utils/validators';
import PriceBreakdown, { useBookingEstimate } from '../components/PriceBreakdown';
import VehicleIllustration from '../components/VehicleIllustration';
import { FiCalendar, FiMapPin, FiCheckCircle } from 'react-icons/fi';
import { parseUtc, formatLocalDateTime, overlapsBooking } from '../utils/utcTime';
import './car-detail.css';

const NOTE_MAX = 500;
const pad = (n) => String(n).padStart(2, '0');
// Ngày cục bộ YYYY-MM-DD (toISOString lệch ngày theo múi giờ UTC).
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const MODE_DAY = 1;
const MODE_HOUR = 2;
const dateParam = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString().slice(0, 10) === value ? value : '';
const toDay = (d) => String(d).slice(0, 10).split('-').reverse().join('/');
const overlapMessage = 'Xe đã có người đặt trong khoảng thời gian này. Hãy chọn ngày khác.';

export default function BookingPage() {
  const { carId } = useParams();
  const [search] = useSearchParams();
  return <BookingForm key={`${carId}?${search}`} carId={carId} search={search} />;
}

function BookingForm({ carId, search }) {
  const navigate = useNavigate();

  const [car, setCar] = useState(null);
  const [failedImage, setFailedImage] = useState('');
  const [startDate, setStartDate] = useState(() => dateParam(search.get('start')));
  const [endDate, setEndDate] = useState(() => dateParam(search.get('end')));
  const [note, setNote] = useState('');
  const [mode, setMode] = useState(MODE_DAY);
  const [startTime, setStartTime] = useState('08:00');
  const [hours, setHours] = useState(4);
  const [withDriver, setWithDriver] = useState(false);
  const [delivery, setDelivery] = useState(false);
  const [returnHome, setReturnHome] = useState(false);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [returnAddress, setReturnAddress] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [branches, setBranches] = useState([]);
  const [returnBranchId, setReturnBranchId] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [attempts, setAttempts] = useState(0);
  const [rejectedField, setRejectedField] = useState('');
  const feedback = useRef(null);
  const [loading, setLoading] = useState(true);
  const [bookingResult, setBookingResult] = useState(null);
  const [bookedRanges, setBookedRanges] = useState(null);
  const [noLongerAvailable, setNoLongerAvailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    axiosClient.get(`/cars/${carId}`, { signal })
      .then(res => setCar(res.data))
      .catch(err => { if (!signal.aborted) setError(err.response?.status === 404 ? 'Không tìm thấy xe.' : 'Không thể tải thông tin xe. Vui lòng thử lại.'); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    axiosClient.get(`/bookings/car/${carId}/booked-ranges`, { signal })
      .then(res => setBookedRanges(res.data || []))
      .catch(() => { if (!signal.aborted) setBookedRanges(false); });
    axiosClient.get('/branches', { signal })
      .then(res => setBranches(res.data || []))
      .catch(() => { if (!signal.aborted) setBranches(null); });
    return () => controller.abort();
  }, [carId]);

  useEffect(() => {
    if (bookingResult || error || noLongerAvailable) feedback.current?.focus();
  }, [bookingResult, error, noLongerAvailable]);

  const hourly = mode === MODE_HOUR;
  const bookable = !noLongerAvailable && normalizeCarStatus(car?.Status ?? car?.status) === 'SanSang';
  const validHours = Number.isInteger(Number(hours)) && hours >= 4 && hours <= 12;
  // Khoảng thời gian gửi lên API: theo ngày dùng ngày thuần, theo giờ dùng ngày giờ + số giờ.
  const pickup = hourly ? Date.parse(`${startDate}T${startTime}`) : NaN;
  const effStart = hourly ? (Number.isFinite(pickup) ? new Date(pickup).toISOString() : '') : startDate;
  const effEnd = hourly
    ? (effStart && validHours ? new Date(pickup + hours * 3600000).toISOString() : '')
    : endDate;
  // API so sánh theo mốc thời gian UTC, kể cả khi lịch theo giờ nằm gọn trong một ngày.
  const overlapRange = overlapsBooking(bookedRanges, effStart, effEnd);

  const validate = () => {
    const errors = {};
    if (!dateParam(startDate)) errors.startDate = 'Vui lòng chọn ngày nhận xe hợp lệ.';
    else if (startDate < todayStr()) errors.startDate = 'Ngày nhận xe không được ở quá khứ.';
    if (hourly) {
      if (!startTime) errors.startTime = 'Vui lòng chọn giờ nhận xe.';
      else if (!errors.startDate && pickup < Date.now() + 2 * 3600000) errors.startTime = 'Thuê theo giờ phải đặt trước ít nhất 2 giờ.';
      if (!validHours) errors.hours = 'Vui lòng nhập số giờ nguyên từ 4 đến 12.';
    } else if (!dateParam(endDate)) errors.endDate = 'Vui lòng chọn ngày trả xe hợp lệ.';
    else if (startDate && endDate <= startDate) errors.endDate = 'Ngày trả xe phải sau ngày nhận xe.';
    if (!Object.keys(errors).length && overlapRange) errors.startDate = overlapMessage;
    if (delivery && !deliveryAddress.trim()) errors.deliveryAddress = 'Vui lòng nhập địa chỉ giao xe.';
    if (returnHome && !returnAddress.trim()) errors.returnAddress = 'Vui lòng nhập địa chỉ nhận xe.';
    if (note.length > NOTE_MAX) errors.note = `Ghi chú tối đa ${NOTE_MAX} ký tự.`;
    return errors;
  };
  const fieldErrors = validate();
  const canEstimate = !!car && bookedRanges !== null && !rejectedField && !bookingResult
    && !Object.keys(fieldErrors).some(key => key !== 'note');
  const request = useMemo(() => canEstimate ? {
    carId: Number(carId), startDate: effStart, endDate: effEnd, mode, withDriver,
    couponCode: couponCode.trim() || undefined,
    deliveryAddress: delivery ? deliveryAddress.trim() : undefined,
    returnAddress: returnHome ? returnAddress.trim() : undefined,
    returnBranchId: returnBranchId ? Number(returnBranchId) : undefined,
  } : null, [canEstimate, carId, effStart, effEnd, mode, withDriver, couponCode, delivery, deliveryAddress, returnHome, returnAddress, returnBranchId]);
  const { estimate, estimating, estimateError, retry } = useBookingEstimate(request);
  if (estimateError?.code?.startsWith('COUPON_')) fieldErrors.couponCode = estimateError.message || 'Mã giảm giá không hợp lệ.';
  if (rejectedField) fieldErrors[rejectedField] = error;
  const firstError = Object.values(fieldErrors)[0];
  const showError = (id) => {
    if (!attempts && ((id === 'startDate' && !startDate) || (id === 'endDate' && !endDate))) return false;
    return !!fieldErrors[id];
  };
  const fieldProps = (id) => ({
    id,
    'aria-invalid': showError(id),
    'aria-describedby': showError(id) ? `${id}-error` : undefined,
  });
  const fieldMessage = (id) => showError(id) && <span className="field-error" id={`${id}-error`} role="alert">{fieldErrors[id]}</span>;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || estimating) return;
    // Kiểm tra lại mốc đặt trước 2 giờ nếu khách để trang mở lâu.
    setAttempts(n => n + 1);
    const firstInvalid = Object.keys(validate())[0] || Object.keys(fieldErrors)[0];
    if (firstInvalid) {
      e.currentTarget.elements.namedItem(firstInvalid)?.focus();
      return;
    }
    if (!estimate || !bookable) return;

    setSubmitting(true);
    setError('');

    try {
      const response = await axiosClient.post('/bookings', {
        ...request,
        note: note || undefined,
      });
      setBookingResult(response.data);
    } catch (err) {
      const { code, message } = parseApiError(err);
      if (code === 'BOOKING_OVERLAP') {
        setRejectedField('startDate');
        setError(overlapMessage);
      } else if (code?.startsWith('COUPON_')) {
        setRejectedField('couponCode');
        setError(message || 'Mã giảm giá không dùng được.');
      } else if (code === 'CUSTOMER_BLOCKED') {
        setError('Tài khoản của bạn hiện không thể đặt xe. Vui lòng liên hệ cửa hàng.');
      } else if (code === 'CAR_NOT_AVAILABLE') {
        setNoLongerAvailable(true);
      } else if (err.response?.status === 401) {
        setError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      } else {
        setError(message || 'Đặt xe thất bại, vui lòng thử lại');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="page-container cd-center" role="status"><div className="loading-spinner" />Đang tải thông tin xe...</div>;
  if (!car) return (
    <div className="page-container cd-center">
      <p role="alert">{error || 'Không tìm thấy xe.'}</p>
      <Link className="btn btn-primary" to="/cars">Quay lại danh sách xe</Link>
    </div>
  );

  if (bookingResult) {
    return (
      <div className="page-container booking-receipt">
        <h1 className="page-title" ref={feedback} tabIndex={-1}><FiCheckCircle aria-hidden="true" /> Đặt xe thành công</h1>
        <div style={{ maxWidth: 500, background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 12, padding: 24 }}>
          <p style={{ fontSize: 18, fontWeight: 600, color: '#15803d' }}>Đơn #{bookingResult.Id} đã được tạo</p>
          <p style={{ color: '#374151', marginTop: 8 }}>{bookingResult.CarName} · {bookingResult.LicensePlate}</p>
          <p style={{ marginTop: 4 }}>{bookingResult.Mode === MODE_HOUR ? `${formatLocalDateTime(bookingResult.StartDate)} → ${formatLocalDateTime(bookingResult.EndDate)}` : `${toDay(bookingResult.StartDate)} → ${toDay(bookingResult.EndDate)}`} ({bookingResult.Mode === MODE_HOUR ? 'thuê theo giờ' : `${bookingResult.RentalDays} ngày`})</p>
          <div style={{ marginTop: 16, borderTop: '1px solid #bbf7d0', paddingTop: 16 }}>
            {bookingResult.Mode !== MODE_HOUR && bookingResult.PredictedPricePerDay != null && !bookingResult.IsFallback && (
              <div className="booking-rate">
                <span>Giá AI gợi ý/ngày:</span>
                <span style={{ color: 'var(--brand-700)', fontWeight: 700 }}>{formatCurrency(bookingResult.PredictedPricePerDay)}</span>
              </div>
            )}
            {bookingResult.Mode !== MODE_HOUR && <div className="booking-rate">
              <span>Giá áp dụng/ngày:</span>
              <span style={{ fontWeight: 700, color: 'var(--brand-900)' }}>{formatCurrency(bookingResult.FinalPricePerDay)}</span>
            </div>}
            <div style={{ marginTop: 8 }}>
              <PriceBreakdown
                rentalAmount={bookingResult.TotalPrice - (bookingResult.Charges || []).reduce((a, c) => a + c.Amount, 0)}
                charges={bookingResult.Charges}
                total={bookingResult.TotalPrice}
              />
            </div>
            {bookingResult.IsFallback && (
              <p style={{ marginTop: 8, fontSize: 13, color: '#92400e', background: '#fef3c7', padding: '6px 10px', borderRadius: 6 }}>
                AI tạm thời không khả dụng. Đơn đã dùng giá áp dụng ở trên.
              </p>
            )}
          </div>
          <button className="btn btn-primary" style={{ marginTop: 20, width: '100%' }} onClick={() => navigate('/my-bookings')}>
            Xem lịch sử thuê xe
          </button>
        </div>
      </div>
    );
  }

  const image = primaryImageOf(car);
  const dailyPrice = car.BasePricePerDay ?? car.basePricePerDay;
  const hourlyPrice = car.PricePerHour ?? car.pricePerHour;
  const totalDays = !hourly && request ? (Date.parse(endDate) - Date.parse(startDate)) / 86400000 : 0;
  const minEndDate = dateParam(startDate) && startDate >= todayStr() && startDate < '9999-12-31'
    ? new Date(Date.parse(startDate) + 86400000).toISOString().slice(0, 10) : todayStr();
  const resetFeedback = (e) => {
    if (rejectedField === 'startDate' && !['mode', 'startDate', 'endDate', 'startTime', 'hours'].includes(e.target.id)) return;
    if (rejectedField === 'couponCode' && e.target.id === 'note') return;
    setError('');
    setRejectedField('');
  };
  return (
    <div className="page-container">
      <h1 className="page-title">Đặt xe</h1>
      {!bookable && <p className="alert alert-info" ref={feedback} tabIndex={-1} role="alert">Xe chưa sẵn sàng cho thuê. <Link to="/cars?status=SanSang">Chọn xe khác</Link></p>}

      <form onSubmit={handleSubmit} onChange={resetFeedback} noValidate className="checkout">
      <div className="booking-summary">
        <div className="booking-car-info">
          {image && image !== failedImage ? (
            <img src={image} onError={() => setFailedImage(image)} alt={`${car.Brand || car.brand} ${car.Model || car.model}`} />
          ) : (
            <figure>
              <VehicleIllustration type={car.CarType ?? car.carType} variant={carId} />
              <figcaption>Minh họa</figcaption>
            </figure>
          )}
          <div>
            <h2 style={{ margin: 0 }}>{car.Brand || car.brand} {car.Model || car.model}</h2>
            <p style={{ color: '#6b7280', margin: '4px 0' }}>{carTypeLabel(car.CarType ?? car.carType)} · {car.LicensePlate || car.licensePlate}</p>
            <strong className="price-value">{hourly ? `${formatCurrency(hourlyPrice)}/giờ` : `${formatCurrency(dailyPrice)}/ngày`}</strong>
          </div>
        </div>
      </div>

      <fieldset className="checkout-fields" disabled={submitting} aria-label="Thông tin đặt xe">
        <h2><FiCalendar aria-hidden="true" /> Thời gian thuê</h2>
        <div className="form-group">
          <label className="form-label" htmlFor="mode">Hình thức thuê</label>
          <select id="mode" className="form-input" value={mode} onChange={(e) => setMode(Number(e.target.value))}>
            <option value={MODE_DAY}>Theo ngày</option>
            <option value={MODE_HOUR} disabled={!hourlyPrice}>{hourlyPrice ? 'Theo giờ (4 đến 12 giờ)' : 'Xe không hỗ trợ thuê theo giờ'}</option>
          </select>
        </div>
        <div className="checkout-dates">
          <div className="form-group">
            <label className="form-label" htmlFor="startDate">Ngày nhận xe</label>
            <input {...fieldProps('startDate')} type="date" className="form-input" value={startDate}
              onChange={(e) => setStartDate(e.target.value)} min={todayStr()} max="9999-12-31" required />
            {fieldMessage('startDate')}
          </div>
          {hourly ? (
            <div className="checkout-hours">
              <div className="form-group">
                <label className="form-label" htmlFor="startTime">Giờ nhận xe</label>
                <input {...fieldProps('startTime')} type="time" className="form-input" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
                {fieldMessage('startTime')}
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="hours">Số giờ thuê</label>
                <input {...fieldProps('hours')} type="number" className="form-input" min={4} max={12} value={hours} onChange={(e) => setHours(e.target.value)} required />
                {fieldMessage('hours')}
              </div>
            </div>
          ) : (
          <div className="form-group">
            <label className="form-label" htmlFor="endDate">Ngày trả xe</label>
            <input {...fieldProps('endDate')} type="date" className="form-input" value={endDate}
              onChange={(e) => setEndDate(e.target.value)} min={minEndDate} max="9999-12-31" required />
            {fieldMessage('endDate')}
          </div>
          )}
        </div>

        {hourly && effEnd && <p className="text-muted">Trả xe lúc {formatLocalDateTime(effEnd)}</p>}
        {bookedRanges === false && <p role="status" className="text-muted">Không tải được lịch thuê. Hệ thống sẽ kiểm tra lại khi đặt xe.</p>}
        <h2><FiMapPin aria-hidden="true" /> Giao nhận và dịch vụ</h2>
        <div className="checkout-options">
          <label><input type="checkbox" checked={withDriver} onChange={(e) => setWithDriver(e.target.checked)} /> Thuê kèm tài xế</label>
          <label><input type="checkbox" checked={delivery} onChange={(e) => setDelivery(e.target.checked)} /> Giao xe tận nơi (có phí)</label>
          {delivery && (
            <>
              <label>Địa chỉ giao xe<input {...fieldProps('deliveryAddress')} className="form-input" required maxLength={300} value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} /></label>
              {fieldMessage('deliveryAddress')}
            </>
          )}
          <label><input type="checkbox" checked={returnHome} onChange={(e) => setReturnHome(e.target.checked)} /> Nhận lại xe tận nơi (có phí)</label>
          {returnHome && (
            <>
              <label>Địa chỉ nhận xe<input {...fieldProps('returnAddress')} className="form-input" required maxLength={300} value={returnAddress} onChange={(e) => setReturnAddress(e.target.value)} /></label>
              {fieldMessage('returnAddress')}
            </>
          )}
          {branches === null && <p role="status" className="text-muted">Không tải được danh sách chi nhánh. Mặc định trả xe tại chi nhánh nhận xe.</p>}
          {branches?.length > 1 && (
            <label>Trả xe tại chi nhánh
              <select className="form-input" value={returnBranchId} onChange={(e) => setReturnBranchId(e.target.value)}>
                <option value="">Cùng chi nhánh nhận xe</option>
                {branches.map(b => <option key={b.Id} value={b.Id}>{b.Name}</option>)}
              </select>
            </label>
          )}
          <label>Mã giảm giá
            <input {...fieldProps('couponCode')} className="form-input" maxLength={40} value={couponCode} onChange={(e) => setCouponCode(e.target.value.toUpperCase())} placeholder="Nhập mã nếu có" />
          </label>
          {fieldMessage('couponCode')}
          {request?.couponCode && estimate?.Charges?.some(c => c.Amount < 0) && (
            <span role="status" style={{ fontSize: 13, color: 'var(--success-hover)' }}>Đã áp dụng mã giảm giá.</span>
          )}
        </div>

        <div className="form-group mt-4">
          <label className="form-label" htmlFor="note">Ghi chú</label>
          <textarea {...fieldProps('note')} className="form-input" value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Yêu cầu thêm..." />
          <span style={{ fontSize: 12, color: '#6b7280', alignSelf: 'flex-end' }}>{note.length}/{NOTE_MAX}</span>
          {fieldMessage('note')}
        </div>

        {bookedRanges?.length > 0 && (
          <div style={{ marginTop: 8, maxWidth: 500, fontSize: 13, color: '#92400e', background: '#fef3c7', padding: '8px 12px', borderRadius: 6 }}>
            Xe đã được đặt trong: {bookedRanges.map(r => (r.EndDate && parseUtc(r.EndDate) - parseUtc(r.StartDate) < 86400000 ? `${formatLocalDateTime(r.StartDate)} → ${formatLocalDateTime(r.EndDate)}` : `${toDay(r.StartDate)} → ${toDay(r.EndDate)}`)).join('; ')}
          </div>
        )}

      </fieldset>
      <aside className="checkout-total" aria-label="Xác nhận đặt xe">
        <div role="status" aria-atomic="true">
          {bookedRanges === null && <p>Đang kiểm tra lịch thuê...</p>}
          {estimating && <p>Đang tính giá...</p>}
          {estimateError && !fieldErrors.couponCode && (
            <p className="form-error">{estimateError.message || 'Không lấy được báo giá. Vui lòng thử lại.'}</p>
          )}
          {estimate && (
            <div className="price-compare">
              <p style={{ fontWeight: 600 }}>Chi phí dự kiến ({hourly ? `${Number(hours)} giờ` : `${totalDays} ngày`})</p>
              {!hourly && (
                <>
                  <div className="booking-rate">
                    <span>Giá niêm yết:</span>
                    <span>{formatCurrency(dailyPrice * totalDays)}</span>
                  </div>
                  {estimate.PredictedPricePerDay != null && !estimate.IsFallback && (
                    <div className="booking-rate">
                      <span>Giá AI gợi ý/ngày:</span>
                      <span>{formatCurrency(estimate.PredictedPricePerDay)}</span>
                    </div>
                  )}
                  <div className="estimate-price">
                    <span>{estimate.IsFallback ? 'Giá áp dụng/ngày (AI không khả dụng):' : 'Giá dự kiến/ngày:'}</span>
                    <strong>{formatCurrency(estimate.FinalPricePerDay)}</strong>
                  </div>
                </>
              )}
              <PriceBreakdown rentalAmount={estimate.RentalAmount} charges={estimate.Charges} total={estimate.TotalPrice} />
              <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>Giá cuối cùng được chốt khi bạn xác nhận đặt xe.</p>
            </div>
          )}
          {submitting && <p>Đang gửi yêu cầu đặt xe...</p>}
        </div>
        {estimateError && !fieldErrors.couponCode && (
          <button type="button" className="btn btn-secondary w-full" onClick={retry}>Thử lại báo giá</button>
        )}
        {error ? <p className="form-error" ref={feedback} tabIndex={-1} role="alert">{error}</p>
          : firstError && <p className="text-muted" id="checkout-hint">{firstError}</p>}
        <button type="submit" className="btn btn-primary w-full" aria-describedby={firstError && !error ? 'checkout-hint' : undefined}
          disabled={!bookable || submitting || estimating || !estimate || !!firstError}>
          {submitting ? 'Đang xử lý...' : 'Xác nhận đặt xe'}
        </button>
      </aside>
      </form>
    </div>
  );
}
