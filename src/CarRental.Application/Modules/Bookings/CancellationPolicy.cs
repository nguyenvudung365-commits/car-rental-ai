using CarRental.Domain.Common;
using CarRental.Domain.Modules.Bookings;

namespace CarRental.Application.Modules.Bookings;

/// <summary>Kết quả áp chính sách hủy cho một đơn tại một thời điểm.</summary>
public record CancellationQuote(
    bool CanCancel,
    string? BlockReason,
    int RefundPercent,
    decimal PaidAmount,
    decimal RefundAmount,
    decimal CancellationFee,
    double HoursBeforeStart,
    string PolicyLabel);

/// <summary>Bậc hoàn tiền: hủy trước giờ nhận xe ít nhất MinHoursBefore giờ thì hoàn RefundPercent%.</summary>
public record CancellationTier(double MinHoursBefore, int RefundPercent, string Label);

/// <summary>
/// Chính sách hủy đơn và hoàn tiền (nội dung chatbot ở ai-service/chat_engine.py phải khớp):
/// - Đơn chưa xác nhận (ChoXacNhan): hoàn 100%.
/// - Cửa hàng (Staff/Admin) hủy: hoàn 100%.
/// - Khách hủy đơn đã xác nhận: theo số giờ còn lại trước giờ nhận xe (bảng Tiers).
/// - Đơn đang thuê, đã trả xe hoặc đã hủy: không hủy được.
/// Chỉ hoàn trên số tiền thuê đã thu; tiền cọc bảo đảm được quyết toán riêng (DepositService).
/// </summary>
public static class CancellationPolicy
{
    public static readonly IReadOnlyList<CancellationTier> Tiers =
    [
        new(168, 100, "Hủy trước 7 ngày trở lên: hoàn 100%"),
        new(72, 70, "Hủy trước 3 đến dưới 7 ngày: hoàn 70%"),
        new(24, 50, "Hủy trước 24 giờ đến dưới 3 ngày: hoàn 50%"),
        new(0, 0, "Hủy dưới 24 giờ trước giờ nhận xe: không hoàn tiền"), // cũng áp dụng khi đã quá giờ nhận xe
    ];

    /// <summary>Tiền thuê khách đã trả (không gồm khoản trừ cọc), trừ các khoản đã hoàn trước đó.</summary>
    public static decimal PaidAmount(Booking booking) =>
        booking.Payments
            .Where(p => !p.IsDeleted && p.Method != PaymentMethod.TruCoc)
            .Where(p => p.Status is PaymentStatus.DaCoc or PaymentStatus.DaThanhToan or PaymentStatus.DaHoanTien)
            .Sum(p => p.Amount);

    public static CancellationQuote Evaluate(Booking booking, DateTime nowUtc, bool byStaff)
    {
        var paid = Math.Max(0, PaidAmount(booking));
        var hours = (booking.StartDate - nowUtc).TotalHours;

        if (booking.Status is BookingStatus.DaHuy or BookingStatus.DaTraXe or BookingStatus.DangThue)
        {
            return new CancellationQuote(false, "Không thể hủy đơn đã hủy, đang thuê hoặc đã hoàn thành.",
                0, paid, 0, 0, hours, "");
        }

        int percent;
        string label;
        if (booking.Status == BookingStatus.ChoXacNhan)
        {
            (percent, label) = (100, "Đơn chưa được xác nhận: hủy miễn phí, hoàn 100%");
        }
        else if (byStaff)
        {
            (percent, label) = (100, "Cửa hàng hủy đơn: hoàn 100%");
        }
        else
        {
            var tier = Tiers.FirstOrDefault(t => hours >= t.MinHoursBefore) ?? Tiers[^1];
            (percent, label) = (tier.RefundPercent, tier.Label);
        }

        var refund = Math.Round(paid * percent / 100m, 0, MidpointRounding.AwayFromZero);
        return new CancellationQuote(true, null, percent, paid, refund, paid - refund, hours, label);
    }

    /// <summary>Hoàn theo phương thức của khoản thanh toán lớn nhất (VNPay → hoàn qua VNPay), mặc định chuyển khoản.</summary>
    public static PaymentMethod RefundMethod(Booking booking) =>
        booking.Payments
            .Where(p => !p.IsDeleted && (p.Status is PaymentStatus.DaCoc or PaymentStatus.DaThanhToan) && p.Method != PaymentMethod.TruCoc)
            .OrderByDescending(p => p.Amount)
            .Select(p => (PaymentMethod?)p.Method)
            .FirstOrDefault() ?? PaymentMethod.ChuyenKhoan;
}
