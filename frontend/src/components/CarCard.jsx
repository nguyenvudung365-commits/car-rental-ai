import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { primaryImageOf } from '../utils/imageUrl';
import { FiImage, FiUsers, FiSettings, FiDroplet } from 'react-icons/fi';
import { FaStar } from 'react-icons/fa';
import { formatCurrency } from '../utils/formatCurrency';
import { carStatusLabel, carTypeLabel, normalizeCarStatus, transmissionLabel, fuelLabel } from '../utils/carLabels';
import FavoriteButton from './FavoriteButton';

/**
 * Thẻ hiển thị thông tin tóm tắt xe (CarCard)
 * Nhận vào prop `car` (hoặc các thuộc tính trải phẳng). `reasons`: lý do gợi ý (xe tương tự).
 */
const CarCard = ({ car: carProp, reasons, ...rest }) => {
  const navigate = useNavigate();
  const [imgError, setImgError] = useState(false);

  // Hỗ trợ cả 2 cách truyền props: <CarCard car={item} /> hoặc <CarCard {...item} />
  const car = carProp || rest;

  // Lấy thuộc tính với fallback PascalCase → camelCase
  const carId = car.CarId ?? car.carId ?? car.Id ?? car.id;
  const brand = car.Brand || car.brand;
  const model = car.Model || car.model;
  const carType = car.CarType ?? car.carType;
  const seats = car.Seats ?? car.seats;
  const transmission = car.Transmission ?? car.transmission;
  const fuel = car.FuelType ?? car.fuelType;
  const basePricePerDay = car.BasePricePerDay ?? car.basePricePerDay;
  const rating = car.AverageRating ?? car.averageRating;
  const reviewCount = car.ReviewCount ?? car.reviewCount ?? 0;
  const status = normalizeCarStatus(car.Status ?? car.status);
  const imageUrl = car.PrimaryImageUrl || car.primaryImageUrl || primaryImageOf(car) || '';

  const handleClick = () => {
    if (carId) navigate(`/cars/${carId}`);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleClick();
    }
  };

  const statusClass = {
    SanSang: 'status-available', DangThue: 'status-rented', BaoTri: 'status-maintenance',
  }[status] || 'status-default';

  return (
    <div
      className="car-card"
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      role="button"
      aria-label={`Xe ${brand} ${model}`}
    >
      <div className="car-card-image-wrapper">
        {imageUrl && !imgError ? (
          <img src={imageUrl} alt={`${brand} ${model}`} className="car-card-image" onError={() => setImgError(true)} loading="lazy" />
        ) : (
          <div className="car-card-placeholder" aria-label="Không có hình ảnh">
            <FiImage className="placeholder-icon" size={36} aria-hidden="true" />
          </div>
        )}
        {carId && <FavoriteButton carId={carId} className="fav-btn-floating" />}
      </div>

      <div className="car-card-body">
        <div className="car-card-header">
          <h3 className="car-card-title">{brand} {model}</h3>
          {carType && <span className="badge car-type-badge">{carTypeLabel(carType)}</span>}
        </div>

        <div className="car-card-specs-row">
          {seats ? <span><FiUsers aria-hidden="true" /> {seats} chỗ</span> : null}
          {transmission ? <span><FiSettings aria-hidden="true" /> {transmissionLabel(transmission)}</span> : null}
          {fuel ? <span><FiDroplet aria-hidden="true" /> {fuelLabel(fuel)}</span> : null}
        </div>

        <div className="car-card-rating">
          {reviewCount > 0 ? (
            <><FaStar aria-hidden="true" className="star-gold" /> <strong>{Number(rating).toFixed(1)}</strong> <span>({reviewCount} đánh giá)</span></>
          ) : (
            <span className="text-muted">Chưa có đánh giá</span>
          )}
        </div>

        {reasons?.length > 0 && (
          <div className="car-card-reasons">{reasons.slice(0, 3).map((r) => <span key={r}>{r}</span>)}</div>
        )}

        <div className="car-card-footer">
          <div className="car-price">
            <span className="price-value">{formatCurrency(basePricePerDay)}</span>
            <span className="price-unit">/ngày</span>
          </div>
          <div className="car-status">
            <span className={`status-badge ${statusClass}`}>{carStatusLabel(status)}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CarCard;
