using CarRental.Domain.Common;
using CarRental.Domain.Modules.Cars;
using CarRental.Domain.Modules.Customers;

namespace CarRental.Domain.Modules.Bookings;

/// <summary>
/// Bảng Booking — đơn thuê xe.
/// Giá chốt theo: FinalPricePerDay = COALESCE(OverridePrice, PredictedPrice, BasePricePerDay), chặn [400.000đ, 1.500.000đ].
/// </summary>
public class Booking : BaseEntity
{
    public int CustomerId { get; set; }

    public Customer? Customer { get; set; }

    public int CarId { get; set; }

    public Car? Car { get; set; }

    public DateTime StartDate { get; set; }

    public DateTime EndDate { get; set; }

    /// <summary>Giá AI dự đoán tại thời điểm đặt (lưu lại để đối soát).</summary>
    public decimal? PredictedPricePerDay { get; set; }

    /// <summary>Giá chốt mỗi ngày sau COALESCE + clamp.</summary>
    public decimal FinalPricePerDay { get; set; }

    public decimal TotalPrice { get; set; }

    /// <summary>True khi AI lỗi/quá timeout và hệ thống dùng giá niêm yết.</summary>
    public bool IsFallback { get; set; }

    public BookingStatus Status { get; set; } = BookingStatus.ChoXacNhan;

    /// <summary>Để trace request giữa .NET và FastAPI.</summary>
    public string? CorrelationId { get; set; }

    public string? Note { get; set; }

    public RentalMode Mode { get; set; } = RentalMode.TheoNgay;

    public bool WithDriver { get; set; }

    public string? DeliveryAddress { get; set; }

    public string? ReturnAddress { get; set; }

    public int? PickupBranchId { get; set; }

    public int? ReturnBranchId { get; set; }

    /// <summary>Thời điểm hủy đơn (UTC).</summary>
    public DateTime? CancelledAt { get; set; }

    /// <summary>Phần trăm hoàn tiền theo chính sách tại thời điểm hủy (0–100).</summary>
    public int? RefundPercent { get; set; }

    /// <summary>Số tiền hoàn cho khách khi hủy (đã trừ phí hủy).</summary>
    public decimal? RefundAmount { get; set; }

    /// <summary>Đã gửi nhắc trả xe (tránh gửi trùng).</summary>
    public DateTime? ReturnReminderSentAt { get; set; }

    public ICollection<Pricing.BookingCharge> Charges { get; set; } = new List<Pricing.BookingCharge>();

    public ICollection<Payment> Payments { get; set; } = new List<Payment>();

    public ReturnRecord? ReturnRecord { get; set; }
}
