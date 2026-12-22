import React, { useEffect, useRef, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { formatCurrency } from '../utils/formatCurrency';
import { apiMessage } from '../utils/adminUi';
import '../styles/handover.css';

const STATUS = { ChuaThu: 'Chưa thu', DangGiu: 'Đang giữ', DaQuyetToan: 'Đã quyết toán' };
const METHODS = [[1, 'Tiền mặt'], [2, 'Chuyển khoản'], [3, 'Thẻ nội địa'], [4, 'Ví điện tử']];

function Deposit({ booking, canManage = false, onChanged, onLoaded }) {
  const [deposit, setDeposit] = useState(null);
  const [method, setMethod] = useState(1);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [attempt, setAttempt] = useState(0);
  const feedback = useRef(null);
  const url = `/bookings/${booking.Id}/deposit`;

  useEffect(() => {
    const controller = new AbortController();
    axiosClient.get(url, { signal: controller.signal })
      .then(({ data }) => {
        if (data?.Required == null) return setError('Chưa có thông tin tiền cọc.');
        setDeposit(data);
        onLoaded?.(data);
      })
      .catch(err => {
        if (!controller.signal.aborted) setError(apiMessage(err, 'Không thể tải thông tin tiền cọc.'));
      });
    return () => controller.abort();
  }, [url, attempt, onLoaded]);

  useEffect(() => {
    if (success || error) feedback.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [success, error]);

  if (!deposit) return error ? (
    <div className="handover-actions">
      <p role="alert" className="form-error">{error}</p>
      <button className="btn btn-secondary" type="button" onClick={() => { setError(''); setAttempt(attempt + 1); }}>Tải lại tiền cọc</button>
    </div>
  ) : <p role="status">Đang tải thông tin tiền cọc…</p>;
  if (deposit.Required <= 0) return <p className="text-muted">Xe này không yêu cầu đặt cọc.</p>;

  const canCollect = canManage && booking.Status === 'DaXacNhan' && deposit.Status === 'ChuaThu';
  const canSettle = canManage && ['DaTraXe', 'DaHuy'].includes(booking.Status) && deposit.Status === 'DangGiu';
  const submit = async e => {
    e.preventDefault();
    if (busy || !(canCollect || canSettle)) return;
    setBusy(true);
    setError('');
    try {
      const { data } = canCollect
        ? await axiosClient.post(`${url}/collect`, { Method: method })
        : await axiosClient.post(`${url}/settle`, { RefundMethod: method, Note: note.trim() || null });
      setDeposit(data);
      setSuccess(canCollect ? 'Đã thu tiền cọc.' : 'Đã quyết toán tiền cọc.');
      onChanged?.(data);
    } catch (err) {
      setError(apiMessage(err, canCollect ? 'Không thể thu tiền cọc.' : 'Không thể quyết toán tiền cọc.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="deposit-panel">
      <p><strong>Tiền cọc: {formatCurrency(deposit.Required)}</strong> · {STATUS[deposit.Status] || 'Chưa rõ trạng thái'}</p>
      <dl className="handover-facts">
        <div><dt>Đang giữ</dt><dd>{formatCurrency(deposit.Held)}</dd></div>
        <div><dt>Khấu trừ</dt><dd>{formatCurrency(deposit.Deducted)}</dd></div>
        <div><dt>Đã hoàn</dt><dd>{formatCurrency(deposit.Refunded)}</dd></div>
      </dl>
      {success && <p ref={feedback} role="status" className="handover-success">{success}</p>}
      {(canCollect || canSettle) && (
        <form onSubmit={submit}>
          {canSettle && <p className="text-muted">{booking.Status === 'DaHuy' ? 'Hoàn toàn bộ tiền cọc cho khách.' : 'Khấu trừ khoản còn phải thu và hoàn phần dư cho khách.'}</p>}
          <div className="handover-fields">
            <label>Phương thức {canCollect ? 'thu' : 'hoàn'} cọc
              <select className="form-input" value={method} disabled={busy} onChange={e => setMethod(Number(e.target.value))}>
                {METHODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            {canSettle && <label>Ghi chú quyết toán (nếu có)
              <input className="form-input" maxLength={500} disabled={busy} value={note} onChange={e => setNote(e.target.value)} />
            </label>}
          </div>
          {error && <p ref={feedback} role="alert" className="form-error">{error}</p>}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Đang xử lý…' : canCollect ? 'Thu cọc' : 'Quyết toán cọc'}
          </button>
        </form>
      )}
    </div>
  );
}

export default function DepositPanel(props) {
  return <Deposit key={props.booking.Id} {...props} />;
}
