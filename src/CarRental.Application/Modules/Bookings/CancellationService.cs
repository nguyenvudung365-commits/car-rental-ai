using CarRental.Application.Common;

namespace CarRental.Application.Modules.Bookings;

/// <summary>Xem trước số tiền được hoàn nếu hủy đơn ngay bây giờ.</summary>
public record CancelPreviewDto(
    int BookingId,
    bool CanCancel,
    string? BlockReason,
    int RefundPercent,
    decimal PaidAmount,
    decimal RefundAmount,
    decimal CancellationFee,
    double HoursBeforeStart,
    string PolicyLabel,
    IReadOnlyList<CancellationTier> Tiers);

public class CancellationService
{
    private readonly IBookingRepository _bookings;
    public CancellationService(IBookingRepository bookings) => _bookings = bookings;

    /// <param name="customerId">Khách chỉ xem đơn của mình; null = Staff/Admin (áp mức hoàn 100% của cửa hàng).</param>
    public async Task<CancelPreviewDto> PreviewAsync(int bookingId, int? customerId)
    {
        var booking = await _bookings.GetByIdAsync(bookingId, includeDetails: true)
            ?? throw new NotFoundException("Booking", bookingId);
        if (customerId.HasValue && booking.CustomerId != customerId.Value)
            throw new ForbiddenException("Không có quyền xem booking này");

        var q = CancellationPolicy.Evaluate(booking, DateTime.UtcNow, byStaff: customerId is null);
        return new CancelPreviewDto(booking.Id, q.CanCancel, q.BlockReason, q.RefundPercent, q.PaidAmount, q.RefundAmount,
            q.CancellationFee, Math.Round(q.HoursBeforeStart, 1), q.PolicyLabel, CancellationPolicy.Tiers);
    }
}
