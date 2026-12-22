import React, { useState } from 'react';
import ReasonModal from '../../components/ReasonModal';
import useAdminList from './useAdminList';
import axiosClient from '../../api/axiosClient';
import { roleLabel } from '../../utils/roleLabels';
import { card, input, th, td, apiMessage, fmtDate } from '../../utils/adminUi';

const ROLES = { 1: 'Customer', 2: 'Staff', 3: 'Admin' };
const EMPTY = { fullName: '', email: '', phoneNumber: '', password: '' };

/** Quản lý người dùng (chỉ Admin): tạo Staff, đổi vai trò, khóa/mở khóa. */
const AdminUsersPage = () => {
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [msg, setMsg] = useState(null);
  const [locking, setLocking] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null);
  const { items, totalPages, page, setPage, loading, error, setError, reload } = useAdminList('/admin/users', { search, role }, 'Không thể tải danh sách người dùng.');

  const run = async (fn, ok) => {
    try {
      setBusy(true);
      setMsg(null);
      setError(null);
      await fn();
      setMsg(ok);
      reload();
    } catch (err) {
      setError(apiMessage(err, 'Thao tác thất bại.'));
    } finally { setBusy(false); }
  };

  const changeRole = (u, newRole) =>
    run(() => axiosClient.put(`/admin/users/${u.Id}/role`, { Role: Number(newRole) }), 'Đã đổi vai trò.');

  const unlock = (u) => run(() => axiosClient.post(`/admin/users/${u.Id}/unlock`), 'Đã mở khóa tài khoản.');

  const createStaff = (e) => {
    e.preventDefault();
    run(async () => {
      await axiosClient.post('/admin/users', {
        FullName: form.fullName.trim(), Email: form.email.trim(),
        PhoneNumber: form.phoneNumber.trim(), Password: form.password,
      });
      setForm(null);
    }, 'Đã tạo tài khoản nhân viên.');
  };

  const setF = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const full = { ...input, width: '100%' };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '24px 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h1>Quản lý người dùng</h1>
        {!form && <button type="button" className="btn btn-primary" onClick={() => setForm(EMPTY)}>+ Tạo nhân viên</button>}
      </div>
      {msg && <div role="status" className="alert alert-success">{msg}</div>}
      {error && <div role="alert" className="alert alert-error">{error} <button className="link-btn" onClick={reload}>Tải lại</button></div>}
      {locking && <ReasonModal title="Khóa tài khoản" subject={locking.Email} onClose={() => setLocking(null)}
        onConfirm={async Reason => {
          await axiosClient.post(`/admin/users/${locking.Id}/lock`, { Reason });
          setMsg(`Đã khóa tài khoản ${locking.Email}.`);
          reload();
        }} />}

      {form && (
        <form className="admin-editor" onSubmit={createStaff} style={{ ...card, marginBottom: 20, display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%,220px), 1fr))' }}>
          <label>Họ tên<input style={full} value={form.fullName} onChange={setF('fullName')} required /></label>
          <label>Email<input style={full} type="email" value={form.email} onChange={setF('email')} required /></label>
          <label>Số điện thoại<input style={full} value={form.phoneNumber} onChange={setF('phoneNumber')} required /></label>
          <label>Mật khẩu (tối thiểu 8 ký tự)<input style={full} type="password" minLength={8} value={form.password} onChange={setF('password')} required /></label>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
            <button type="submit" disabled={busy} className="btn btn-primary">Tạo</button>
            <button type="button" disabled={busy} className="btn" onClick={() => setForm(null)}>Hủy</button>
          </div>
        </form>
      )}

      <div className="admin-filters">
        <label>Tìm người dùng<input type="search" style={input} placeholder="Tìm tên, email, SĐT" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></label>
        <label>Vai trò<select style={input} value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}>
          <option value="">Tất cả vai trò</option>
          {Object.entries(ROLES).map(([n, k]) => <option key={n} value={n}>{roleLabel(k)}</option>)}
        </select></label>
      </div>

      <div style={{ ...card, overflowX: 'auto' }}>
        <table className="record-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={th}>Họ tên</th><th style={th}>Email</th><th style={th}>SĐT</th>
              <th style={th}>Vai trò</th><th style={th}>Trạng thái</th><th style={th}></th>
            </tr>
          </thead>
          <tbody>
            {items.map((u) => (
              <tr key={u.Id}>
                <td style={td}>{u.FullName}</td>
                <td style={td} data-label="Email">{u.Email}</td>
                <td style={td} data-label="SĐT">{u.PhoneNumber}</td>
                <td style={td} data-label="Vai trò">
                  <select aria-label={`Vai trò của ${u.FullName}`} disabled={busy} style={input} value={u.Role} onChange={(e) => changeRole(u, e.target.value)}>
                    {Object.entries(ROLES).map(([n, k]) => <option key={n} value={n}>{roleLabel(k)}</option>)}
                  </select>
                </td>
                <td style={td}>
                  {u.IsLocked
                    ? <span style={{ color: '#b91c1c' }}>Đã khóa{u.LockReason ? `: ${u.LockReason}` : ''}</span>
                    : 'Hoạt động'}
                  <div className="text-muted">Tạo {fmtDate(u.CreatedAt)}</div>
                </td>
                <td style={td}>
                  {u.IsLocked
                    ? <button type="button" disabled={busy} className="btn" onClick={() => unlock(u)}>Mở khóa</button>
                    : <button type="button" disabled={busy} className="btn" style={{ color: '#b91c1c' }} onClick={() => setLocking(u)}>Khóa</button>}
                </td>
              </tr>
            ))}
            {!error && items.length === 0 && <tr><td style={td} colSpan={6} role="status">{loading ? 'Đang tải người dùng…' : 'Không có người dùng.'}</td></tr>}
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

export default AdminUsersPage;
