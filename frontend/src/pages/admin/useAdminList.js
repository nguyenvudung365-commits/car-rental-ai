import { useCallback, useEffect, useState } from 'react';
import axiosClient from '../../api/axiosClient';
import { apiMessage } from '../../utils/adminUi';

// Các danh sách quản trị dùng cùng quy ước phân trang, chỉ hiển thị kết quả của bộ lọc hiện tại.
export default function useAdminList(path, filters, fallback) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(n => n + 1), []);
  const query = new URLSearchParams({ page, pageSize: 20 });
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== '' && value != null) query.set(key, value);
  });
  const url = `${path}?${query}`;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError('');
    setLoading(true);
    setItems([]);
    axiosClient.get(url, { signal }).then(({ data }) => {
      const count = data.total ?? data.Total ?? 0;
      setItems(data.items ?? data.Items ?? []);
      setTotal(count);
      if (page > 1 && (page - 1) * 20 >= count) setPage(Math.max(1, Math.ceil(count / 20)));
    }).catch(err => {
      if (!signal.aborted) setError(apiMessage(err, fallback));
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [url, page, revision, fallback]);

  return { items, totalPages: Math.max(1, Math.ceil(total / 20)), page, setPage, loading, error, setError, reload };
}
