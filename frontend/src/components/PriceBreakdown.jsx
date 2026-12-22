import React, { useEffect, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { formatCurrency } from '../utils/formatCurrency';
import { parseApiError } from '../utils/validators';

// Hai trang dùng cùng báo giá. Chỉ hiển thị kết quả của bộ tham số hiện tại, kể cả khi đang chờ debounce.
export function useBookingEstimate(request) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const { data } = await axiosClient.post('/bookings/estimate', request, { signal });
        if (!signal.aborted) setResult(data?.TotalPrice != null ? { request, data } : { request, error: {} });
      } catch (err) {
        if (!signal.aborted) setResult({ request, error: parseApiError(err) });
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [request, attempt]);

  const current = result?.request === request ? result : null;
  return {
    estimate: current?.data,
    estimateError: current?.error,
    estimating: !!request && !current,
    retry: () => { setResult(null); setAttempt(n => n + 1); },
  };
}

/** Chi tiết giá: tiền thuê, các dòng phụ phí/giảm giá/tài xế/giao nhận, rồi tổng. Dòng giảm giá là số âm. */
export default function PriceBreakdown({ rentalAmount, charges, total, rentalLabel = 'Tiền thuê xe' }) {
  const row = { display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '2px 12px', marginTop: 6, overflowWrap: 'anywhere' };
  const amount = { marginLeft: 'auto', textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
  return (
    <div>
      <div style={row}><span>{rentalLabel}</span><span style={amount}>{formatCurrency(rentalAmount)}</span></div>
      {(charges || []).map((c, i) => (
        <div key={i} style={{ ...row, color: c.Amount < 0 ? 'var(--success-hover)' : undefined }}>
          <span>{c.Name}</span>
          <span style={amount}>{c.Amount < 0 ? '-' : '+'}{formatCurrency(Math.abs(c.Amount))}</span>
        </div>
      ))}
      <div style={{ ...row, fontWeight: 700, borderTop: '1px solid var(--line)', paddingTop: 6, marginTop: 8 }}>
        <span>Tổng</span><span style={amount}>{formatCurrency(total)}</span>
      </div>
    </div>
  );
}
