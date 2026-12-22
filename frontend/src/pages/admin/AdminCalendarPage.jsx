import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import axiosClient from '../../api/axiosClient';
import { card, input, apiMessage } from '../../utils/adminUi';
import { parseUtc } from '../../utils/utcTime';

const COLORS = {
  ChoXacNhan: '#f59e0b', DaXacNhan: '#2563eb', DangThue: '#16a34a', DaTraXe: '#9ca3af',
  KeHoach: '#a78bfa', DangThucHien: '#dc2626', HoanThanh: '#9ca3af',
};
const MAINT_LABEL = { BaoDuong: 'Bảo dưỡng', DangKiem: 'Đăng kiểm', BaoHiem: 'Bảo hiểm' };

/** Lịch xe: hàng là xe, cột là ngày (CSS grid + dayjs). Bấm đơn thuê để mở đơn. */
const AdminCalendarPage = () => {
  const [start, setStart] = useState(() => dayjs().startOf('day'));
  const [span, setSpan] = useState(14);
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState([]);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => { axiosClient.get('/branches').then((r) => setBranches(r.data || [])).catch(() => setBranches([])); }, []);

  const load = useCallback(async (signal) => {
    setRows(null);
    setError(null);
    try {
      const res = await axiosClient.get('/cars/calendar', {
        signal,
        params: { from: start.toDate().toISOString(), to: start.add(span, 'day').toDate().toISOString(), branchId: branchId || undefined },
      });
      setRows(res.data || []);
      setError(null);
    } catch (err) {
      if (signal.aborted) return;
      setError(apiMessage(err, 'Không tải được lịch xe.'));
    }
  }, [start, span, branchId]);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load, attempt]);

  const days = Array.from({ length: span }, (_, i) => start.add(i, 'day'));
  const place = (it) => {
    // Đơn theo ngày là ngày thuần (giờ cục bộ); đơn theo giờ và bảo trì là UTC.
    const pure = (v) => /T00:00:00$/.test(v); // nửa đêm tròn = ngày thuần, không đổi múi giờ
    const t = (v) => dayjs(pure(it.Start) && pure(it.End) ? v : parseUtc(v));
    const s = t(it.Start);
    const e = t(it.End);
    const from = Math.max(0, s.diff(start, 'hour', true) / 24);
    const to = Math.min(span, e.diff(start, 'hour', true) / 24);
    return {
      start: `${from / span * 100}%`,
      duration: `${Math.max(0, to - from) / span * 100}%`,
      range: `${s.format('DD/MM HH:mm')} – ${e.format('DD/MM HH:mm')}`,
    };
  };

  return (
    <div style={{ maxWidth: 1400, margin: '0 auto', padding: '24px 16px' }}>
      <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>Lịch xe</h1>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '16px 0' }}>
        <button type="button" className="btn" onClick={() => setStart(start.subtract(span, 'day'))}>‹ Trước</button>
        <button type="button" className="btn" onClick={() => setStart(dayjs().startOf('day'))}>Hôm nay</button>
        <button type="button" className="btn" onClick={() => setStart(start.add(span, 'day'))}>Sau ›</button>
        <select aria-label="Khoảng thời gian" style={input} value={span} onChange={(e) => setSpan(Number(e.target.value))}>
          <option value={7}>Tuần (7 ngày)</option>
          <option value={14}>2 tuần</option>
          <option value={30}>Tháng (30 ngày)</option>
        </select>
        <select aria-label="Chi nhánh" style={input} value={branchId} onChange={(e) => setBranchId(e.target.value)}>
          <option value="">Tất cả chi nhánh</option>
          {branches.map((b) => <option key={b.Id} value={b.Id}>{b.Name}</option>)}
        </select>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: '0.8rem', marginBottom: 8 }}>
        {[['ChoXacNhan', 'Chờ xác nhận'], ['DaXacNhan', 'Đã xác nhận'], ['DangThue', 'Đang thuê'], ['DaTraXe', 'Đã trả'], ['KeHoach', 'Bảo trì (kế hoạch)'], ['DangThucHien', 'Đang bảo trì']].map(([k, l]) => (
          <span key={k}><span style={{ display: 'inline-block', width: 10, height: 10, background: COLORS[k], marginRight: 4 }} />{l}</span>
        ))}
      </div>
      {error && <div role="alert" style={{ ...card, color: '#b91c1c', marginBottom: 12 }}>{error} <button className="link-btn" onClick={() => setAttempt(n => n + 1)}>Thử lại</button></div>}
      {!error && !rows?.length && <p role="status" style={card}>{rows ? 'Không có xe tại chi nhánh này.' : 'Đang tải lịch xe…'}</p>}
      <div className="fleet-calendar" data-days={span} style={{ '--days': span }} tabIndex={0} role="region" aria-label="Lịch thuê và bảo trì xe">
        <div className="calendar-grid">
          <div className="calendar-row calendar-head">
            <div className="calendar-car">Xe</div>
            <div className="calendar-days">
              {days.map((d) => (
                <time key={d.format('YYYYMMDD')} dateTime={d.format('YYYY-MM-DD')} aria-current={d.isSame(dayjs(), 'day') ? 'date' : undefined}>
                  {d.format('DD/MM')}
                </time>
              ))}
            </div>
          </div>
          {rows?.map((car) => (
            <div key={car.CarId} className="calendar-row">
              <div className="calendar-car">
                <strong>{car.LicensePlate}</strong>{car.Name}
              </div>
              <div className="calendar-track">
                {car.Items.map((it) => {
                  const position = place(it);
                  const isBooking = it.Kind === 'Booking';
                  const label = isBooking ? it.Label : (MAINT_LABEL[it.Label] || it.Label);
                  const Entry = isBooking ? Link : 'span';
                  return (
                    <Entry key={`${it.Kind}-${it.Id}`} className="calendar-event" style={{ '--start': position.start, '--duration': position.duration }}
                      to={isBooking ? `/admin/bookings?q=%23${it.Id}` : undefined} title={`${label} · ${position.range}`}>
                      <span className="calendar-label">{label}<small>{position.range}</small></span>
                      <span className="calendar-bar" style={{ background: COLORS[it.Status] || '#6b7280' }} />
                    </Entry>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default AdminCalendarPage;
