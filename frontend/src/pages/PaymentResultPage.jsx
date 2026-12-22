import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FiCheckCircle, FiXCircle, FiClock } from 'react-icons/fi';
import axiosClient from '../api/axiosClient';
import { formatCurrency } from '../utils/formatCurrency';

/**
 * Trang VNPay chuyển khách về sau khi thanh toán.
 * Không tin tham số trên URL: gửi nguyên query cho server kiểm chữ ký, trạng thái lấy từ DB (do IPN ghi).
 */
const PaymentResultPage = () => {
  const { search } = useLocation();
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setError('');
    axiosClient.get(`/payments/vnpay/return${search}`, { signal: controller.signal })
      .then((res) => setResult(res.data))
      .catch(() => {
        if (!controller.signal.aborted) setError('Không kiểm tra được kết quả thanh toán. Vui lòng xem lại trong Lịch sử thuê.');
      });
    return () => controller.abort();
  }, [search]);

  if (!result && !error) {
    return <div className="page-container cd-center" role="status"><div className="loading-spinner" /><p>Đang xác nhận giao dịch...</p></div>;
  }

  const pending = result?.ValidSignature && !result.Success && result.ResponseCode === '00';
  const Icon = result?.Success ? FiCheckCircle : pending ? FiClock : FiXCircle;
  const color = result?.Success ? '#047857' : pending ? '#d97706' : '#dc2626';

  return (
    <div className="page-container" style={{ maxWidth: 560 }}>
      <div className="cx-modal" style={{ margin: '24px auto', textAlign: 'center', boxShadow: 'var(--shadow-md)' }}>
        <Icon size={56} color={color} aria-hidden="true" />
        <h1 style={{ fontSize: '1.5rem', margin: '12px 0 6px' }}>
          {result?.Success ? 'Thanh toán thành công' : pending ? 'Đang chờ xác nhận' : 'Thanh toán chưa thành công'}
        </h1>
        <p className="sub" role="status">{error || result.Message}</p>
        {result?.BookingId && (
          <div className="refund-box" style={{ textAlign: 'left' }}>
            <div className="row"><span>Đơn thuê</span><strong>#{result.BookingId}</strong></div>
            <div className="row"><span>Số tiền</span><strong>{formatCurrency(result.Amount)}</strong></div>
          </div>
        )}
        <div className="cx-modal-actions" style={{ justifyContent: 'center' }}>
          <Link to="/my-bookings" className="btn btn-primary">Về lịch sử thuê</Link>
          <Link to="/cars" className="btn btn-secondary">Xem thêm xe</Link>
        </div>
      </div>
    </div>
  );
};

export default PaymentResultPage;
