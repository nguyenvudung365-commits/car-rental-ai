import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import useAdminList from './useAdminList';
import TierBadge, { DOC_STATUS, TIERS } from '../../components/TierBadge';
import { formatCurrency } from '../../utils/formatCurrency';
import { card, input, th, td } from '../../utils/adminUi';

/** Danh sách khách hàng (Staff, Admin): tìm kiếm, lọc hạng/giấy tờ/danh sách đen. */
const AdminCustomersPage = () => {
  const [f, setF] = useState({ search: '', tier: '', docStatus: '', blacklisted: '' });
  const { items, totalPages, page, setPage, loading, error, reload } = useAdminList('/admin/customers', f, 'Không tải được danh sách khách hàng.');

  const set = (k) => (e) => { setPage(1); setF((x) => ({ ...x, [k]: e.target.value })); };
  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '24px 16px' }}>
      <h1 className="mb-4">Quản lý khách hàng</h1>
      <div className="admin-filters">
        <label>Tìm khách hàng<input type="search" style={input} placeholder="Tìm tên, email, SĐT" value={f.search} onChange={set('search')} /></label>
        <label>Hạng thành viên<select style={input} value={f.tier} onChange={set('tier')}>
          <option value="">Mọi hạng</option>
          {Object.entries(TIERS).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
        </select></label>
        <label>Giấy tờ<select style={input} value={f.docStatus} onChange={set('docStatus')}>
          <option value="">Mọi trạng thái giấy tờ</option>
          {Object.entries(DOC_STATUS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select></label>
        <label>Danh sách đen<select style={input} value={f.blacklisted} onChange={set('blacklisted')}>
          <option value="">Danh sách đen: tất cả</option><option value="true">Có trong danh sách đen</option><option value="false">Không</option>
        </select></label>
      </div>
      {error && <div role="alert" className="alert alert-error">{error} <button className="link-btn" onClick={reload}>Thử lại</button></div>}
      <div style={{ ...card, overflowX: 'auto' }}>
        <table className="record-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={th}>Khách</th><th style={th}>SĐT</th><th style={th}>Hạng</th><th style={th}>Giấy tờ</th>
              <th style={th}>Số đơn</th><th style={th}>Tổng chi</th><th style={th}>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.Id}>
                <td style={td}><Link to={`/admin/customers/${c.Id}`}>{c.FullName}</Link><div className="text-muted">{c.Email}</div></td>
                <td style={td} data-label="Số điện thoại">{c.PhoneNumber}</td>
                <td style={td} data-label="Hạng"><div><TierBadge tier={c.Tier} /> <small>{c.LoyaltyPoints} điểm</small></div></td>
                <td style={td} data-label="Giấy tờ">{DOC_STATUS[c.DocumentsStatus]}</td>
                <td style={td} data-label="Số đơn">{c.BookingCount}</td>
                <td style={td} data-label="Tổng chi">{formatCurrency(c.TotalSpent)}</td>
                <td style={td}>
                  {c.IsLocked && <span style={{ color: '#b91c1c' }}>Đã khóa </span>}
                  {c.BlacklistLevel && <span style={{ color: '#92400e' }}>{c.BlacklistLevel === 2 ? 'Bị chặn' : 'Cảnh báo'}</span>}
                </td>
              </tr>
            ))}
            {!error && items.length === 0 && <tr><td style={td} colSpan={7} role="status">{loading ? 'Đang tải khách hàng…' : 'Không có khách hàng phù hợp.'}</td></tr>}
          </tbody>
        </table>
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 16, alignItems: 'center' }}>
            <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</button>
            <span>Trang {page}/{totalPages}</span>
            <button type="button" className="btn" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Sau</button>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminCustomersPage;
