import React, { useState, useEffect, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import axiosClient from '../../api/axiosClient';
import useAuth from '../../auth/AuthContext';
import { can } from '../../utils/permissions';
import TierBadge, { DOC_STATUS } from '../../components/TierBadge';
import ReasonModal from '../../components/ReasonModal';
import { formatCurrency } from '../../utils/formatCurrency';
import { card, th, td, apiMessage, fmtDate, bookingStatuses } from '../../utils/adminUi';

const DOC_TYPES = { 1: 'CCCD', 2: 'Bằng lái' };
const STATUS_TEXT = { 1: 'Chờ duyệt', 2: 'Đã duyệt', 3: 'Bị từ chối' };

/** Chi tiết khách. Staff xem bản rút gọn; khóa/chặn/điều chỉnh điểm chỉ Admin. */
const AdminCustomerDetailPage = () => {
  const { id } = useParams();
  const role = useAuth?.()?.user?.role;
  const manage = can(role, 'customer.manage');
  const [c, setC] = useState(null);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const [action, setAction] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setError(null); setC((await axiosClient.get(`/admin/customers/${id}`)).data); }
    catch (err) { setError(apiMessage(err, 'Không tải được khách hàng.')); }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const unlock = async () => {
    try {
      setBusy(true);
      setMsg(null);
      await axiosClient.post(`/admin/users/${id}/unlock`);
      setMsg('Đã mở khóa tài khoản.');
      await load();
    }
    catch (err) { setError(apiMessage(err, 'Thao tác thất bại.')); }
    finally { setBusy(false); }
  };

  const actions = {
    lock: { title: 'Khóa tài khoản', submit: Reason => axiosClient.post(`/admin/users/${id}/lock`, { Reason }), done: 'Đã khóa tài khoản.' },
    block: { title: 'Thêm vào danh sách đen', submit: Reason => axiosClient.post('/admin/blacklist', { CustomerId: Number(id), Level: 2, Reason }), done: 'Đã thêm vào danh sách đen.' },
    points: { title: 'Điều chỉnh điểm', submit: (Note, Points) => axiosClient.post(`/admin/customers/${id}/loyalty/adjust`, { Points, Note }), done: 'Đã điều chỉnh điểm.' },
  };

  if (!c) return <div>{error ? <p role="alert">{error} <button className="link-btn" onClick={load}>Thử lại</button></p> : <p role="status">Đang tải khách hàng…</p>}</div>;
  const bl = c.Blacklist?.Level;
  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', padding: '24px 16px' }}>
      <Link to="/admin/customers">← Danh sách khách</Link>
      <h1 style={{ fontSize: '1.6rem', margin: '8px 0' }}>{c.FullName} <TierBadge tier={c.Loyalty?.Tier} /></h1>
      {msg && <div role="status" className="alert alert-success">{msg}</div>}
      {manage && action && <ReasonModal title={actions[action].title} withPoints={action === 'points'}
        subject={`${c.FullName} · ${c.Email}${action === 'block' ? ' · Mức chặn' : ''}`}
        onClose={() => setAction(null)} onConfirm={async (reason, points) => {
          await actions[action].submit(reason, points);
          setMsg(actions[action].done);
          await load();
        }} />}
      {error && <div role="alert" style={{ marginBottom: 12, padding: 12, borderRadius: 8, background: '#fee2e2', color: '#991b1b' }}>{error}</div>}

      <div style={{ ...card, marginBottom: 16 }}>
        <div>{c.Email} · {c.PhoneNumber}</div>
        {c.IdentityNumber && <div>CCCD: {c.IdentityNumber}</div>}
        {c.Address && <div>Địa chỉ: {c.Address}</div>}
        <div>Đăng ký {fmtDate(c.CreatedAt)} · {c.BookingCount} đơn · tổng chi {formatCurrency(c.TotalSpent)}</div>
        <div>Giấy tờ: <strong>{DOC_STATUS[c.DocumentsStatus]}</strong> · Điểm: <strong>{c.Loyalty?.Points}</strong> (tích lũy {c.Loyalty?.LifetimePoints})</div>
        {c.IsLocked && <div style={{ color: '#b91c1c' }}>Đã khóa{c.LockReason ? `: ${c.LockReason}` : ''}</div>}
        {bl && <div style={{ color: '#92400e' }}>Danh sách đen ({bl === 2 ? 'chặn' : 'cảnh báo'}): {c.Blacklist.Reason}</div>}
        {manage && (
          <div className="handover-actions" style={{ marginTop: 12 }}>
            {c.IsLocked && <button type="button" className="btn" disabled={busy} onClick={unlock}>Mở khóa</button>}
            {Object.entries(actions).map(([key, item]) => key === 'lock' && c.IsLocked ? null : (
              <button key={key} type="button" disabled={busy} className="btn" onClick={() => setAction(key)}>{item.title}</button>
            ))}
          </div>
        )}
      </div>

      <div style={{ ...card, marginBottom: 16 }}>
        <strong>Giấy tờ</strong>
        {c.Documents?.length === 0 && <p>Chưa nộp.</p>}
        {c.Documents?.map((d) => (
          <div key={d.Id}>{DOC_TYPES[d.Type]} {d.Number} - {STATUS_TEXT[d.Status]}{d.RejectReason ? ` (${d.RejectReason})` : ''}</div>
        ))}
        <Link to="/admin/documents">Mở hàng đợi duyệt giấy tờ</Link>
      </div>

      <div style={{ ...card, overflowX: 'auto' }}>
        <strong>Lịch sử thuê gần đây</strong>
        <table className="record-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Đơn</th><th style={th}>Xe</th><th style={th}>Thời gian</th><th style={th}>Tổng</th><th style={th}>Trạng thái</th></tr></thead>
          <tbody>
            {c.RecentBookings?.map((b) => (
              <tr key={b.Id}>
                <td style={td}><Link to={`/admin/bookings?q=%23${b.Id}`}>#{b.Id}</Link></td><td style={td} data-label="Xe">{b.CarName}</td>
                <td style={td} data-label="Thời gian">{new Date(b.StartDate).toLocaleDateString('vi-VN')} - {new Date(b.EndDate).toLocaleDateString('vi-VN')}</td>
                <td style={td} data-label="Tổng">{formatCurrency(b.TotalPrice)}</td><td style={td} data-label="Trạng thái">{bookingStatuses[b.Status] || b.Status}</td>
              </tr>
            ))}
            {!c.RecentBookings?.length && <tr><td style={td} colSpan={5}>Chưa có đơn.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default AdminCustomerDetailPage;
