using CarRental.Application.Modules.Bookings;
using CarRental.Application.Modules.Customers;
using Microsoft.Extensions.Logging;

namespace CarRental.Application.Modules.Notifications;

/// <summary>
/// Decorator ngoài cùng của IBookingService: sau khi đặt, xác nhận hoặc hủy đơn thành công thì xếp hàng email/SMS cho khách.
/// Lỗi khi soạn thông báo chỉ ghi log, không làm hỏng thao tác nghiệp vụ đã lưu.
/// </summary>
public class BookingNotificationDecorator : IBookingService
{
    private readonly IBookingService _inner;
    private readonly ICustomerRepository _customers;
    private readonly INotificationQueue _queue;
    private readonly ILogger<BookingNotificationDecorator>? _log;

    public BookingNotificationDecorator(IBookingService inner, ICustomerRepository customers, INotificationQueue queue,
        ILogger<BookingNotificationDecorator>? log = null)
    {
        _inner = inner;
        _customers = customers;
        _queue = queue;
        _log = log;
    }

    public async Task<BookingDto> CreateAsync(int customerId, CreateBookingRequest request)
    {
        var dto = await _inner.CreateAsync(customerId, request);
        await NotifyAsync(dto, (name, email, phone) =>
            NotificationTemplates.BookingCreated(name, email, phone, dto.Id, dto.CarName, dto.StartDate, dto.EndDate, dto.TotalPrice));
        return dto;
    }

    public async Task<BookingDto> ConfirmAsync(int id)
    {
        var dto = await _inner.ConfirmAsync(id);
        await NotifyAsync(dto, (name, email, phone) =>
            NotificationTemplates.BookingConfirmed(name, email, phone, dto.Id, dto.CarName, dto.StartDate, dto.EndDate, dto.TotalPrice));
        return dto;
    }

    public async Task<BookingDto> CancelAsync(int id, string? reason)
    {
        var dto = await _inner.CancelAsync(id, reason);
        await NotifyAsync(dto, (name, email, phone) =>
            NotificationTemplates.BookingCancelled(name, email, phone, dto.Id, dto.CarName, dto.RefundPercent ?? 0, dto.RefundAmount ?? 0));
        return dto;
    }

    public Task<(List<BookingDto> Items, int TotalCount)> GetFilteredAsync(BookingFilterRequest filter, int? customerId = null)
        => _inner.GetFilteredAsync(filter, customerId);

    public Task<BookingDto> GetByIdAsync(int id, int? customerId = null) => _inner.GetByIdAsync(id, customerId);

    public Task<BookingEstimateDto> EstimateAsync(EstimateBookingRequest request) => _inner.EstimateAsync(request);

    public Task<List<BookedRangeDto>> GetBookedRangesAsync(int carId) => _inner.GetBookedRangesAsync(carId);

    private async Task NotifyAsync(BookingDto dto, Func<string, string?, string?, NotificationMessage> build)
    {
        try
        {
            var customer = await _customers.GetByIdAsync(dto.CustomerId);
            if (customer is null) return;
            _queue.Enqueue(build(customer.FullName, customer.Email, customer.PhoneNumber));
        }
        catch (Exception ex)
        {
            _log?.LogError(ex, "Không xếp hàng được thông báo cho đơn {BookingId}", dto.Id);
        }
    }
}
