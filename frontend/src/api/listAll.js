import axiosClient from './axiosClient';

// /bookings trả toàn bộ đơn trong phạm vi quản lý cho Staff/Admin.
export async function listMyBookings(role, signal) {
  const filters = {};
  if (role !== 'Customer') {
    const { data } = await axiosClient.get('/auth/me', { signal });
    if (!data.Id) throw new Error('Không xác định được tài khoản');
    filters.customerId = data.Id;
  }
  return listAll('/bookings', filters, signal);
}

// Chỉ tải đủ các trang khi cần lọc tại trình duyệt hoặc chọn từ danh sách đầy đủ.
export async function listAll(path, filters, signal) {
  const items = [];
  const pageSize = 200;
  for (let page = 1; ; page++) {
    const { data } = await axiosClient.get(path, { signal, params: { ...filters, page, pageSize } });
    if (Array.isArray(data)) return data;
    items.push(...data.items);
    if (!data.items.length || items.length >= data.total || data.total == null) return items;
  }
}
