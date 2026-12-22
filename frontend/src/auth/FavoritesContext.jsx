import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import axiosClient from '../api/axiosClient';
import useAuth from './AuthContext';

/**
 * Danh sách id xe yêu thích của người dùng đang đăng nhập (GET /favorites/ids),
 * dùng chung cho nút tim trên thẻ xe, trang chi tiết và trang Yêu thích.
 */
const FavoritesContext = createContext({ ids: new Set(), isFavorite: () => false, toggle: async () => {}, enabled: false });

export const FavoritesProvider = ({ children }) => {
  const { token } = useAuth();
  const [ids, setIds] = useState(() => new Set());
  const [loadedToken, setLoadedToken] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setIds(new Set());
    setLoadedToken(null);
    setError('');
    if (!token) return;
    const controller = new AbortController();
    axiosClient.get('/favorites/ids', { signal: controller.signal })
      .then(({ data }) => { setIds(new Set(data || [])); setLoadedToken(token); })
      .catch(() => { if (!controller.signal.aborted) setError('Không tải được danh sách yêu thích.'); });
    return () => controller.abort();
  }, [token, attempt]);

  const toggle = useCallback(async (carId) => {
    const id = Number(carId);
    const wasFavorite = ids.has(id);
    setError('');
    try {
      if (wasFavorite) await axiosClient.delete(`/favorites/${id}`);
      else await axiosClient.put(`/favorites/${id}`);
      if (token !== localStorage.getItem('token')) return;
      setIds(prev => { const next = new Set(prev); if (wasFavorite) next.delete(id); else next.add(id); return next; });
    } catch {
      if (token === localStorage.getItem('token')) setError('Không cập nhật được xe yêu thích. Vui lòng thử lại.');
    }
  }, [ids, token]);

  const value = useMemo(() => ({
    ids, enabled: !!token, ready: loadedToken === token, loadFailed: !!error && loadedToken !== token,
    isFavorite: (id) => loadedToken === token && ids.has(Number(id)), toggle,
  }), [ids, token, loadedToken, toggle, error]);

  return <FavoritesContext.Provider value={value}>
    {children}
    {error && <div role="alert" className="alert alert-error order-notice">{error}
      {value.ready
        ? <button className="link-btn" onClick={() => setError('')}>Đóng</button>
        : <button className="link-btn" onClick={() => setAttempt(n => n + 1)}>Thử lại</button>}
    </div>}
  </FavoritesContext.Provider>;
};

export const useFavorites = () => useContext(FavoritesContext);
export default useFavorites;
