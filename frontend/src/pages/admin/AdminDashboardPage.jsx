import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import axiosClient from '../../api/axiosClient';
import { useAuth } from '../../auth/AuthContext';
import { formatCurrency } from '../../utils/formatCurrency';
import { card, th, td, apiMessage } from '../../utils/adminUi';
import { formatLocalDateTime } from '../../utils/utcTime';
import { FiActivity, FiAlertCircle, FiArrowUpRight, FiClock, FiFileText, FiTool, FiTrendingUp } from 'react-icons/fi';

const POLL_MS = 30000;
const STATUS_LABEL = { 1: 'Sẵn sàng', 2: 'Đang thuê', 3: 'Bảo trì', 4: 'Ngừng hoạt động', 5: 'Chờ duyệt' };

function Stat({ label, value, to, warn, icon: Icon }) {
  const body = (
    <div className={`metric${warn ? ' metric-warning' : ''}`}>
      <span><Icon aria-hidden="true" />{label}{to && <FiArrowUpRight className="metric-link" aria-hidden="true" />}</span>
      <strong>{value}</strong>
    </div>
  );
  return to ? <Link to={to} style={{ textDecoration: 'none' }}>{body}</Link> : body;
}

function BookingList({ title, rows }) {
  return (
    <div style={card} className="booking-list">
      <h2 style={{ fontSize: '1.05rem', marginTop: 0 }}>{title} ({rows.length})</h2>
      {rows.length === 0 ? <p className="text-muted">Không có đơn trong nhóm này.</p> : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Đơn</th><th style={th}>Xe</th><th style={th}>Khách</th><th style={th}>Hạn trả</th><th style={th} /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.BookingId}>
                <td style={td}>#{r.BookingId}</td>
                <td style={td} data-label="Xe">{r.CarName} ({r.LicensePlate})</td>
                <td style={td} data-label="Khách">{r.CustomerName}</td>
                <td style={td} data-label="Hạn trả">{r.Mode === 2 ? formatLocalDateTime(r.EndDate) : new Date(r.EndDate).toLocaleDateString('vi-VN')}</td>
                <td style={td}><Link to={`/admin/returns?bookingId=${r.BookingId}`} className="btn btn-primary">Nhận trả xe</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** Dashboard vận hành: polling 30 giây, dừng khi tab ẩn (ADR-011, không dùng SignalR). */
const AdminDashboardPage = () => {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await axiosClient.get('/dashboard/summary');
      setData(res.data);
      setUpdatedAt(new Date());
      setError(null);
    } catch (err) {
      setError(apiMessage(err, 'Không tải được dashboard.'));
    }
  }, []);

  useEffect(() => {
    let timer = null;
    const start = () => { if (!timer) timer = setInterval(load, POLL_MS); };
    const stop = () => { clearInterval(timer); timer = null; };
    const onVisibility = () => { if (document.hidden) stop(); else { load(); start(); } };
    load();
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => { stop(); document.removeEventListener('visibilitychange', onVisibility); };
  }, [load]);

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '24px 16px' }}>
      <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>Tổng quan vận hành</h1>
      <p style={{ color: '#6b7280' }}>
        Tự cập nhật mỗi 30 giây{updatedAt ? ` · lần cuối ${updatedAt.toLocaleTimeString('vi-VN')}` : ''}.
      </p>
      {error && <div className="alert alert-error" role="alert">{error} <button className="link-btn" onClick={load}>Thử lại</button></div>}
      {!data && !error && <p role="status">Đang tải số liệu…</p>}
      {data && (
        <>
          <div className="metrics">
            <Stat icon={FiActivity} label="Đang thuê" value={data.RentingCount} />
            <Stat icon={FiAlertCircle} label="Quá hạn trả" value={data.Overdue.length} warn={data.Overdue.length > 0} />
            <Stat icon={FiClock} label="Chờ xác nhận" value={data.PendingConfirm} to="/admin/bookings?status=ChoXacNhan" />
            <Stat icon={FiFileText} label="Giấy tờ chờ duyệt" value={data.PendingDocuments} to="/admin/documents" />
            <Stat icon={FiTool} label="Sắp/quá hạn bảo trì" value={data.MaintenanceDue} to="/admin/maintenance" warn={data.MaintenanceDue > 0} />
            {user?.role === 'Admin' && data.TodayRevenue != null && (
              <Stat icon={FiTrendingUp} label="Doanh thu hôm nay" value={formatCurrency(data.TodayRevenue)} />
            )}
          </div>
          <div style={{ ...card, marginBottom: 24 }}>
            <h2 style={{ fontSize: '1.05rem', marginTop: 0 }}>Xe theo trạng thái</h2>
            <div className="fleet-distribution" aria-hidden="true">
              {data.CarsByStatus.map(s => <span key={s.Status} data-status={s.Status} style={{ flex: s.Count }} />)}
            </div>
            <div className="fleet-totals">
              {data.CarsByStatus.map((s) => (
                <div key={s.Status} data-status={s.Status}><strong>{s.Count}</strong> {STATUS_LABEL[s.Status] || s.Status}</div>
              ))}
            </div>
          </div>
          <div style={{ display: 'grid', gap: 24 }}>
            <BookingList title="Quá hạn trả xe" rows={data.Overdue} />
            <BookingList title="Sắp trả trong 24 giờ" rows={data.DueTodayOrTomorrow} />
          </div>
        </>
      )}
    </div>
  );
};

export default AdminDashboardPage;
