import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  FiUsers, FiSettings, FiDroplet, FiCalendar, FiTag, FiShield, FiChevronRight, FiAlertTriangle, FiZap, FiClock,
} from 'react-icons/fi';
import { FaStar } from 'react-icons/fa';
import axiosClient from '../api/axiosClient';
import ImageGallery from '../components/ImageGallery';
import CarCard from '../components/CarCard';
import CarReviews from '../components/CarReviews';
import FavoriteButton from '../components/FavoriteButton';
import { formatCurrency } from '../utils/formatCurrency';
import { carTypeLabel, carStatusLabel, normalizeCarStatus, transmissionLabel, fuelLabel } from '../utils/carLabels';
import useAuth from '../auth/AuthContext';
import './car-detail.css';

// Ngày theo giờ máy khách (toISOString là UTC, lệch ngày ở múi giờ +7).
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() + n); return iso(d); };

/**
 * Trang chi tiết xe (thiết kế đồng bộ trang chủ): ảnh, thông số, báo giá nhanh theo ngày (giá AI theo mùa/nhu cầu),
 * đánh giá của khách, xe tương tự, nút yêu thích.
 */
const CarDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();

  const [car, setCar] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [similar, setSimilar] = useState([]);

  const tomorrow = addDays(iso(new Date()), 1);
  const [start, setStart] = useState(tomorrow);
  const [end, setEnd] = useState(addDays(tomorrow, 2));
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState('');
  const [quoting, setQuoting] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setError(null);
    axiosClient.get(`/cars/${id}`)
      .then((res) => setCar(res.data))
      .catch((err) => setError(err.response?.status === 404
        ? 'Không tìm thấy thông tin xe yêu cầu.'
        : 'Đã xảy ra lỗi khi tải dữ liệu xe. Vui lòng thử lại sau.'))
      .finally(() => setLoading(false));
    axiosClient.get(`/cars/${id}/similar`, { params: { take: 4 } })
      .then((res) => setSimilar(res.data || []))
      .catch(() => setSimilar([]));
    window.scrollTo({ top: 0 });
  }, [id]);

  // Báo giá nhanh (API yêu cầu đăng nhập): giá AI theo mùa vụ và nhu cầu thực tế
  useEffect(() => {
    if (!isAuthenticated || !car || !start || !end || end <= start) { setQuote(null); return undefined; }
    const timer = setTimeout(() => {
      setQuoting(true);
      setQuoteError('');
      axiosClient.post('/bookings/estimate', { carId: Number(id), startDate: start, endDate: end })
        .then((res) => setQuote(res.data))
        .catch((err) => { setQuote(null); setQuoteError(err.response?.data?.message || 'Không lấy được báo giá.'); })
        .finally(() => setQuoting(false));
    }, 350);
    return () => clearTimeout(timer);
  }, [isAuthenticated, car, id, start, end]);

  const book = () => {
    if (!isAuthenticated) { navigate('/login', { state: { from: location } }); return; }
    navigate(`/booking/${id}?start=${start}&end=${end}`);
  };

  if (loading) {
    return <div className="page-container cd-center"><div className="loading-spinner" /><p className="text-muted">Đang tải thông tin xe...</p></div>;
  }

  if (error || !car) {
    return (
      <div className="page-container cd-center">
        <FiAlertTriangle size={40} aria-hidden="true" className="cd-warn" />
        <h1 className="cd-error-title">{error || 'Không tìm thấy thông tin xe'}</h1>
        <p className="text-muted">Xe có thể đã ngừng cho thuê hoặc đường dẫn không chính xác.</p>
        <Link to="/cars" className="btn btn-primary">Quay lại danh sách xe</Link>
      </div>
    );
  }

  const status = normalizeCarStatus(car.Status);
  const bookable = status === 'SanSang' || status === 'DangThue';
  const specs = [
    { icon: FiUsers, label: 'Số chỗ', value: car.Seats ? `${car.Seats} chỗ` : '—' },
    { icon: FiSettings, label: 'Hộp số', value: transmissionLabel(car.Transmission) },
    { icon: FiDroplet, label: 'Nhiên liệu', value: fuelLabel(car.FuelType) },
    { icon: FiCalendar, label: 'Năm sản xuất', value: car.ManufactureYear ?? '—' },
    { icon: FiTag, label: 'Phân khúc', value: carTypeLabel(car.CarType) },
    { icon: FiShield, label: 'Tiền cọc', value: car.SecurityDeposit > 0 ? formatCurrency(car.SecurityDeposit) : 'Không cần cọc' },
  ];
  const aiDiff = quote && !quote.IsFallback ? quote.FinalPricePerDay - quote.BasePricePerDay : 0;

  return (
    <div className="car-detail">
      <div className="cd-hero">
        <div className="cd-wrap">
          <nav className="cd-breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Trang chủ</Link> <FiChevronRight aria-hidden="true" />
            <Link to="/cars">Danh sách xe</Link> <FiChevronRight aria-hidden="true" />
            <span aria-current="page">{car.Brand} {car.Model}</span>
          </nav>
          <div className="cd-title-row">
            <div>
              <p className="cd-eyebrow">{carTypeLabel(car.CarType)} · Biển số {car.LicensePlate}</p>
              <h1>{car.Brand} {car.Model}</h1>
              <div className="cd-meta">
                {car.ReviewCount > 0 ? (
                  <a href="#danh-gia" className="cd-rating"><FaStar aria-hidden="true" /> {Number(car.AverageRating).toFixed(1)} <span>· {car.ReviewCount} đánh giá</span></a>
                ) : <span className="cd-rating muted">Chưa có đánh giá</span>}
                <span className={`cd-status st-${status}`}>{carStatusLabel(status)}</span>
              </div>
            </div>
            <FavoriteButton carId={car.Id} withLabel className="cd-fav" />
          </div>
        </div>
      </div>

      <div className="cd-wrap cd-grid">
        <div className="cd-main">
          <div className="cd-card cd-gallery"><ImageGallery images={car.Images || []} /></div>

          <section className="cd-card" aria-labelledby="h-specs">
            <h2 id="h-specs">Thông số</h2>
            <ul className="cd-specs">
              {specs.map((s) => (
                <li key={s.label}>
                  <span className="cd-spec-icon"><s.icon aria-hidden="true" /></span>
                  <span><small>{s.label}</small><strong>{s.value}</strong></span>
                </li>
              ))}
            </ul>
          </section>

          {car.Description && (
            <section className="cd-card" aria-labelledby="h-desc">
              <h2 id="h-desc">Mô tả</h2>
              <p className="cd-desc">{car.Description}</p>
            </section>
          )}

          <section className="cd-card" aria-labelledby="h-policy">
            <h2 id="h-policy">Chính sách hủy chuyến</h2>
            <ul className="cd-policy">
              <li><strong>Hoàn 100%</strong> khi hủy trước giờ nhận xe từ 7 ngày, hoặc đơn chưa được xác nhận.</li>
              <li><strong>Hoàn 70%</strong> khi hủy trước 3 đến dưới 7 ngày.</li>
              <li><strong>Hoàn 50%</strong> khi hủy trước 24 giờ đến dưới 3 ngày.</li>
              <li><strong>Không hoàn tiền thuê</strong> khi hủy dưới 24 giờ.</li>
            </ul>
          </section>

          <section className="cd-card" id="danh-gia" aria-labelledby="h-reviews">
            <h2 id="h-reviews">Đánh giá từ khách thuê</h2>
            <CarReviews carId={car.Id} />
          </section>
        </div>

        <aside className="cd-side">
          <div className="cd-card cd-booking">
            <div className="cd-price">
              <strong>{formatCurrency(car.BasePricePerDay)}</strong><span>/ngày</span>
            </div>
            <p className="cd-price-note">Giá niêm yết. Giá chốt được AI điều chỉnh theo mùa và nhu cầu.</p>

            <div className="cd-dates">
              <label>
                <span>Nhận xe</span>
                <input type="date" value={start} min={iso(new Date())}
                  onChange={(e) => { setStart(e.target.value); if (end <= e.target.value) setEnd(addDays(e.target.value, 1)); }} />
              </label>
              <label>
                <span>Trả xe</span>
                <input type="date" value={end} min={addDays(start, 1)} onChange={(e) => setEnd(e.target.value)} />
              </label>
            </div>

            {isAuthenticated ? (
              <div className="cd-quote" aria-live="polite">
                {quoting && <p className="text-muted">Đang tính giá...</p>}
                {!quoting && quoteError && <p className="cd-quote-error">{quoteError}</p>}
                {!quoting && quote && (
                  <>
                    <div className="row"><span>Giá chốt / ngày</span><strong>{formatCurrency(quote.FinalPricePerDay)}</strong></div>
                    {aiDiff !== 0 && (
                      <div className={`cd-ai-chip ${aiDiff > 0 ? 'up' : 'down'}`}>
                        <FiZap aria-hidden="true" /> AI {aiDiff > 0 ? 'tăng' : 'giảm'} {formatCurrency(Math.abs(aiDiff))}/ngày theo mùa và nhu cầu
                      </div>
                    )}
                    {quote.IsFallback && <div className="cd-ai-chip"><FiClock aria-hidden="true" /> Đang dùng giá niêm yết</div>}
                    <div className="row"><span>{quote.RentalDays} ngày thuê</span><span>{formatCurrency(quote.RentalAmount || quote.FinalPricePerDay * quote.RentalDays)}</span></div>
                    {(quote.Charges || []).map((c) => (
                      <div className="row" key={`${c.Kind}-${c.Name}`}><span>{c.Name}</span><span>{formatCurrency(c.Amount)}</span></div>
                    ))}
                    <div className="row total"><span>Tạm tính</span><strong>{formatCurrency(quote.TotalPrice)}</strong></div>
                  </>
                )}
              </div>
            ) : (
              <p className="cd-login-hint"><Link to="/login" state={{ from: location }}>Đăng nhập</Link> để xem báo giá chính xác theo ngày.</p>
            )}

            <button type="button" className="btn btn-primary cd-book-btn" disabled={isAuthenticated && !bookable} onClick={book}>
              {!isAuthenticated ? 'Đăng nhập để đặt xe' : bookable ? 'Tiếp tục đặt xe' : 'Xe tạm ngưng cho thuê'}
            </button>
            <p className="cd-small">Chưa trừ tiền. Bạn xác nhận chi tiết ở bước sau.</p>
          </div>
        </aside>
      </div>

      {similar.length > 0 && (
        <section className="cd-wrap cd-similar" aria-labelledby="h-similar">
          <h2 id="h-similar">Xe tương tự</h2>
          <div className="car-grid">
            {similar.map((s) => <CarCard key={s.Car.Id} car={s.Car} reasons={s.Reasons} />)}
          </div>
        </section>
      )}
    </div>
  );
};

export default CarDetailPage;
