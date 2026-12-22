import React, { useState, useEffect } from 'react';
import dayjs from 'dayjs';
import { useSearchParams } from 'react-router-dom';
import { FiFilter, FiX } from 'react-icons/fi';
import axiosClient from '../api/axiosClient';
import CarCard from '../components/CarCard';
import Pagination from '../components/Pagination';
import './car-list.css';

const EMPTY = {
  type: '', brand: '', transmission: '', fuel: '', seats: '', minPrice: '', maxPrice: '',
  status: '', availableFrom: '', availableTo: '', sort: '',
};

// Khóa trên URL ↔ khóa bộ lọc (giữ tương thích link cũ ?type=&maxPrice= từ trang chủ)
const URL_KEYS = Object.keys(EMPTY);

const SEAT_OPTIONS = [
  { value: '', label: 'Tất cả' },
  { value: '4', label: '4 chỗ', min: null, max: 4 },
  { value: '5', label: '5 chỗ', min: 5, max: 5 },
  { value: '7', label: '7 chỗ trở lên', min: 7, max: null },
];

const SORT_OPTIONS = [
  { value: '', label: 'Mặc định' },
  { value: 'price_asc', label: 'Giá thấp đến cao' },
  { value: 'price_desc', label: 'Giá cao đến thấp' },
  { value: 'rating', label: 'Đánh giá cao nhất' },
  { value: 'newest', label: 'Mới nhất' },
];

/**
 * Trang Danh sách xe: bộ lọc nâng cao (hãng, loại, hộp số, nhiên liệu, số chỗ, giá, ngày trống) và sắp xếp.
 * Bộ lọc đồng bộ lên URL để chia sẻ/quay lại được.
 */
const CarListPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = Object.fromEntries(URL_KEYS.map(k => [k, searchParams.get(k) || '']));
  const page = Math.max(1, parseInt(searchParams.get('page'), 10) || 1);
  const [cars, setCars] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [retry, setRetry] = useState(0);
  const [showMore, setShowMore] = useState(Boolean(filters.minPrice || filters.maxPrice || filters.status || filters.availableFrom || filters.availableTo));
  const pageSize = 12;
  const today = dayjs().format('YYYY-MM-DD');
  const dateInPast = [filters.availableFrom, filters.availableTo].some(date => date && date < today);
  const invalidDates = dateInPast || (filters.availableFrom && filters.availableTo && filters.availableFrom >= filters.availableTo);
  const badPrice = [filters.minPrice, filters.maxPrice].some(price => !Number.isFinite(Number(price)) || Number(price) < 0);
  const invalidPrice = badPrice || (filters.minPrice && filters.maxPrice && Number(filters.minPrice) > Number(filters.maxPrice));
  const incompleteDates = Boolean(filters.availableFrom) !== Boolean(filters.availableTo);
  const dateQuery = filters.availableFrom && filters.availableTo
    ? `?${new URLSearchParams({ start: filters.availableFrom, end: filters.availableTo })}` : '';

  useEffect(() => {
    axiosClient.get('/cars/brands').then((r) => setBrands(r.data || [])).catch(() => setBrands([]));
  }, []);

  useEffect(() => {
    if (invalidDates || invalidPrice) return;
    const controller = new AbortController();
    const fetchCars = async () => {
    try {
      setLoading(true);
      setError(null);
      const params = { Page: page, PageSize: pageSize };
      if (filters.type) params.CarType = filters.type;
      if (filters.brand) params.Brand = filters.brand;
      if (filters.transmission) params.Transmission = filters.transmission;
      if (filters.fuel) params.FuelType = filters.fuel;
      const seat = SEAT_OPTIONS.find((s) => s.value === filters.seats);
      if (seat?.min) params.MinSeats = seat.min;
      if (seat?.max) params.MaxSeats = seat.max;
      if (filters.minPrice) params.MinPrice = Number(filters.minPrice);
      if (filters.maxPrice) params.MaxPrice = Number(filters.maxPrice);
      if (filters.status) params.Status = filters.status;
      if (filters.sort) params.SortBy = filters.sort;
      // Chỉ lọc xe còn trống khi đã chọn đủ cả hai ngày (API từ chối nếu thiếu một đầu).
      if (filters.availableFrom && filters.availableTo) {
        params.AvailableFrom = filters.availableFrom;
        params.AvailableTo = filters.availableTo;
      }

      const { data } = await axiosClient.get('/cars', { params, signal: controller.signal });
      const items = Array.isArray(data) ? data : data?.items || [];
      setCars(items);
      setTotalCount(Array.isArray(data) ? items.length : data?.total ?? data?.totalCount ?? items.length);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err.response?.data?.message || 'Không thể tải danh sách xe. Vui lòng thử lại sau.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
    };
    fetchCars();
    return () => controller.abort();
  }, [searchParams, retry]);

  const set = (field, value) => {
    const next = new URLSearchParams(searchParams);
    next.delete('page');
    if (value) next.set(field, value);
    else next.delete(field);
    setSearchParams(next, { replace: true });
  };

  const reset = () => setSearchParams({}, { replace: true });
  const activeCount = URL_KEYS.filter((k) => k !== 'sort' && filters[k]).length;

  return (
    <div className="page-container car-list-page">
      <div className="list-head">
        <div>
          <h1 className="page-title">Danh mục xe cho thuê</h1>
          <p className="text-muted">Lọc theo nhu cầu, xem đánh giá thật từ khách đã thuê và giá gợi ý bởi AI.</p>
        </div>
        <label className="sort-select">
          <span>Sắp xếp</span>
          <select value={filters.sort} onChange={(e) => set('sort', e.target.value)} aria-label="Sắp xếp danh sách xe">
            {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      </div>

      <div className="filter-panel">
        <div className="filter-row">
          <div className="filter-group">
            <label htmlFor="f-type">Loại xe</label>
            <select id="f-type" value={filters.type} onChange={(e) => set('type', e.target.value)}>
              <option value="">Tất cả</option>
              <option value="Sedan">Sedan</option>
              <option value="SUV">SUV</option>
              <option value="Hatchback">Hatchback</option>
              <option value="MPV">MPV (Đa dụng)</option>
              <option value="Pickup">Bán tải</option>
              <option value="Luxury">Hạng sang</option>
            </select>
          </div>
          <div className="filter-group">
            <label htmlFor="f-brand">Hãng xe</label>
            <select id="f-brand" value={filters.brand} onChange={(e) => set('brand', e.target.value)}>
              <option value="">Tất cả hãng</option>
              {brands.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          <div className="filter-group">
            <label htmlFor="f-seats">Số chỗ</label>
            <select id="f-seats" value={filters.seats} onChange={(e) => set('seats', e.target.value)}>
              {SEAT_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div className="filter-group">
            <label htmlFor="f-tx">Hộp số</label>
            <select id="f-tx" value={filters.transmission} onChange={(e) => set('transmission', e.target.value)}>
              <option value="">Tất cả</option>
              <option value="SoTuDong">Số tự động</option>
              <option value="SoSan">Số sàn</option>
            </select>
          </div>
          <div className="filter-group">
            <label htmlFor="f-fuel">Nhiên liệu</label>
            <select id="f-fuel" value={filters.fuel} onChange={(e) => set('fuel', e.target.value)}>
              <option value="">Tất cả</option>
              <option value="Xang">Xăng</option>
              <option value="Dau">Dầu diesel</option>
              <option value="Dien">Điện</option>
              <option value="Hybrid">Hybrid</option>
            </select>
          </div>
          <button type="button" className="btn btn-secondary btn-sm more-toggle" onClick={() => setShowMore((v) => !v)} aria-expanded={showMore}>
            <FiFilter aria-hidden="true" /> {showMore ? 'Ẩn bớt' : 'Thêm bộ lọc'}
          </button>
        </div>

        {showMore && (
          <div className="filter-row">
            <div className="filter-group">
              <label htmlFor="f-min">Giá từ (VNĐ/ngày)</label>
              <input id="f-min" type="number" min="0" step="50000" placeholder="400000" value={filters.minPrice} onChange={(e) => set('minPrice', e.target.value)} />
            </div>
            <div className="filter-group">
              <label htmlFor="f-max">Giá đến (VNĐ/ngày)</label>
              <input id="f-max" type="number" min="0" step="50000" placeholder="1500000" value={filters.maxPrice} onChange={(e) => set('maxPrice', e.target.value)} />
            </div>
            <div className="filter-group">
              <label htmlFor="f-from">Ngày nhận xe</label>
              <input id="f-from" type="date" min={today} value={filters.availableFrom} onChange={(e) => set('availableFrom', e.target.value)} />
            </div>
            <div className="filter-group">
              <label htmlFor="f-to">Ngày trả xe</label>
              <input id="f-to" type="date" min={filters.availableFrom || today} value={filters.availableTo} onChange={(e) => set('availableTo', e.target.value)} />
            </div>
            <div className="filter-group">
              <label htmlFor="f-status">Trạng thái</label>
              <select id="f-status" value={filters.status} onChange={(e) => set('status', e.target.value)}>
                <option value="">Tất cả</option>
                <option value="SanSang">Sẵn sàng</option>
                <option value="DangThue">Đang thuê</option>
                <option value="BaoTri">Bảo trì</option>
              </select>
            </div>
          </div>
        )}

        {activeCount > 0 && (
          <div className="filter-summary">
            <span role="status">{activeCount} tiêu chí đã chọn{!invalidDates && !invalidPrice && !loading && !error && !incompleteDates ? ` · ${totalCount} xe phù hợp` : ''}</span>
            <button type="button" className="link-btn" onClick={reset}><FiX aria-hidden="true" /> Xóa bộ lọc</button>
          </div>
        )}
      </div>

      {incompleteDates && <p className="alert alert-info" role="status">Chọn đủ ngày nhận và ngày trả để lọc xe còn trống.</p>}
      {invalidDates || invalidPrice ? (
        <p role="alert" className="alert alert-error">{dateInPast ? 'Ngày thuê không được ở quá khứ.'
          : invalidDates ? 'Ngày trả phải sau ngày nhận xe.'
          : badPrice ? 'Giá thuê phải là số không âm.' : 'Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.'}</p>
      ) : error ? (
        <div className="alert alert-error" role="alert">{error} <button className="link-btn" onClick={() => setRetry(n => n + 1)}>Thử lại</button></div>
      ) : loading ? (
        <div className="list-loading"><div className="loading-spinner" /><p className="text-muted">Đang tải danh sách xe...</p></div>
      ) : cars.length > 0 ? (
        <>
          <div className="car-grid">
            {cars.map((car) => <CarCard key={car.Id ?? car.id} car={car} dateQuery={dateQuery} />)}
          </div>
          <Pagination currentPage={page} totalCount={totalCount} pageSize={pageSize}
            onPageChange={(p) => { set('page', p > 1 ? p : ''); window.scrollTo({ top: 0, behavior: 'instant' }); }} />
        </>
      ) : (
        <div className="empty-state">
          <h2>Không tìm thấy xe nào phù hợp</h2>
          <p className="text-muted">Thử bỏ bớt bộ lọc hoặc hỏi trợ lý AI ở góc phải để được gợi ý.</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={reset}>Xem tất cả xe</button>
        </div>
      )}
    </div>
  );
};

export default CarListPage;
