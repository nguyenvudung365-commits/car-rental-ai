import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiHeart } from 'react-icons/fi';
import axiosClient from '../api/axiosClient';
import CarCard from '../components/CarCard';
import useFavorites from '../auth/FavoritesContext';

/** Danh sách xe yêu thích của tài khoản đang đăng nhập. Bỏ tim trên thẻ thì xe biến mất khỏi danh sách. */
const FavoritesPage = () => {
  const { ids, ready, loadFailed } = useFavorites();
  const [cars, setCars] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError('');
    setLoading(true);
    const controller = new AbortController();
    axiosClient.get('/favorites', { signal: controller.signal })
      .then((res) => setCars(res.data || []))
      .catch(() => { if (!controller.signal.aborted) setError('Không tải được danh sách yêu thích.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);

  const shown = loadFailed ? cars : cars.filter((c) => ids.has(c.Id));

  return (
    <div className="page-container">
      <h1 className="page-title">Xe yêu thích</h1>
      <p className="text-muted" style={{ marginBottom: 20 }}>Lưu lại những chiếc xe bạn quan tâm để đặt nhanh lần sau.</p>
      {error ? (
        <div className="alert alert-error" role="alert">{error} <button className="link-btn" onClick={() => setAttempt(n => n + 1)}>Thử lại</button></div>
      ) : loading || (!ready && !loadFailed) ? (
        <p role="status">Đang tải xe yêu thích…</p>
      ) : shown.length ? (
        <div className="car-grid">{shown.map((c) => <CarCard key={c.Id} car={c} />)}</div>
      ) : (
        <div className="empty-state">
          <FiHeart size={36} aria-hidden="true" style={{ color: '#e11d48', marginBottom: 8 }} />
          <h2>Chưa có xe yêu thích</h2>
          <p className="text-muted">Bấm biểu tượng trái tim trên thẻ xe để lưu vào đây.</p>
          <Link to="/cars" className="btn btn-primary btn-sm">Khám phá xe</Link>
        </div>
      )}
    </div>
  );
};

export default FavoritesPage;
