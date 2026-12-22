// Style dùng chung cho các trang quản trị mới (khớp AdminCarsPage).
export const card = { backgroundColor: '#fff', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: 'var(--panel-padding, 20px)', boxShadow: 'var(--shadow-sm)', minWidth: 0 };
export const input = { padding: '9px 12px', borderRadius: '10px', border: '1px solid #b9c9cc', fontSize: '0.92rem' };
export const th = { textAlign: 'left', padding: '12px', borderBottom: '1px solid var(--line)', fontSize: '0.83rem', color: 'var(--muted)' };
export const td = { padding: '14px 12px', borderBottom: '1px solid #eaf0f1', fontSize: '0.9rem', verticalAlign: 'middle' };
export const apiMessage = (err, fallback) => err.response?.data?.message || err.response?.data?.Message || fallback;
export const fmtDate = (v) => (v ? new Date(v).toLocaleString('vi-VN') : '—');
export const bookingStatuses = {
  ChoXacNhan: 'Chờ duyệt', DaXacNhan: 'Đã duyệt', DangThue: 'Đang thuê',
  DaTraXe: 'Hoàn thành', DaHuy: 'Đã hủy',
};
