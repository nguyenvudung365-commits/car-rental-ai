import React, { useState, useEffect, useCallback } from 'react';
import axiosClient from '../../api/axiosClient';
import { listAll } from '../../api/listAll';
import { useAuth } from '../../auth/AuthContext';
import Modal from '../../components/Modal';
import { formatCurrency } from '../../utils/formatCurrency';
import { card, th, td, apiMessage } from '../../utils/adminUi';
import '../../styles/fleet.css';

const TYPE = { 1: 'Bảo dưỡng', 2: 'Đăng kiểm', 3: 'Bảo hiểm' };
const STATUS = { 1: 'Kế hoạch', 2: 'Đang thực hiện', 3: 'Hoàn thành', 4: 'Hủy' };
const day = (v) => new Date(v).toLocaleDateString('vi-VN');

/** Lịch bảo dưỡng/đăng kiểm/bảo hiểm: xem hạn, tạo lịch, bắt đầu, hoàn thành, hủy. */
const AdminMaintenancePage = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const [due, setDue] = useState({ Overdue: [], Upcoming: [], ByOdometer: [] });
  const [items, setItems] = useState([]);
  const [cars, setCars] = useState([]);
  const [form, setForm] = useState({ CarId: '', Type: 2, DueDate: '', DueOdometer: '', Note: '' });
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [completing, setCompleting] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async (signal) => {
    setLoading(true);
    setLoadError('');
    try {
      const [d, l, fleet] = await Promise.all([
        axiosClient.get('/maintenance/due', { signal, params: { withinDays: 30 } }),
        axiosClient.get('/maintenance', { signal }),
        listAll('/cars', {}, signal),
      ]);
      if (signal?.aborted) return;
      setDue(d.data);
      setItems(l.data);
      setCars(fleet);
    } catch (err) {
      if (!signal?.aborted) setLoadError(apiMessage(err, 'Không tải được lịch bảo trì hoặc danh sách xe.'));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const run = async (fn, success) => {
    if (busy) return;
    setBusy(true);
    setError(null); setMsg(null);
    try {
      await fn();
      setMsg(success);
      await load();
    } catch (err) {
      setError(apiMessage(err, 'Thao tác không thành công.'));
    } finally {
      setBusy(false);
    }
  };

  const create = (e) => {
    e.preventDefault();
    run(async () => {
      await axiosClient.post('/maintenance', {
        CarId: Number(form.CarId), Type: Number(form.Type), DueDate: form.DueDate,
        DueOdometer: form.DueOdometer === '' ? null : Number(form.DueOdometer), Note: form.Note || null,
      });
      setForm({ ...form, DueDate: '', DueOdometer: '', Note: '' });
    }, 'Đã tạo lịch.');
  };

  const start = (m) => run(async () => {
    try {
      await axiosClient.post(`/maintenance/${m.Id}/start`, { Force: false });
    } catch (err) {
      // Có đơn chồng thời gian: hỏi xác nhận rồi gửi lại với force.
      if (err.response?.data?.code === 'MAINTENANCE_BOOKING_OVERLAP' && window.confirm(`${err.response.data.message}\n\nVẫn bắt đầu bảo trì?`)) {
        await axiosClient.post(`/maintenance/${m.Id}/start`, { Force: true });
      } else throw err;
    }
  }, `Đã bắt đầu bảo trì xe ${m.LicensePlate}.`);

  const complete = e => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const cost = isAdmin && data.get('cost');
    run(async () => {
      await axiosClient.post(`/maintenance/${completing.Id}/complete`, {
        Cost: cost ? Number(cost) : null, Note: null, NextDueDate: data.get('nextDue') || null,
      });
      setCompleting(null);
    }, `Đã hoàn thành bảo trì xe ${completing.LicensePlate}.`);
  };

  const cancel = (m) => window.confirm('Hủy lịch này?') && run(() => axiosClient.post(`/maintenance/${m.Id}/cancel`), `Đã hủy lịch xe ${m.LicensePlate}.`);

  const renderTable = (rows) => rows.length === 0 ? <p className="text-muted">Không có.</p> : (
    <table className="fleet-table">
      <thead><tr><th style={th}>Xe</th><th style={th}>Loại</th><th style={th}>Hạn</th><th style={th}>Mốc km</th><th style={th}>Trạng thái</th>{isAdmin && <th style={th}>Chi phí</th>}<th style={th}>Ghi chú</th><th style={th}>Thao tác</th></tr></thead>
      <tbody>
        {rows.map((m) => (
          <tr key={m.Id}>
            <td style={td}><strong>{m.LicensePlate}</strong><br /><small>{m.CarName}</small></td>
            <td style={td} data-label="Loại">{TYPE[m.Type]}</td>
            <td style={td} data-label="Hạn">{day(m.DueDate)}</td>
            <td style={td} data-label="Mốc km">{m.DueOdometer ?? '—'}</td>
            <td style={td} data-label="Trạng thái">{STATUS[m.Status]}</td>
            {isAdmin && <td style={td} data-label="Chi phí">{m.Cost != null ? formatCurrency(m.Cost) : '—'}</td>}
            <td style={td} data-label="Ghi chú" className="fleet-note">{m.Note || '—'}</td>
            <td style={td}>
              {(m.Status === 1 || m.Status === 2) && (
                <fieldset className="fleet-actions" disabled={busy} aria-label={`Thao tác lịch xe ${m.LicensePlate}`}>
                  {m.Status === 1 ? (
                    <>
                      <button type="button" className="btn btn-primary" onClick={() => start(m)}>Bắt đầu</button>
                      <button type="button" className="btn" onClick={() => cancel(m)}>Hủy</button>
                    </>
                  ) : <button type="button" className="btn btn-primary" onClick={() => { setError(null); setCompleting(m); }}>Hoàn thành</button>}
                </fieldset>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className="fleet-page">
      <h1 className="fleet-header">Bảo dưỡng, đăng kiểm, bảo hiểm</h1>
      {completing && <Modal title={`Hoàn thành ${TYPE[completing.Type].toLowerCase()}`} busy={busy} onClose={() => { setCompleting(null); setError(null); }}>
        <p className="sub">{completing.CarName} · {completing.LicensePlate}</p>
        <form onSubmit={complete}>
          {isAdmin && <label className="form-label">Chi phí (VNĐ, nếu có)
            <input className="form-input" type="number" name="cost" min="0" max="1000000000" />
          </label>}
          <label className="form-label">Hạn kế tiếp (nếu có)
            <input className="form-input" type="date" name="nextDue" />
          </label>
          {error && <p role="alert" className="form-error">{error}</p>}
          <div className="cx-modal-actions">
            <button className="btn" type="button" disabled={busy} onClick={() => { setCompleting(null); setError(null); }}>Hủy</button>
            <button className="btn btn-primary" disabled={busy}>Hoàn thành</button>
          </div>
        </form>
      </Modal>}
      {!completing && (error || msg || busy) && (
        <div className={`fleet-feedback alert ${error ? 'alert-error' : 'alert-success'}`}>
          <div>
            {error && <p role="alert">{error}</p>}
            {(msg || (busy && !error)) && <p role="status">{msg || 'Đang xử lý...'}</p>}
          </div>
          {!busy && <button type="button" className="btn" onClick={() => { setMsg(null); setError(null); }}>Đóng</button>}
        </div>
      )}

      {loadError && <p role="alert" className="form-error">{loadError} <button className="link-btn" onClick={() => load()}>Thử lại</button></p>}
      {loading && <p role="status">Đang tải lịch bảo trì…</p>}
      <form onSubmit={create} className="fleet-form" style={card} hidden={!!loadError || loading}>
        <fieldset className="fleet-fields fleet-schedule" disabled={busy}>
          <label>Xe
            <select required value={form.CarId} onChange={(e) => setForm({ ...form, CarId: e.target.value })}>
              <option value="">Chọn xe</option>
              {cars.map((c) => <option key={c.Id} value={c.Id}>{c.LicensePlate} - {c.Brand} {c.Model}</option>)}
            </select>
          </label>
          <label>Loại
            <select value={form.Type} onChange={(e) => setForm({ ...form, Type: e.target.value })}>
              {Object.entries(TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>Hạn
            <input type="date" required value={form.DueDate} onChange={(e) => setForm({ ...form, DueDate: e.target.value })} />
          </label>
          <label>Mốc km (tùy chọn)
            <input type="number" min="0" max="10000000" placeholder="Mốc km (tùy chọn)" value={form.DueOdometer} onChange={(e) => setForm({ ...form, DueOdometer: e.target.value })} />
          </label>
          <label className="fleet-note">Ghi chú
            <input maxLength={500} placeholder="Ghi chú" value={form.Note} onChange={(e) => setForm({ ...form, Note: e.target.value })} />
          </label>
          <button type="submit" className="btn btn-primary">Tạo lịch</button>
        </fieldset>
      </form>

      {!loading && !loadError && <>
      <div className="fleet-list" style={card}>
        <h2 style={{ fontSize: '1.05rem', marginTop: 0, color: '#b91c1c' }}>Quá hạn ({due.Overdue.length})</h2>
        {renderTable(due.Overdue)}
      </div>
      <div className="fleet-list" style={card}>
        <h2 style={{ fontSize: '1.05rem', marginTop: 0 }}>Sắp tới hạn trong 30 ngày ({due.Upcoming.length})</h2>
        {renderTable(due.Upcoming)}
      </div>
      <div className="fleet-list" style={card}>
        <h2 style={{ fontSize: '1.05rem', marginTop: 0 }}>Tới mốc km ({due.ByOdometer.length})</h2>
        {renderTable(due.ByOdometer)}
      </div>
      <div className="fleet-list" style={card}>
        <h2 style={{ fontSize: '1.05rem', marginTop: 0 }}>Tất cả lịch</h2>
        {renderTable(items)}
      </div>
      </>}
    </div>
  );
};

export default AdminMaintenancePage;
