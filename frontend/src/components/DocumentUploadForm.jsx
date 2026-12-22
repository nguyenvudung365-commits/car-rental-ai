import React, { useState } from 'react';
import axiosClient from '../api/axiosClient';
import { toWebp } from '../utils/toWebp';
import { input, apiMessage } from '../utils/adminUi';

/** Nộp CCCD (type 1) hoặc bằng lái (type 2). Ảnh được đổi sang WebP trước khi gửi. */
const DocumentUploadForm = ({ type, onDone, onCancel }) => {
  const isLicense = type === 2;
  const [form, setForm] = useState({ number: '', expiry: '', cls: '' });
  const [front, setFront] = useState(null);
  const [back, setBack] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (form.number.replace(/\D/g, '').length !== 12) { setError('Số giấy tờ phải gồm 12 chữ số.'); return; }
    if (isLicense && form.expiry <= new Date().toISOString().slice(0, 10)) {
      setError('Ngày hết hạn bằng lái phải ở tương lai.');
      return;
    }
    if (!front) { setError('Cần ảnh mặt trước.'); return; }
    setBusy(true); setError(null);
    try {
      const body = new FormData();
      body.append('Type', type);
      body.append('Number', form.number.trim());
      if (isLicense && form.expiry) body.append('ExpiryDate', form.expiry);
      if (isLicense && form.cls.trim()) body.append('LicenseClass', form.cls.trim());
      body.append('Front', await toWebp(front), 'front.webp');
      if (back) body.append('Back', await toWebp(back), 'back.webp');
      await axiosClient.post('/me/documents', body, { headers: { 'Content-Type': undefined } });
      onDone?.();
    } catch (err) {
      setError(apiMessage(err, 'Nộp giấy tờ thất bại (ảnh tối đa 5 MB).'));
    } finally { setBusy(false); }
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="profile-form" style={{ border: 0, minWidth: 0 }}>
        <label>{isLicense ? 'Số bằng lái' : 'Số CCCD'} (12 chữ số)
          <input style={input} inputMode="numeric" value={form.number} onChange={set('number')} required />
        </label>
        {isLicense && <label>Ngày hết hạn<input style={input} type="date" value={form.expiry} onChange={set('expiry')} required /></label>}
        {isLicense && <label>Hạng bằng (nếu có)<input style={input} maxLength={10} placeholder="B1, B2..." value={form.cls} onChange={set('cls')} /></label>}
        <label>Mặt trước <input type="file" accept="image/*" onChange={(e) => setFront(e.target.files[0])} /></label>
        <label>Mặt sau (nếu có) <input type="file" accept="image/*" onChange={(e) => setBack(e.target.files[0])} /></label>
      </fieldset>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="cx-modal-actions">
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>Hủy</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Đang gửi...' : 'Nộp để xác minh'}</button>
      </div>
    </form>
  );
};

export default DocumentUploadForm;
