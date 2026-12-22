import React, { useState, useEffect } from 'react';
import dayjs from 'dayjs';
import axiosClient from '../../api/axiosClient';
import { formatCurrency } from '../../utils/formatCurrency';
import { downloadFile } from '../../utils/downloadBlob';

/**
 * Trang Báo Cáo & Thống Kê Quản Trị (AdminReportsPage)
 * Chức năng:
 * - Chọn khoảng thời gian báo cáo (từ ngày - đến ngày)
 * - Tab 1: Doanh thu (GET /reports/revenue?from=&to=)
 *   + Thống kê: Tổng doanh thu (totalRevenue), Tổng số đơn đặt (totalBookings)
 *   + Bảng chi tiết doanh thu theo từng tháng (byMonth)
 * - Tab 2: Tỷ lệ lấp đầy (GET /reports/occupancy?from=&to=)
 *   + Thống kê: Tổng số xe (totalCars), Tỷ lệ lấp đầy trung bình (avgOccupancyRate)
 *   + Bảng chi tiết tỷ lệ lấp đầy theo từng xe/biển số (byCar)
 */
const METHOD_LABEL = { 1: 'Tiền mặt', 2: 'Chuyển khoản', 3: 'Thẻ nội địa', 4: 'Ví điện tử', 5: 'VNPay', 6: 'Trừ cọc' };

const AdminReportsPage = () => {
  const [fromDate, setFromDate] = useState(() => dayjs().subtract(30, 'day').format('YYYY-MM-DD'));
  const [toDate, setToDate] = useState(() => dayjs().format('YYYY-MM-DD'));
  const [revision, setRevision] = useState(0);
  const invalidRange = !!toDate && fromDate > toDate;

  // Tab đang hoạt động: 'revenue' hoặc 'occupancy'
  const [activeTab, setActiveTab] = useState('revenue');

  // Dữ liệu báo cáo
  const [revenueData, setRevenueData] = useState(null);
  const [occupancyData, setOccupancyData] = useState(null);

  // Trạng thái tải & lỗi
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setError(null);
    setRevenueData(null);
    setOccupancyData(null);
    if (invalidRange) { setLoading(false); return; }
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    axiosClient.get(`/reports/${activeTab}`, {
      signal, params: { from: fromDate || undefined, to: toDate || undefined },
    }).then(({ data: d }) => {
      if (activeTab === 'occupancy') {
        setOccupancyData({
          totalCars: d.totalCars ?? d.TotalCars ?? 0,
          avgOccupancyRate: d.avgOccupancyRate ?? d.AvgOccupancyRate ?? 0,
          byCar: d.byCar ?? d.ByCar ?? [],
        });
        return;
      }
      setRevenueData({
        totalRevenue: d.totalRevenue ?? d.TotalRevenue ?? 0,
        totalBookings: d.totalBookings ?? d.TotalBookings ?? 0,
        byMonth: (d.byMonth ?? d.ByMonth ?? []).map((m) => ({
          month: m.month ?? m.Month,
          revenue: m.revenue ?? m.Revenue ?? 0,
          bookings: m.bookings ?? m.Bookings ?? 0,
        })),
        byMethod: (d.byMethod ?? d.ByMethod ?? []).map((m) => ({
          method: m.method ?? m.Method,
          revenue: m.revenue ?? m.Revenue ?? 0,
          payments: m.payments ?? m.Payments ?? 0,
        })),
      });
    }).catch(err => {
      if (!signal.aborted) setError(err.response?.data?.message || 'Không thể tải báo cáo. Vui lòng thử lại.');
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [activeTab, fromDate, toDate, invalidRange, revision]);

  // Xuất báo cáo của tab đang xem (GET /reports/{revenue|occupancy}/export?format=)
  const handleExport = async (format) => {
    try {
      setError(null);
      await downloadFile(`/reports/${activeTab}/export`, { format, from: fromDate || undefined, to: toDate || undefined }, `bao-cao.${format}`);
    } catch (err) {
      setError(err.message);
    }
  };

  // Xử lý khi nhấn nút "Xem báo cáo"
  const handleFilterSubmit = (e) => {
    e.preventDefault();
    setRevision(n => n + 1);
  };

  // Định dạng tiền tệ an toàn
  const renderPrice = (amount) => {
    if (amount === null || amount === undefined) return '0 ₫';
    try {
      return formatCurrency(amount);
    } catch {
      return Number(amount || 0).toLocaleString('vi-VN') + ' ₫';
    }
  };

  // Định dạng phần trăm tỷ lệ lấp đầy
  const renderPercentage = (rate) => {
    if (rate === null || rate === undefined || isNaN(rate)) return '0%';
    const num = Number(rate);
    // Nếu rate trong khoảng 0.0 -> 1.0 thì nhân với 100
    const val = num <= 1 && num > 0 ? num * 100 : num;
    return `${val.toFixed(1)}%`;
  };

  // Lấy giá trị số của phần trăm cho thanh progress bar
  const getPercentValue = (rate) => {
    if (!rate || isNaN(rate)) return 0;
    const num = Number(rate);
    const val = num <= 1 && num > 0 ? num * 100 : num;
    return Math.min(100, Math.max(0, val));
  };

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 16px' }}>
      {/* Tiêu đề trang */}
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '1.75rem', fontWeight: '700', color: '#111827', margin: 0 }}>
          Báo cáo và thống kê hoạt động
        </h1>
        <p style={{ color: '#6b7280', marginTop: '6px', fontSize: '0.95rem' }}>
          Theo dõi chi tiết hiệu suất doanh thu và hiệu suất khai thác sử dụng đội xe theo thời gian.
        </p>
      </div>

      {/* Bộ lọc khoảng ngày */}
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '10px',
          padding: '20px',
          marginBottom: '24px',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
        }}
      >
        <form
          onSubmit={handleFilterSubmit}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '16px',
            alignItems: 'flex-end',
          }}
        >
          <div style={{ flex: '1 1 200px' }}>
            <label
              htmlFor="fromDateInput"
              style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: '#374151', marginBottom: '6px' }}
            >
              Từ ngày
            </label>
            <input
              id="fromDateInput"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: '6px',
                border: '1px solid #d1d5db',
                fontSize: '0.9rem',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div style={{ flex: '1 1 200px' }}>
            <label
              htmlFor="toDateInput"
              style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: '#374151', marginBottom: '6px' }}
            >
              Đến ngày
            </label>
            <input
              id="toDateInput"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: '6px',
                border: '1px solid #d1d5db',
                fontSize: '0.9rem',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div className="report-actions">
            <button
              type="submit"
              disabled={loading || invalidRange}
              style={{
                padding: '9px 20px',
                backgroundColor: 'var(--brand-700)',
                color: '#ffffff',
                borderRadius: '6px',
                fontWeight: '600',
                fontSize: '0.9rem',
                cursor: loading ? 'not-allowed' : 'pointer',
              }}
            >
              {loading ? 'Đang tải...' : 'Xem báo cáo'}
            </button>

            <button
              type="button"
              onClick={() => {
                setFromDate(dayjs().subtract(30, 'day').format('YYYY-MM-DD'));
                setToDate(dayjs().format('YYYY-MM-DD'));
              }}
              style={{
                padding: '9px 14px',
                backgroundColor: '#f3f4f6',
                color: '#374151',
                borderRadius: '6px',
                fontWeight: '500',
                fontSize: '0.85rem',
                cursor: 'pointer',
                border: '1px solid #d1d5db',
              }}
            >
              30 ngày qua
            </button>
            <button type="button" disabled={invalidRange || loading} onClick={() => handleExport('xlsx')} className="btn">Xuất Excel</button>
            <button type="button" disabled={invalidRange || loading} onClick={() => handleExport('pdf')} className="btn">Xuất PDF</button>
          </div>
        </form>
      </div>

      {/* Tabs chuyển đổi Doanh thu / Tỷ lệ lấp đầy */}
      <div
        style={{
          display: 'flex',
          borderBottom: '2px solid #e5e7eb',
          marginBottom: '24px',
          gap: '8px',
        }}
      >
        <button
          type="button"
          aria-pressed={activeTab === 'revenue'} onClick={() => setActiveTab('revenue')}
          style={{
            padding: '12px 24px',
            fontSize: '1rem',
            fontWeight: '600',
            color: activeTab === 'revenue' ? 'var(--brand-700)' : 'var(--muted)',
            borderBottom: activeTab === 'revenue' ? '3px solid var(--brand-700)' : '3px solid transparent',
            marginBottom: '-2px',
            cursor: 'pointer',
            backgroundColor: 'transparent',
            transition: 'color 0.15s, border-color 0.15s',
          }}
        >
            Doanh thu
        </button>

        <button
          type="button"
          aria-pressed={activeTab === 'occupancy'} onClick={() => setActiveTab('occupancy')}
          style={{
            padding: '12px 24px',
            fontSize: '1rem',
            fontWeight: '600',
            color: activeTab === 'occupancy' ? 'var(--brand-700)' : 'var(--muted)',
            borderBottom: activeTab === 'occupancy' ? '3px solid var(--brand-700)' : '3px solid transparent',
            marginBottom: '-2px',
            cursor: 'pointer',
            backgroundColor: 'transparent',
            transition: 'color 0.15s, border-color 0.15s',
          }}
        >
            Tỷ lệ lấp đầy đội xe
        </button>
      </div>

      {/* Thông báo lỗi nếu có */}
      {invalidRange && <p role="alert" className="alert alert-error">Ngày kết thúc phải từ ngày bắt đầu trở đi.</p>}
      {error && (
        <div role="alert"
          style={{
            backgroundColor: '#fef2f2',
            border: '1px solid #fee2e2',
            color: '#b91c1c',
            padding: '14px 18px',
            borderRadius: '8px',
            marginBottom: '24px',
            fontSize: '0.9rem',
          }}
        >
          {error}
        </div>
      )}

      {/* Nội dung báo cáo theo tab */}
      {loading ? (
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            padding: '60px 20px',
            textAlign: 'center',
            color: '#6b7280',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
          }}
        >
          <div
            style={{
              width: '36px',
              height: '36px',
              border: '3px solid #e5e7eb',
              borderTopColor: 'var(--brand-700)',
              borderRadius: '50%',
              margin: '0 auto 12px',
              animation: 'spin 1s linear infinite',
            }}
          />
          <p style={{ margin: 0 }}>Đang tổng hợp dữ liệu báo cáo...</p>
        </div>
      ) : invalidRange || !(activeTab === 'revenue' ? revenueData : occupancyData) ? null : activeTab === 'revenue' ? (
        /* =====================================================================
           TAB 1: BÁO CÁO DOANH THU
           GET /reports/revenue?from=&to=
           ===================================================================== */
        <div>
          {/* Thẻ thống kê tổng quan doanh thu */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
              gap: '20px',
              marginBottom: '24px',
            }}
          >
            {/* Card Tổng doanh thu */}
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '10px',
                padding: '22px',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                borderLeft: '4px solid #10b981',
              }}
            >
              <div style={{ fontSize: '0.85rem', color: '#6b7280', fontWeight: '600', textTransform: 'uppercase' }}>
                Tổng Doanh Thu
              </div>
              <div style={{ fontSize: '1.8rem', fontWeight: '800', color: '#047857', marginTop: '8px' }}>
                {renderPrice(revenueData?.totalRevenue)}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#9ca3af', marginTop: '4px' }}>
                Theo khoảng thời gian đã chọn
              </div>
            </div>

            {/* Card Tổng số đơn thuê */}
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '10px',
                padding: '22px',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                borderLeft: '4px solid var(--brand-900)',
              }}
            >
              <div style={{ fontSize: '0.85rem', color: '#6b7280', fontWeight: '600', textTransform: 'uppercase' }}>
                Tổng Số Đơn Thuê
              </div>
              <div style={{ fontSize: '1.8rem', fontWeight: '800', color: 'var(--brand-900)', marginTop: '8px' }}>
                {revenueData?.totalBookings || 0}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#9ca3af', marginTop: '4px' }}>
                Đơn hoàn thành & ghi nhận thành công
              </div>
            </div>
          </div>

          {/* Biểu đồ cột doanh thu theo tháng (div CSS) và doanh thu theo phương thức */}
          {revenueData?.byMonth?.length > 0 && (
            <div style={{ backgroundColor: '#ffffff', borderRadius: '10px', padding: '20px', marginBottom: '24px', boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)' }}>
              <h2 style={{ fontSize: '1.1rem', fontWeight: '600', margin: '0 0 16px' }}>Doanh thu theo tháng</h2>
              <div className="report-months" style={{ display: 'flex', alignItems: 'flex-end', gap: '12px', height: '180px' }}>
                {revenueData.byMonth.map((m) => {
                  const max = Math.max(...revenueData.byMonth.map((x) => x.revenue), 1);
                  return (
                    <div key={m.month} style={{ flex: 1, textAlign: 'center', minWidth: 0 }} title={renderPrice(m.revenue)}>
                      <div style={{ height: `${Math.max(2, (m.revenue / max) * 140)}px`, background: 'var(--brand-700)', borderRadius: '8px 8px 0 0' }} />
                      <div style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: '4px' }}>{m.month}</div>
                    </div>
                  );
                })}
              </div>
              {revenueData.byMethod?.length > 0 && (
                <div style={{ marginTop: '20px', display: 'flex', gap: '24px', flexWrap: 'wrap', fontSize: '0.9rem' }}>
                  {revenueData.byMethod.map((m) => (
                    <div key={m.method}><strong>{METHOD_LABEL[m.method] || m.method}</strong>: {renderPrice(m.revenue)} ({m.payments} khoản)</div>
                  ))}
                </div>
              )}
              <p style={{ fontSize: '0.8rem', color: '#9ca3af', margin: '12px 0 0' }}>Doanh thu không tính tiền cọc bảo đảm.</p>
            </div>
          )}

          {/* Bảng chi tiết doanh thu theo tháng (byMonth) */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '10px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
              overflow: 'hidden',
            }}
          >
            <div style={{ padding: '18px 20px', borderBottom: '1px solid #e5e7eb' }}>
              <h2 style={{ fontSize: '1.1rem', fontWeight: '600', color: '#111827', margin: 0 }}>
                Chi Tiết Doanh Thu Theo Tháng
              </h2>
            </div>

            {!revenueData?.byMonth || revenueData.byMonth.length === 0 ? (
              <div style={{ padding: '40px 20px', textAlign: 'center', color: '#6b7280' }}>
                Không có dữ liệu doanh thu trong khoảng thời gian này.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="record-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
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
                      <th style={{ padding: '14px 20px' }}>Tháng</th>
                      <th style={{ padding: '14px 20px' }}>Doanh Thu</th>
                      <th style={{ padding: '14px 20px' }}>Số Lượng Đơn</th>
                      <th style={{ padding: '14px 20px' }}>Doanh Thu TB / Đơn</th>
                    </tr>
                  </thead>
                  <tbody style={{ fontSize: '0.9rem', color: '#1f2937' }}>
                    {revenueData.byMonth.map((item, index) => {
                      const avgPerBooking =
                        item.bookings > 0 ? item.revenue / item.bookings : 0;

                      return (
                        <tr
                          key={item.month || index}
                          style={{
                            borderBottom: '1px solid #f3f4f6',
                            transition: 'background-color 0.15s',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f9fafb')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                        >
                          <td style={{ padding: '14px 20px', fontWeight: '600', color: '#1f2937' }}>
                            {item.month}
                          </td>
                          <td data-label="Doanh thu" style={{ padding: '14px 20px', fontWeight: '700', color: '#047857' }}>
                            {renderPrice(item.revenue)}
                          </td>
                          <td data-label="Số đơn" style={{ padding: '14px 20px', color: '#4b5563' }}>
                            {item.bookings} đơn
                          </td>
                          <td data-label="TB / Đơn" style={{ padding: '14px 20px', color: '#6b7280' }}>
                            {renderPrice(avgPerBooking)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* =====================================================================
           TAB 2: BÁO CÁO TỶ LỆ LẤP ĐẦY
           GET /reports/occupancy?from=&to=
           ===================================================================== */
        <div>
          {/* Thẻ thống kê tổng quan lấp đầy */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
              gap: '20px',
              marginBottom: '24px',
            }}
          >
            {/* Card Tổng số xe */}
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '10px',
                padding: '22px',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                borderLeft: '4px solid #6366f1',
              }}
            >
              <div style={{ fontSize: '0.85rem', color: '#6b7280', fontWeight: '600', textTransform: 'uppercase' }}>
                Tổng Số Xe Trong Hệ Thống
              </div>
              <div style={{ fontSize: '1.8rem', fontWeight: '800', color: '#4338ca', marginTop: '8px' }}>
                {occupancyData?.totalCars || 0} xe
              </div>
              <div style={{ fontSize: '0.8rem', color: '#9ca3af', marginTop: '4px' }}>
                Tổng số lượng phương tiện vận hành
              </div>
            </div>

            {/* Card Tỷ lệ lấp đầy trung bình */}
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '10px',
                padding: '22px',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                borderLeft: '4px solid #f59e0b',
              }}
            >
              <div style={{ fontSize: '0.85rem', color: '#6b7280', fontWeight: '600', textTransform: 'uppercase' }}>
                Tỷ Lệ Lấp Đầy Trung Bình
              </div>
              <div style={{ fontSize: '1.8rem', fontWeight: '800', color: '#b45309', marginTop: '8px' }}>
                {renderPercentage(occupancyData?.avgOccupancyRate)}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#9ca3af', marginTop: '4px' }}>
                Thời gian xe lăn bánh phục vụ khách
              </div>
            </div>
          </div>

          {/* Bảng chi tiết tỷ lệ lấp đầy theo xe (byCar) */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '10px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
              overflow: 'hidden',
            }}
          >
            <div style={{ padding: '18px 20px', borderBottom: '1px solid #e5e7eb' }}>
              <h2 style={{ fontSize: '1.1rem', fontWeight: '600', color: '#111827', margin: 0 }}>
                Hiệu Suất Khai Thác Theo Phương Tiện
              </h2>
            </div>

            {!occupancyData?.byCar || occupancyData.byCar.length === 0 ? (
              <div style={{ padding: '40px 20px', textAlign: 'center', color: '#6b7280' }}>
                Không có dữ liệu tỷ lệ lấp đầy trong khoảng thời gian này.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="record-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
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
                      <th style={{ padding: '14px 20px' }}>Mã Xe</th>
                      <th style={{ padding: '14px 20px' }}>Biển Số Xe</th>
                      <th style={{ padding: '14px 20px' }}>Tỷ Lệ Lấp Đầy</th>
                      <th style={{ padding: '14px 20px', minWidth: '180px' }}>Biểu Đồ Hiệu Suất</th>
                    </tr>
                  </thead>
                  <tbody style={{ fontSize: '0.9rem', color: '#1f2937' }}>
                    {occupancyData.byCar.map((car, index) => {
                      const pctVal = getPercentValue(car.OccupancyRate ?? car.occupancyRate);
                      // Màu sắc thanh biểu đồ dựa theo tỷ lệ lấp đầy
                      const barColor =
                        pctVal >= 70 ? 'var(--brand-700)' : pctVal >= 40 ? '#b45f00' : '#c83636';

                      return (
                        <tr
                          key={car.CarId ?? car.carId ?? car.Id ?? car.id ?? index}
                          style={{
                            borderBottom: '1px solid #f3f4f6',
                            transition: 'background-color 0.15s',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f9fafb')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                        >
                          <td style={{ padding: '14px 20px', fontWeight: '600', color: '#6b7280' }}>
                            #{car.CarId ?? car.carId ?? car.Id ?? car.id}
                          </td>
                          <td data-label="Biển số" style={{ padding: '14px 20px' }}>
                            <span
                              style={{
                                fontFamily: 'monospace',
                                backgroundColor: '#f3f4f6',
                                padding: '4px 8px',
                                borderRadius: '4px',
                                fontSize: '0.875rem',
                                fontWeight: '600',
                                color: '#1f2937',
                              }}
                            >
                              {car.LicensePlate || car.licensePlate || 'N/A'}
                            </span>
                          </td>
                          <td data-label="Tỷ lệ lấp đầy" style={{ padding: '14px 20px', fontWeight: '700', color: barColor }}>
                            {renderPercentage(car.OccupancyRate ?? car.occupancyRate)}
                          </td>
                          <td style={{ padding: '14px 20px' }}>
                            <div
                              style={{
                                width: '100%',
                                backgroundColor: '#e5e7eb',
                                borderRadius: '9999px',
                                height: '10px',
                                overflow: 'hidden',
                              }}
                            >
                              <div
                                style={{
                                  width: `${pctVal}%`,
                                  backgroundColor: barColor,
                                  height: '100%',
                                  borderRadius: '9999px',
                                  transition: 'width 0.4s ease',
                                }}
                              />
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
        </div>
      )}
    </div>
  );
};

export default AdminReportsPage;
