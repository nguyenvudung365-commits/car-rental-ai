import React, { useState, useEffect, useCallback } from 'react';
import axiosClient from '../../api/axiosClient';
import { card, input, th, td, apiMessage } from '../../utils/adminUi';
import { formatCurrency } from '../../utils/formatCurrency';
import Modal from '../../components/Modal';

const COUPON_TYPES = { 1: 'Phần trăm', 2: 'Số tiền' };
const SURCHARGE_TYPES = { 1: 'Cố định', 2: 'Theo ngày', 3: 'Phần trăm' };
const EMPTY_COUPON = { code: '', type: '1', value: '', maxDiscount: '', minOrderAmount: '', validFrom: '', validTo: '', usageLimit: '', perCustomerLimit: '1', isActive: true };
const EMPTY_SURCHARGE = { name: '', type: '1', amount: '', autoApply: false, isActive: true };
const EMPTY_BRANCH = { name: '', address: '', phone: '', isActive: true };
const num = (v) => (v === '' || v == null ? null : Number(v));
const day = (v) => (v ? String(v).slice(0, 10) : '');
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 14, margin: '16px 0' };
const table = { width: '100%', borderCollapse: 'collapse', marginTop: 12 };

/** Admin: mã giảm giá, phụ phí, chi nhánh (backend chỉ cho Admin ghi). */
const AdminPricingPage = () => {
  const [coupons, setCoupons] = useState([]);
  const [surcharges, setSurcharges] = useState([]);
  const [branches, setBranches] = useState([]);
  const [cForm, setCForm] = useState(null);
  const [sForm, setSForm] = useState(null);
  const [bForm, setBForm] = useState(null);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const [c, s, b] = await Promise.all([
        axiosClient.get('/admin/coupons'), axiosClient.get('/admin/surcharges'), axiosClient.get('/admin/branches'),
      ]);
      setCoupons(c.data || []); setSurcharges(s.data || []); setBranches(b.data || []);
    } catch (err) {
      setError(apiMessage(err, 'Không thể tải dữ liệu.'));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async (e, form, setForm, path, body) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaveError('');
    setMsg(null);
    try {
      if (form.id) await axiosClient.put(`${path}/${form.id}`, body); else await axiosClient.post(path, body);
      setMsg(`Đã lưu ${body.Code || body.Name}.`); setForm(null); await load();
    } catch (err) {
      setSaveError(apiMessage(err, 'Lưu thất bại.'));
    } finally { setSaving(false); }
  };

  const close = () => {
    setCForm(null); setSForm(null); setBForm(null); setSaveError('');
  };
  const controls = (
    <div className="cx-modal-actions">
      {saveError && <p role="alert" className="form-error">{saveError}</p>}
      <button className="btn btn-secondary" type="button" disabled={saving} onClick={close}>Hủy</button>
      <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
    </div>
  );

  const saveCoupon = (e) => save(e, cForm, setCForm, '/admin/coupons', {
    Code: cForm.code.trim(), Type: Number(cForm.type), Value: Number(cForm.value), MaxDiscount: num(cForm.maxDiscount),
    MinOrderAmount: num(cForm.minOrderAmount), ValidFrom: cForm.validFrom, ValidTo: cForm.validTo,
    UsageLimit: num(cForm.usageLimit), PerCustomerLimit: Number(cForm.perCustomerLimit) || 1, IsActive: cForm.isActive,
  });
  const saveSurcharge = (e) => save(e, sForm, setSForm, '/admin/surcharges', {
    Name: sForm.name.trim(), Type: Number(sForm.type), Amount: Number(sForm.amount), AutoApply: sForm.autoApply, IsActive: sForm.isActive,
  });
  const saveBranch = (e) => save(e, bForm, setBForm, '/admin/branches', {
    Name: bForm.name.trim(), Address: bForm.address.trim(), Phone: bForm.phone.trim() || null, IsActive: bForm.isActive,
  });

  const editCoupon = (c) => setCForm({
    id: c.Id, code: c.Code, type: String(c.Type), value: c.Value, maxDiscount: c.MaxDiscount ?? '', minOrderAmount: c.MinOrderAmount ?? '',
    validFrom: day(c.ValidFrom), validTo: day(c.ValidTo), usageLimit: c.UsageLimit ?? '', perCustomerLimit: c.PerCustomerLimit, isActive: c.IsActive,
  });
  const editSurcharge = (s) => setSForm({ id: s.Id, name: s.Name, type: String(s.Type), amount: s.Amount, autoApply: s.AutoApply, isActive: s.IsActive });
  const editBranch = (b) => setBForm({ id: b.Id, name: b.Name, address: b.Address, phone: b.Phone ?? '', isActive: b.IsActive });

  const field = (label, el) => <label style={{ display: 'block', fontSize: '0.85rem' }}>{label}{el}</label>;
  const section = { ...card, marginBottom: 20 };

  return (
    <div className="page-container">
      <h1 className="page-title">Mã giảm giá, phụ phí và chi nhánh</h1>
      {msg && <div role="status" className="alert alert-success order-notice">{msg} <button className="link-btn" onClick={() => setMsg(null)}>Đóng</button></div>}
      {error && <p role="alert" className="form-error">{error} <button className="link-btn" onClick={load}>Thử lại</button></p>}

      <div style={section}>
        <h2>Mã giảm giá</h2>
        <button className="btn btn-primary" onClick={() => setCForm({ ...EMPTY_COUPON })}>Thêm mã</button>
        {cForm && (
          <Modal title={cForm.id ? 'Sửa mã giảm giá' : 'Thêm mã giảm giá'} className="pricing-modal" onClose={close} busy={saving}>
          <form className="admin-editor" onSubmit={saveCoupon} style={grid}>
            {field('Mã', <input style={input} value={cForm.code} disabled={!!cForm.id} onChange={(e) => setCForm({ ...cForm, code: e.target.value })} required minLength={3} />)}
            {field('Loại', <select style={input} value={cForm.type} onChange={(e) => setCForm({ ...cForm, type: e.target.value })}><option value="1">Phần trăm</option><option value="2">Số tiền</option></select>)}
            {field('Giá trị', <input style={input} type="number" min="0.01" step="0.01" value={cForm.value} onChange={(e) => setCForm({ ...cForm, value: e.target.value })} required />)}
            {field('Giảm tối đa', <input style={input} type="number" min="0" value={cForm.maxDiscount} onChange={(e) => setCForm({ ...cForm, maxDiscount: e.target.value })} />)}
            {field('Đơn tối thiểu', <input style={input} type="number" min="0" value={cForm.minOrderAmount} onChange={(e) => setCForm({ ...cForm, minOrderAmount: e.target.value })} />)}
            {field('Từ ngày', <input style={input} type="date" value={cForm.validFrom} onChange={(e) => setCForm({ ...cForm, validFrom: e.target.value })} required />)}
            {field('Đến ngày', <input style={input} type="date" min={cForm.validFrom} value={cForm.validTo} onChange={(e) => setCForm({ ...cForm, validTo: e.target.value })} required />)}
            {field('Giới hạn lượt', <input style={input} type="number" min="1" value={cForm.usageLimit} onChange={(e) => setCForm({ ...cForm, usageLimit: e.target.value })} placeholder="Không giới hạn" />)}
            {field('Lượt tối đa mỗi khách', <input style={input} type="number" min="1" value={cForm.perCustomerLimit} onChange={(e) => setCForm({ ...cForm, perCustomerLimit: e.target.value })} />)}
            <label><input type="checkbox" checked={cForm.isActive} onChange={(e) => setCForm({ ...cForm, isActive: e.target.checked })} /> Đang áp dụng</label>
            {controls}
          </form>
          </Modal>
        )}
        <table className="record-table" style={table}>
          <thead><tr>{['Mã', 'Loại', 'Giá trị', 'Hiệu lực', 'Đã dùng', 'Trạng thái', ''].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>{coupons.map((c) => (
            <tr key={c.Id}>
              <td style={td}>{c.Code}</td><td style={td} data-label="Loại">{COUPON_TYPES[c.Type]}</td>
              <td style={td} data-label="Giá trị">{c.Type === 1 ? `${c.Value}%` : formatCurrency(c.Value)}</td>
              <td style={td} data-label="Hiệu lực">{day(c.ValidFrom)} đến {day(c.ValidTo)}</td>
              <td style={td} data-label="Đã dùng">{c.UsedCount}{c.UsageLimit ? `/${c.UsageLimit}` : ''}</td>
              <td style={td} data-label="Trạng thái">{c.IsActive ? 'Bật' : 'Tắt'}</td>
              <td style={td}><button className="btn" onClick={() => editCoupon(c)}>Sửa</button></td>
            </tr>))}</tbody>
        </table>
      </div>

      <div style={section}>
        <h2>Phụ phí</h2>
        <button className="btn btn-primary" onClick={() => setSForm({ ...EMPTY_SURCHARGE })}>Thêm phụ phí</button>
        {sForm && (
          <Modal title={sForm.id ? 'Sửa phụ phí' : 'Thêm phụ phí'} onClose={close} busy={saving}>
          <form className="admin-editor" onSubmit={saveSurcharge} style={grid}>
            {field('Tên', <input style={input} value={sForm.name} onChange={(e) => setSForm({ ...sForm, name: e.target.value })} required />)}
            {field('Loại', <select style={input} value={sForm.type} onChange={(e) => setSForm({ ...sForm, type: e.target.value })}><option value="1">Cố định</option><option value="2">Theo ngày</option><option value="3">Phần trăm</option></select>)}
            {field('Giá trị', <input style={input} type="number" min="0" value={sForm.amount} onChange={(e) => setSForm({ ...sForm, amount: e.target.value })} required />)}
            <div>
              <label><input type="checkbox" checked={sForm.autoApply} onChange={(e) => setSForm({ ...sForm, autoApply: e.target.checked })} /> Tự cộng vào mọi đơn mới</label><br />
              <label><input type="checkbox" checked={sForm.isActive} onChange={(e) => setSForm({ ...sForm, isActive: e.target.checked })} /> Đang áp dụng</label>
            </div>
            {controls}
          </form>
          </Modal>
        )}
        <table className="record-table" style={table}>
          <thead><tr>{['Tên', 'Loại', 'Giá trị', 'Tự áp dụng', 'Trạng thái', ''].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>{surcharges.map((s) => (
            <tr key={s.Id}>
              <td style={td}>{s.Name}</td><td style={td} data-label="Loại">{SURCHARGE_TYPES[s.Type]}</td>
              <td style={td} data-label="Giá trị">{s.Type === 3 ? `${s.Amount}%` : formatCurrency(s.Amount)}</td>
              <td style={td} data-label="Tự áp dụng">{s.AutoApply ? 'Có' : 'Không'}</td><td style={td} data-label="Trạng thái">{s.IsActive ? 'Bật' : 'Tắt'}</td>
              <td style={td}><button className="btn" onClick={() => editSurcharge(s)}>Sửa</button></td>
            </tr>))}</tbody>
        </table>
      </div>

      <div style={section}>
        <h2>Chi nhánh</h2>
        <button className="btn btn-primary" onClick={() => setBForm({ ...EMPTY_BRANCH })}>Thêm chi nhánh</button>
        {bForm && (
          <Modal title={bForm.id ? 'Sửa chi nhánh' : 'Thêm chi nhánh'} onClose={close} busy={saving}>
          <form className="admin-editor" onSubmit={saveBranch} style={grid}>
            {field('Tên', <input style={input} value={bForm.name} onChange={(e) => setBForm({ ...bForm, name: e.target.value })} required />)}
            {field('Địa chỉ', <input style={input} value={bForm.address} onChange={(e) => setBForm({ ...bForm, address: e.target.value })} required />)}
            {field('Điện thoại', <input style={input} value={bForm.phone} onChange={(e) => setBForm({ ...bForm, phone: e.target.value })} />)}
            <label><input type="checkbox" checked={bForm.isActive} onChange={(e) => setBForm({ ...bForm, isActive: e.target.checked })} /> Đang hoạt động</label>
            {controls}
          </form>
          </Modal>
        )}
        <table className="record-table" style={table}>
          <thead><tr>{['Tên', 'Địa chỉ', 'Điện thoại', 'Trạng thái', ''].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>{branches.map((b) => (
            <tr key={b.Id}>
              <td style={td}>{b.Name}</td><td style={td} data-label="Địa chỉ">{b.Address}</td><td style={td} data-label="Điện thoại">{b.Phone || '—'}</td>
              <td style={td} data-label="Trạng thái">{b.IsActive ? 'Hoạt động' : 'Ngừng'}</td>
              <td style={td}><button className="btn" onClick={() => editBranch(b)}>Sửa</button></td>
            </tr>))}</tbody>
        </table>
      </div>
    </div>
  );
};

export default AdminPricingPage;
