import React, { useState } from 'react';
import ReasonModal from '../../components/ReasonModal';
import useAdminList from './useAdminList';
import axiosClient from '../../api/axiosClient';
import SecureImage from '../../components/SecureImage';
import { card, input, apiMessage, fmtDate } from '../../utils/adminUi';

const DOC_TYPES = { 1: 'CCCD', 2: 'Bằng lái' };

/** Hàng đợi duyệt giấy tờ (Staff, Admin). Ảnh tải qua API có JWT. */
const AdminDocumentsPage = () => {
  const [status, setStatus] = useState('1');
  const [msg, setMsg] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [busy, setBusy] = useState(false);
  const { items, totalPages, page, setPage, loading, error, setError, reload } = useAdminList('/admin/documents', { status }, 'Không tải được danh sách giấy tờ.');

  const run = async (fn, ok) => {
    try { setBusy(true); setMsg(null); setError(null); await fn(); setMsg(ok); reload(); }
    catch (err) { setError(apiMessage(err, 'Thao tác thất bại.')); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '24px 16px' }}>
      <h1 className="mb-4">Duyệt giấy tờ</h1>
      <select aria-label="Trạng thái giấy tờ" style={{ ...input, marginBottom: 12 }} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); setMsg(null); }}>
        <option value="1">Chờ duyệt</option><option value="2">Đã duyệt</option><option value="3">Đã từ chối</option><option value="">Tất cả</option>
      </select>
      {msg && <div role="status" className="alert alert-success">{msg}</div>}
      {error && <div role="alert" className="alert alert-error">{error} <button className="link-btn" onClick={reload}>Tải lại</button></div>}
      {rejecting && <ReasonModal title="Từ chối giấy tờ" subject={`${DOC_TYPES[rejecting.Type]} · ${rejecting.CustomerName}`}
        onClose={() => setRejecting(null)} onConfirm={async Reason => {
          await axiosClient.post(`/admin/documents/${rejecting.Id}/reject`, { Reason });
          setMsg('Đã từ chối giấy tờ.');
          reload();
        }} />}
      {items.map((d) => (
        <div key={d.Id} style={{ ...card, marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <strong>{DOC_TYPES[d.Type]}</strong> {d.Number} - {d.CustomerName} (#{d.CustomerId})
              <div style={{ color: '#6b7280', fontSize: '0.85rem' }}>
                Nộp {fmtDate(d.CreatedAt)}
                {d.ExpiryDate ? ` · hết hạn ${new Date(d.ExpiryDate).toLocaleDateString('vi-VN')}` : ''}
                {d.LicenseClass ? ` · hạng ${d.LicenseClass}` : ''}
              </div>
              {d.Status === 3 && <div style={{ color: '#b91c1c' }}>Từ chối: {d.RejectReason}</div>}
              {d.Status === 2 && <div style={{ color: '#047857' }}>Đã duyệt {fmtDate(d.ReviewedAt)}</div>}
            </div>
            {d.Status === 1 && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" disabled={busy} className="btn btn-primary" onClick={() => run(() => axiosClient.post(`/admin/documents/${d.Id}/approve`), 'Đã duyệt giấy tờ.')}>Duyệt</button>
                <button type="button" disabled={busy} className="btn" style={{ color: '#b91c1c' }} onClick={() => setRejecting(d)}>Từ chối</button>
              </div>
            )}
          </div>
          <div className="doc-images">
            <SecureImage docId={d.Id} style={{ maxHeight: 220 }} />
            {d.HasBack && <SecureImage docId={d.Id} side="back" style={{ maxHeight: 220 }} />}
          </div>
        </div>
      ))}
      {!error && items.length === 0 && <div style={card} role="status">{loading ? 'Đang tải giấy tờ…' : 'Không có giấy tờ trong nhóm này.'}</div>}
      {totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 16, alignItems: 'center' }}>
          <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</button>
          <span>Trang {page}/{totalPages}</span>
          <button type="button" className="btn" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Sau</button>
        </div>
      )}
    </div>
  );
};

export default AdminDocumentsPage;
