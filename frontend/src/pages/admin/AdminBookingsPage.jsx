import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { listAll } from '../../api/listAll';
import { bookingStatuses as statuses } from '../../utils/adminUi';
import { FiDownload, FiRefreshCw } from 'react-icons/fi';
import Pagination from '../../components/Pagination';
import Modal from '../../components/Modal';
import axiosClient from '../../api/axiosClient';
import { formatCurrency } from '../../utils/formatCurrency';
import PaymentsModal from '../../components/PaymentsModal';
import ExtendBookingModal from '../../components/ExtendBookingModal';
import PendingExtensionsPanel from '../../components/PendingExtensionsPanel';
import { useNavigate } from 'react-router-dom';
import { formatLocalDateTime } from '../../utils/utcTime';
import BlacklistBadge from '../../components/BlacklistBadge';
import { downloadFile } from '../../utils/downloadBlob';

const PAGE_SIZE = 20;

/**
 * Trang Quản lý Đơn thuê (AdminBookingsPage)
 * Chức năng:
 * - Xem danh sách tất cả các đơn đặt xe (GET /bookings)
 * - Duyệt đơn thuê chờ duyệt (POST /bookings/:id/confirm)
 * - Hủy đơn thuê kèm lý do (POST /bookings/:id/cancel)
 * - Bộ lọc trạng thái và tìm kiếm khách hàng/xe
 */
const AdminBookingsPage = () => {
  const [bookings, setBookings] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notification, setNotification] = useState(null);

  // Bộ lọc và tìm kiếm
  const [params, setParams] = useSearchParams();
  const statusFilter = Object.hasOwn(statuses, params.get('status')) ? params.get('status') : 'ALL';
  const searchTerm = params.get('q') || '';
  const searching = Boolean(searchTerm.trim());
  const exactId = /^#(\d+)$/.exec(searchTerm.trim())?.[1];
  const page = Math.max(1, parseInt(params.get('page'), 10) || 1);
  const serverPage = searching ? 1 : page;
  const request = useRef(null);
  const toolbar = useRef(null);
  const updateFilters = (q, status, nextPage = 1) => {
    setParams({ ...(q && { q }), ...(status !== 'ALL' && { status }), ...(nextPage > 1 && { page: nextPage }) }, { replace: true });
  };

  // Trạng thái Modal Hủy đơn
  const [paymentBooking, setPaymentBooking] = useState(null);
  const [extendBooking, setExtendBooking] = useState(null);
  const navigate = useNavigate();
  const [cancelBooking, setCancelBooking] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  // Trạng thái xử lý form modal
  const [actionLoading, setActionLoading] = useState(false);
  const [modalError, setModalError] = useState('');

  /**
   * Lấy danh sách tất cả các đơn thuê xe từ hệ thống
   * API Endpoint: GET /bookings (Dành cho Admin)
   */
  const fetchBookings = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      request.current?.abort();
      request.current = new AbortController();
      const { signal } = request.current;
      const status = statusFilter === 'ALL' ? undefined : statusFilter;
      if (exactId) {
        const { data } = await axiosClient.get(`/bookings/${exactId}`, { signal });
        setBookings(statusFilter === 'ALL' || statusFilter === data.Status ? [data] : []);
      } else if (searching) {
        setBookings(await listAll('/bookings', { status }, signal));
      } else {
        const { data } = await axiosClient.get('/bookings', { signal, params: { page: serverPage, pageSize: PAGE_SIZE, status } });
        setBookings(data.items);
        setTotalCount(data.total);
      }
    } catch (err) {
      if (err.code === 'ERR_CANCELED') return;
      if (exactId && err.response?.status === 404) setBookings([]);
      else setError(err.response?.data?.message || 'Không thể tải danh sách đơn đặt xe. Vui lòng thử lại!');
    }
    setLoading(false);
  }, [serverPage, statusFilter, searching, exactId]);

  useEffect(() => {
    fetchBookings();
    return () => request.current?.abort();
  }, [fetchBookings]);

  // Tự động tắt thông báo sau 4 giây
  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  /**
   * Duyệt đơn thuê Pending
   * API Endpoint: POST /bookings/:id/confirm
   */
  const handleApprove = async (booking) => {
    const confirmMessage = `Bạn có chắc chắn muốn duyệt đơn thuê #${booking.Id} của khách hàng ${booking.CustomerName || 'này'}?`;
    if (!window.confirm(confirmMessage)) return;

    try {
      setActionLoading(true);
      await axiosClient.post(`/bookings/${booking.Id}/confirm`);
      setNotification({
        type: 'success',
        message: `Đã duyệt thành công đơn thuê #${booking.Id}!`,
      });
      await fetchBookings();
    } catch (err) {
      console.error('Lỗi khi duyệt đơn:', err);
      setNotification({
        type: 'error',
        message: err.response?.data?.message || `Không thể duyệt đơn #${booking.Id}.`,
      });
    } finally {
      setActionLoading(false);
    }
  };

  /**
   * Giao xe cho khách: DaXacNhan -> DangThue
   * API Endpoint: POST /bookings/:id/pickup
   */
  // Giao xe cần biên bản bàn giao (và cọc nếu có): chuyển sang trang bàn giao.
  const handlePickup = (booking) => navigate(`/admin/bookings/${booking.Id}/handover?type=giao`);

  /**
   * Tải hợp đồng PDF (cần JWT nên tải qua axios dạng blob)
   * API Endpoint: GET /bookings/:id/contract
   */
  const handleDownloadContract = async (booking) => {
    try {
      const response = await axiosClient.get(`/bookings/${booking.Id}/contract`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `hop-dong-${booking.Id}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setNotification({ type: 'error', message: `Không thể tải hợp đồng đơn #${booking.Id}.` });
    }
  };

  /**
   * Mở modal hủy đơn thuê
   */
  const openCancelModal = (booking) => {
    setCancelBooking(booking);
    setCancelReason('');
    setModalError('');
  };

  const closeCancelModal = () => {
    setCancelBooking(null);
    setCancelReason('');
    setModalError('');
  };

  /**
   * Xác nhận hủy đơn thuê
   * API Endpoint: POST /bookings/:id/cancel
   * Request Body: { reason }
   */
  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!cancelReason.trim()) {
      setModalError('Vui lòng nhập lý do hủy đơn thuê.');
      return;
    }

    try {
      setActionLoading(true);
      setModalError('');
      await axiosClient.post(`/bookings/${cancelBooking.Id}/cancel`, {
        reason: cancelReason.trim(),
      });
      setNotification({
        type: 'success',
        message: `Đã hủy đơn thuê #${cancelBooking.Id} thành công!`,
      });
      closeCancelModal();
      await fetchBookings();
    } catch (err) {
      console.error('Lỗi khi hủy đơn thuê:', err);
      setModalError(err.response?.data?.message || 'Có lỗi xảy ra khi hủy đơn thuê.');
    } finally {
      setActionLoading(false);
    }
  };

  // Định dạng hiển thị tiền tệ an toàn
  const renderPrice = (price) => {
    if (price === null || price === undefined) return '0 ₫';
    try {
      return formatCurrency(price);
    } catch {
      return Number(price || 0).toLocaleString('vi-VN') + ' ₫';
    }
  };

  // Định dạng ngày tháng
  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  // Badge màu sắc cho các trạng thái đơn đặt xe
  const renderStatusBadge = (status) => {
    const statusMap = {
      ChoXacNhan: { bg: '#fef3c7', text: '#92400e', border: '#fde68a' },
      DaXacNhan: { bg: '#dbeafe', text: '#1e40af', border: '#bfdbfe' },
      DangThue: { bg: '#e0e7ff', text: '#3730a3', border: '#c7d2fe' },
      DaTraXe: { bg: '#dcfce7', text: '#166534', border: '#bbf7d0' },
      DaHuy: { bg: '#fee2e2', text: '#991b1b', border: '#fecaca' },
    };

    const config = statusMap[status] || {
      bg: '#f3f4f6',
      text: '#374151',
      border: '#e5e7eb',
    };

    return (
      <span
        style={{
          display: 'inline-block',
          padding: '4px 10px',
          borderRadius: '9999px',
          fontSize: '0.8125rem',
          fontWeight: '600',
          backgroundColor: config.bg,
          color: config.text,
          border: `1px solid ${config.border}`,
          whiteSpace: 'nowrap',
        }}
      >
        {statuses[status] || status || 'Không xác định'}
      </span>
    );
  };

  // Lọc dữ liệu hiển thị theo trạng thái và từ khóa tìm kiếm
  const keyword = searchTerm.trim().toLowerCase();
  const matches = searching && !exactId ? bookings.filter(b =>
    [b.CustomerName, b.CarName, b.LicensePlate, b.Id].some(value => String(value ?? '').toLowerCase().includes(keyword))
  ) : bookings;
  const count = searching ? matches.length : totalCount;
  const offset = (page - 1) * PAGE_SIZE;
  const filteredBookings = searching ? matches.slice(offset, offset + PAGE_SIZE) : matches;

  return (
    <div className="orders-page">
      {/* Tiêu đề trang */}
      <div className="orders-heading">
        <h1>Quản lý đơn thuê xe</h1>
        <button
          type="button"
          className="btn"
          onClick={() => downloadFile('/bookings/export', { status: statusFilter === 'ALL' ? undefined : statusFilter }, 'don-thue.xlsx')
            .catch((e) => setNotification({ type: 'error', message: e.message }))}
        >
          <FiDownload aria-hidden="true" /> Xuất Excel
        </button>
      </div>

      <PendingExtensionsPanel onChanged={fetchBookings} />

      {/* Thông báo Alert */}
      {notification && (
        <div
          className="order-notice" role={notification.type === 'error' ? 'alert' : 'status'}
          style={{
            marginBottom: '20px',
            padding: '12px 16px',
            borderRadius: '8px',
            fontSize: '0.925rem',
            backgroundColor: notification.type === 'success' ? '#ecfdf5' : '#fef2f2',
            color: notification.type === 'success' ? '#065f46' : '#991b1b',
            border: `1px solid ${notification.type === 'success' ? '#a7f3d0' : '#fecaca'}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{notification.message}</span>
          <button
            aria-label="Đóng thông báo"
            onClick={() => setNotification(null)}
            style={{ fontWeight: 'bold', fontSize: '1.1rem', lineHeight: 1, padding: '0 4px' }}
          >
            ×
          </button>
        </div>
      )}

      {/* Thanh công cụ: Tìm kiếm & Bộ lọc */}
      <div ref={toolbar} className="admin-filters">
          <label>Tìm đơn thuê
          <input
            type="search"
            placeholder="Mã đơn, tên khách, biển số, xe…"
            value={searchTerm}
            onChange={(e) => updateFilters(e.target.value, statusFilter)}
          />
          </label>
          <label>Trạng thái
          <select
            aria-label="Lọc theo trạng thái đơn"
            value={statusFilter}
            onChange={(e) => updateFilters(searchTerm, e.target.value)}
          >
            <option value="ALL">Tất cả trạng thái</option>
            {Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          </label>
        {(searchTerm || statusFilter !== 'ALL') && <button className="btn" onClick={() => setParams({}, { replace: true })}>Xóa bộ lọc</button>}

        <button
          onClick={fetchBookings}
          disabled={loading}
          className="btn btn-secondary"
        >
          <FiRefreshCw aria-hidden="true" /> {loading ? 'Đang tải...' : 'Làm mới danh sách'}
        </button>
      </div>

      {/* Nội dung bảng danh sách */}
      <div className="orders-results">
        {loading ? (
          <div className="empty-state" role="status">Đang tải danh sách đơn thuê xe…</div>
        ) : error ? (
          <div className="alert alert-error" role="alert">
            <p style={{ fontWeight: '500' }}>{error}</p>
            <button className="btn btn-secondary" onClick={fetchBookings}>Thử lại</button>
          </div>
        ) : filteredBookings.length === 0 ? (
          <div style={{ padding: '50px 20px', textAlign: 'center', color: '#6b7280' }}>
            <p style={{ fontSize: '1rem', marginBottom: '8px' }}>
              {page > 1 ? 'Trang này không còn đơn thuê.' : searchTerm || statusFilter !== 'ALL'
                ? 'Không tìm thấy đơn thuê nào phù hợp với bộ lọc.'
                : 'Chưa có đơn đặt xe nào trong hệ thống.'}
            </p>
            {page > 1 && <button className="btn" onClick={() => updateFilters(searchTerm, statusFilter)}>Về trang đầu</button>}
          </div>
        ) : (
          <div>
            <p className="orders-count" role="status">{offset + 1}–{offset + filteredBookings.length} trong {count} đơn thuê</p>
            <table className="orders-table">
              <thead>
                <tr
                  style={{
                    backgroundColor: '#f9fafb',
                    borderBottom: '1px solid #e5e7eb',
                    color: '#4b5563',
                    fontSize: '0.8125rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                  }}
                >
                  <th style={{ padding: '14px 16px' }}>Đơn</th>
                  <th style={{ padding: '14px 16px' }}>Khách hàng</th>
                  <th style={{ padding: '14px 16px' }}>Xe / Biển số</th>
                  <th style={{ padding: '14px 16px' }}>Nhận / Trả</th>
                  <th style={{ padding: '14px 16px' }}>Tổng giá</th>
                  <th style={{ padding: '14px 16px' }}>Trạng thái</th>
                  <th style={{ padding: '14px 16px', textAlign: 'center' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody style={{ fontSize: '0.875rem', color: '#1f2937' }}>
                {filteredBookings.map((b) => {
                  const isPending = b.Status === 'ChoXacNhan';
                  const canCancel = b.Status === 'ChoXacNhan' || b.Status === 'DaXacNhan';
                  const carTitle = b.CarName || `Xe #${b.CarId}`;

                  return (
                    <tr key={b.Id}>
                      <td style={{ padding: '14px 16px', fontWeight: '600', color: '#4b5563' }}>
                        #{b.Id}
                      </td>
                      <td data-label="Khách hàng">
                        <div>{b.CustomerName || 'Khách vãng lai'}<BlacklistBadge customerId={b.CustomerId} /></div>
                      </td>
                      <td data-label="Xe thuê">
                        <div><strong>{carTitle}</strong><br /><span className="plate">{b.LicensePlate || '-'}</span></div>
                      </td>
                      <td data-label="Nhận / Trả">
                        <div>{b.Mode === 2 ? formatLocalDateTime(b.StartDate) : formatDate(b.StartDate)}
                          <br />{b.Mode === 2 ? formatLocalDateTime(b.EndDate) : formatDate(b.EndDate)}</div>
                      </td>
                      <td data-label="Tổng giá" className="order-total">
                        {renderPrice(b.TotalPrice)}
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        {renderStatusBadge(b.Status)}
                      </td>
                      <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                        <div className="order-actions">
                          {/* Nút Duyệt - chỉ hiển thị khi Chờ xác nhận */}
                          {isPending && (
                            <button
                              type="button"
                              onClick={() => handleApprove(b)}
                              disabled={actionLoading}
                              title="Duyệt đơn thuê"
                              className="btn btn-primary"
                            >
                              Duyệt
                            </button>
                          )}

                          {b.Status === 'DaXacNhan' && (
                            <button
                              type="button"
                              onClick={() => handlePickup(b)}
                              disabled={actionLoading}
                              title="Giao xe cho khách"
                              className="btn btn-primary"
                            >
                              Giao xe
                            </button>
                          )}

                          {b.Status === 'DangThue' && (
                            <button type="button" className="btn btn-primary" onClick={() => navigate(`/admin/returns?bookingId=${b.Id}`)}>
                              Nhận trả xe
                            </button>
                          )}
                          {(b.Status === 'DaXacNhan' || b.Status === 'DangThue') && (
                            <button
                              type="button"
                              onClick={() => setExtendBooking(b)}
                              title="Gia hạn"
                              className="btn btn-secondary"
                            >
                              Gia hạn
                            </button>
                          )}

                          {b.Status !== 'ChoXacNhan' && b.Status !== 'DaHuy' && (
                            <button
                              type="button"
                              onClick={() => setPaymentBooking(b)}
                              title="Thanh toán"
                              style={{ padding: '6px 10px', backgroundColor: '#6b7280', color: '#ffffff', borderRadius: '6px', fontSize: '0.8rem', fontWeight: '600', cursor: 'pointer' }}
                            >
                              Thanh toán
                            </button>
                          )}

                          {b.Status !== 'ChoXacNhan' && b.Status !== 'DaHuy' && (
                            <button
                              type="button"
                              onClick={() => handleDownloadContract(b)}
                              title="Tải hợp đồng PDF"
                              className="btn btn-secondary"
                            >
                              Hợp đồng
                            </button>
                          )}

                          {/* Nút Hủy - khi Chờ xác nhận hoặc Đã xác nhận (DangThue bị chặn) */}
                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => openCancelModal(b)}
                              disabled={actionLoading}
                              title="Hủy đơn thuê"
                              className="btn btn-danger"
                            >
                              Hủy
                            </button>
                          )}

                          {/* Khi không còn thao tác nào khả dụng */}
                          {b.Status === 'DaHuy' && (
                            <span style={{ color: '#9ca3af', fontSize: '0.8rem' }}>—</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {!loading && !error && filteredBookings.length > 0 && (
        <Pagination currentPage={page} pageSize={PAGE_SIZE} totalCount={count} onPageChange={next => {
          updateFilters(searchTerm, statusFilter, next);
          toolbar.current.scrollIntoView({ behavior: 'instant' });
        }} />
      )}

      {cancelBooking && (
        <Modal title={`Hủy đơn thuê #${cancelBooking.Id}`} onClose={closeCancelModal} busy={actionLoading}>
          <div className="refund-box">
            <strong>{cancelBooking.CustomerName || 'Khách vãng lai'}</strong>
            <p>{cancelBooking.CarName} · {cancelBooking.LicensePlate}</p>
          </div>
          <form onSubmit={handleConfirmCancel}>
            <label className="form-label" htmlFor="cancelReason">Lý do hủy đơn *</label>
            <textarea id="cancelReason" rows={4} required placeholder="Ví dụ: Khách hàng đổi kế hoạch"
              value={cancelReason} onChange={e => setCancelReason(e.target.value)} />
            {modalError && <div role="alert" className="alert alert-error">{modalError}</div>}
            <div className="cx-modal-actions">
              <button type="button" className="btn btn-secondary" onClick={closeCancelModal} disabled={actionLoading}>Đóng</button>
              <button type="submit" className="btn btn-danger" disabled={actionLoading}>
                {actionLoading ? 'Đang xử lý...' : 'Xác nhận hủy'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {extendBooking && (
        <ExtendBookingModal booking={extendBooking} onClose={() => setExtendBooking(null)} onChanged={fetchBookings} />
      )}
      {paymentBooking && (
        <PaymentsModal booking={paymentBooking} canMarkPaid onClose={() => setPaymentBooking(null)} />
      )}
    </div>
  );
};

export default AdminBookingsPage;
