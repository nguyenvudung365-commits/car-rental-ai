import React, { useEffect, useState } from 'react';
import axiosClient from '../api/axiosClient';
import StarRating from './StarRating';

const PAGE_SIZE = 5;
const fmt = (d) => new Date(d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** Đánh giá công khai của một xe: điểm trung bình, phân bố số sao, danh sách có "xem thêm". */
const CarReviews = ({ carId }) => {
  const [data, setData] = useState(null);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    axiosClient.get(`/cars/${carId}/reviews`, { params: { page, pageSize: PAGE_SIZE } })
      .then((res) => {
        setData(res.data);
        setItems((prev) => (page === 1 ? res.data.Items : [...prev, ...res.data.Items]));
      })
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [carId, page]);

  useEffect(() => { setPage(1); }, [carId]);

  if (!data && loading) return <div className="loading-spinner" />;
  if (!data) return <p className="text-muted">Không tải được đánh giá.</p>;

  const { Summary: summary, Total: total } = data;
  if (!summary.Count) {
    return <p className="text-muted">Chưa có đánh giá nào. Khách thuê xe này có thể đánh giá sau khi trả xe.</p>;
  }

  return (
    <div className="reviews">
      <div className="reviews-summary">
        <div className="reviews-score">
          <strong>{Number(summary.Average).toFixed(1)}</strong>
          <StarRating value={summary.Average} size={18} />
          <span>{summary.Count} đánh giá</span>
        </div>
        <ul className="reviews-bars" aria-label="Phân bố số sao">
          {[5, 4, 3, 2, 1].map((star) => {
            const n = summary.Distribution?.[star] ?? 0;
            const pct = summary.Count ? Math.round((n / summary.Count) * 100) : 0;
            return (
              <li key={star}>
                <span>{star} sao</span>
                <span className="bar"><span style={{ width: `${pct}%` }} /></span>
                <span className="n">{n}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <ul className="review-list">
        {items.map((r) => (
          <li key={r.Id} className="review-item">
            <div className="review-head">
              <span className="avatar" aria-hidden="true">{r.ReviewerName?.[0] || 'K'}</span>
              <div>
                <strong>{r.ReviewerName}</strong>
                <div className="review-meta"><StarRating value={r.Rating} size={13} /> · {fmt(r.CreatedAt)}</div>
              </div>
            </div>
            {r.Comment && <p>{r.Comment}</p>}
          </li>
        ))}
      </ul>

      {items.length < total && (
        <button type="button" className="btn btn-secondary btn-sm" disabled={loading} onClick={() => setPage((p) => p + 1)}>
          {loading ? 'Đang tải...' : 'Xem thêm đánh giá'}
        </button>
      )}
    </div>
  );
};

export default CarReviews;
