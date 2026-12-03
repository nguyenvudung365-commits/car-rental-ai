import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import axiosClient from '../api/axiosClient';
import useAuth from './AuthContext';

/**
 * Danh sách id xe yêu thích của người dùng đang đăng nhập (GET /favorites/ids),
 * dùng chung cho nút tim trên thẻ xe, trang chi tiết và trang Yêu thích.
 */
const FavoritesContext = createContext({ ids: new Set(), isFavorite: () => false, toggle: async () => {}, enabled: false });

export const FavoritesProvider = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const [ids, setIds] = useState(() => new Set());

  useEffect(() => {
    if (!isAuthenticated) { setIds(new Set()); return; }
    axiosClient.get('/favorites/ids')
      .then((res) => setIds(new Set(res.data || [])))
      .catch(() => setIds(new Set()));
  }, [isAuthenticated]);

  const toggle = useCallback(async (carId) => {
    const id = Number(carId);
    const wasFavorite = ids.has(id);
    // Cập nhật lạc quan, lỗi thì hoàn tác
    setIds((prev) => { const next = new Set(prev); if (wasFavorite) next.delete(id); else next.add(id); return next; });
    try {
      if (wasFavorite) await axiosClient.delete(`/favorites/${id}`);
      else await axiosClient.put(`/favorites/${id}`);
    } catch (err) {
      setIds((prev) => { const next = new Set(prev); if (wasFavorite) next.add(id); else next.delete(id); return next; });
      throw err;
    }
  }, [ids]);

  const value = useMemo(() => ({
    ids, enabled: isAuthenticated, isFavorite: (id) => ids.has(Number(id)), toggle,
  }), [ids, isAuthenticated, toggle]);

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
};

export const useFavorites = () => useContext(FavoritesContext);
export default useFavorites;
