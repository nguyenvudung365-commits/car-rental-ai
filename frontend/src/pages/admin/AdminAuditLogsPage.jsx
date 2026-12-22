import React, { useState } from 'react';
import useAdminList from './useAdminList';
import { card, input, th, td, fmtDate } from '../../utils/adminUi';

const ENTITIES = ['Car', 'Booking', 'Payment', 'ReturnRecord', 'Customer', 'BlacklistEntry'];

const prettyJson = (s) => {
  try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s || ''; }
};

/** Nhật ký thay đổi dữ liệu (chỉ Admin). */
const AdminAuditLogsPage = () => {
  const [entityType, setEntityType] = useState('');
  const [entityId, setEntityId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState(null);
  const { items, totalPages, page, setPage, loading, error, reload } = useAdminList('/admin/audit-logs', {
    entityType, entityId, from, to: to && `${to}T23:59:59`,
  }, 'Không thể tải nhật ký.');

  const reset = (setter) => (e) => { setter(e.target.value); setPage(1); };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '24px 16px' }}>
      <h1>Nhật ký hoạt động</h1>
      {error && <div role="alert" className="alert alert-error">{error} <button className="link-btn" onClick={reload}>Thử lại</button></div>}
      <div className="admin-filters">
        <label>Đối tượng<select style={input} value={entityType} onChange={reset(setEntityType)}>
          <option value="">Tất cả đối tượng</option>
          {ENTITIES.map((e) => <option key={e} value={e}>{e}</option>)}
        </select></label>
        <label>Mã đối tượng<input style={input} value={entityId} onChange={reset(setEntityId)} /></label>
        <label>Từ <input style={input} type="date" value={from} onChange={reset(setFrom)} /></label>
        <label>Đến <input style={input} type="date" value={to} onChange={reset(setTo)} /></label>
      </div>
      <div style={{ ...card, overflowX: 'auto' }}>
        <table className="record-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={th}>Thời gian</th><th style={th}>Người thực hiện</th><th style={th}>Hành động</th>
              <th style={th}>Đối tượng</th><th style={th}>IP</th><th style={th}></th>
            </tr>
          </thead>
          <tbody>
            {items.map((l) => (
              <React.Fragment key={l.Id}>
                <tr>
                  <td style={td}>{fmtDate(l.CreatedAt)}</td>
                  <td style={td} data-label="Người thực hiện">{l.ActorName || (l.ActorId ? `#${l.ActorId}` : 'Hệ thống')}{l.ActorRole ? ` (${l.ActorRole})` : ''}</td>
                  <td style={td} data-label="Hành động">{l.Action}</td>
                  <td style={td} data-label="Đối tượng">{l.EntityType} #{l.EntityId}</td>
                  <td style={td} data-label="IP">{l.IpAddress || '—'}</td>
                  <td style={td}>
                    <button type="button" aria-expanded={open === l.Id} className="btn" onClick={() => setOpen(open === l.Id ? null : l.Id)}>
                      {open === l.Id ? 'Ẩn' : 'Chi tiết'}
                    </button>
                  </td>
                </tr>
                {open === l.Id && (
                  <tr>
                    <td style={td} colSpan={6}>
                      <pre style={{ margin: 0, background: '#f9fafb', padding: 12, borderRadius: 6, whiteSpace: 'pre-wrap', fontSize: '0.8rem' }}>{prettyJson(l.Changes)}</pre>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
            {!error && items.length === 0 && <tr><td style={td} colSpan={6} role="status">{loading ? 'Đang tải nhật ký…' : 'Chưa có bản ghi.'}</td></tr>}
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

export default AdminAuditLogsPage;
