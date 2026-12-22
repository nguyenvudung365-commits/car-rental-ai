import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { FaHeart, FaRegHeart } from 'react-icons/fa';
import useFavorites from '../auth/FavoritesContext';

/** Nút tim thêm/bỏ xe yêu thích. Chưa đăng nhập thì chuyển sang trang đăng nhập. */
const FavoriteButton = ({ carId, className = '', withLabel = false }) => {
  const { enabled, ready, loadFailed, isFavorite, toggle } = useFavorites();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const active = isFavorite(carId);

  const onClick = async (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (!enabled) { navigate('/login', { state: { from: location } }); return; }
    try {
      setBusy(true);
      await toggle(carId);
    } finally {
      setBusy(false);
    }
  };

  if (loadFailed) return null;
  return (
    <button
      type="button"
      className={`fav-btn ${active ? 'is-active' : ''} ${className}`}
      onClick={onClick}
      onKeyDown={(e) => e.stopPropagation()}
      disabled={busy || (enabled && !ready)}
      aria-pressed={active}
      aria-label={active ? 'Bỏ khỏi danh sách yêu thích' : 'Thêm vào danh sách yêu thích'}
    >
      {active ? <FaHeart aria-hidden="true" /> : <FaRegHeart aria-hidden="true" />}
      {withLabel && <span>{active ? 'Đã yêu thích' : 'Yêu thích'}</span>}
    </button>
  );
};

export default FavoriteButton;
