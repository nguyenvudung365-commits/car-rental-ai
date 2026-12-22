import React, { useState } from 'react';
import axiosClient from '../api/axiosClient';
import { toWebp } from '../utils/toWebp';

const MAX_PHOTOS = 10;

/**
 * Lập biên bản bàn giao (type = 'Giao' | 'Nhan'): số km, mức xăng, ghi chú, ảnh.
 * Lưu biên bản rồi tải từng ảnh lên; gọi onDone() khi xong.
 */
const HandoverForm = ({ bookingId, type, onDone }) => {
  const [odometer, setOdometer] = useState('');
  const [fuel, setFuel] = useState(100);
  const [note, setNote] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [record, setRecord] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const remaining = MAX_PHOTOS - (record?.Photos?.length || 0);
    if (files.length > remaining) return setError(`Vui lòng chọn tối đa ${remaining} ảnh.`);
    const km = Number(odometer);
    if (!Number.isInteger(km) || km < 0) { setError('Số km phải là số nguyên không âm.'); return; }
    setBusy(true);
    setError('');
    try {
      // Biên bản đã lưu vẫn tồn tại nếu một ảnh bị lỗi. Chỉ gửi lại các ảnh còn thiếu.
      let current = record ?? (await axiosClient.post(`/bookings/${bookingId}/handovers`, {
        Type: type === 'Giao' ? 1 : 2, Odometer: km, FuelLevel: Number(fuel), ConditionNote: note.trim() || null,
      })).data;
      setRecord(current);
      for (const [index, f] of files.entries()) {
        const form = new FormData();
        form.append('file', await toWebp(f), 'photo.webp');
        const { data } = await axiosClient.post(`/handovers/${current.Id}/photos`, form, { headers: { 'Content-Type': undefined } });
        current = { ...current, Photos: [...(current.Photos || []), data] };
        setRecord(current);
        setFiles(files.slice(index + 1));
      }
      onDone(current);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Không thể lưu biên bản.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <label>Số km hiện tại
        <input type="number" min="0" max="2000000" disabled={busy || !!record} className="form-input" value={odometer} onChange={(e) => setOdometer(e.target.value)} required />
      </label>
      <label>Mức nhiên liệu: {fuel}%
        <input type="range" min="0" max="100" disabled={busy || !!record} value={fuel} onChange={(e) => setFuel(e.target.value)} style={{ width: '100%' }} />
      </label>
      <label>Ghi chú tình trạng xe / hư hỏng
        <textarea className="form-input" rows={3} maxLength={1000} disabled={busy || !!record} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {record && <p role="status">Đã lưu biên bản và {record.Photos?.length || 0} ảnh. Còn {files.length} ảnh chưa tải lên.</p>}
      <label>{record ? 'Chọn lại ảnh chưa tải lên' : `Ảnh (tối đa ${MAX_PHOTOS})`}
        <input type="file" key={record?.Id} disabled={busy} accept="image/*" multiple onChange={e => { setError(''); setFiles(Array.from(e.target.files)); }} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? 'Đang lưu...' : record ? 'Thử tải lại ảnh' : type === 'Giao' ? 'Lưu biên bản giao xe' : 'Lưu biên bản nhận xe'}
      </button>
      {record && !busy && <button type="button" className="btn btn-secondary" onClick={() => onDone(record)}>Tiếp tục với ảnh đã lưu</button>}
    </form>
  );
};

export default HandoverForm;
