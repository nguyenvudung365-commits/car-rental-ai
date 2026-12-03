using System.Globalization;
using CarRental.Application.Common;
using CarRental.Application.Modules.Bookings;
using CarRental.Application.Modules.Notifications;
using CarRental.Domain.Common;
using CarRental.Domain.Modules.Bookings;
using Microsoft.Extensions.Logging;

namespace CarRental.Application.Modules.Payments;

public record VnPayCheckoutDto(int PaymentId, int BookingId, decimal Amount, string TxnRef, string PaymentUrl, DateTime ExpiresAt);

/// <summary>Phản hồi IPN đúng định dạng VNPay yêu cầu.</summary>
public record VnPayIpnResult(string RspCode, string Message);

/// <summary>Kết quả hiển thị trên trang return. Trạng thái thanh toán đọc từ DB (do IPN ghi), không tin tham số URL.</summary>
public record VnPayReturnDto(
    bool ValidSignature,
    bool Success,
    string? ResponseCode,
    string Message,
    int? BookingId,
    int? PaymentId,
    decimal Amount,
    string? PaymentStatus);

public interface IOnlinePaymentRepository
{
    /// <summary>Tìm theo mã TxnRef (gồm cả lần thanh toán đã bị thay), kèm Booking.Customer và Booking.Car.</summary>
    Task<Payment?> FindByTxnRefAsync(string txnRef);

    /// <summary>UPDATE có điều kiện Status = ChuaThanhToan → DaThanhToan. False nếu đã được xử lý trước đó (IPN gửi lặp/đồng thời).</summary>
    Task<bool> TryMarkPaidAsync(int paymentId, string? gatewayTransactionNo, string responseCode, DateTime paidAtUtc);

    Task RecordGatewayResponseAsync(int paymentId, string responseCode, string? gatewayTransactionNo);
}

/// <summary>
/// Thanh toán online qua VNPay:
/// 1. Khách tạo yêu cầu → server tính số tiền từ booking, tạo Payment ChuaThanhToan, trả URL đã ký.
/// 2. VNPay gọi IPN → kiểm chữ ký, số tiền, idempotent → DaThanhToan (thất bại/hủy giữ ChuaThanhToan).
/// 3. Trang return chỉ hiển thị kết quả (trừ khi bật ConfirmOnReturn cho môi trường local).
/// </summary>
public class OnlinePaymentService
{
    private readonly IBookingRepository _bookings;
    private readonly IOnlinePaymentRepository _payments;
    private readonly IUnitOfWork _unitOfWork;
    private readonly VnPayOptions _options;
    private readonly INotificationQueue? _notifications;
    private readonly ILogger<OnlinePaymentService>? _log;

    public OnlinePaymentService(IBookingRepository bookings, IOnlinePaymentRepository payments, IUnitOfWork unitOfWork,
        VnPayOptions options, INotificationQueue? notifications = null, ILogger<OnlinePaymentService>? log = null)
    {
        _bookings = bookings;
        _payments = payments;
        _unitOfWork = unitOfWork;
        _options = options;
        _notifications = notifications;
        _log = log;
    }

    public async Task<VnPayCheckoutDto> CreateVnPayCheckoutAsync(int bookingId, int customerId, string? clientIp)
    {
        if (!_options.IsConfigured)
            throw new ConflictException("PAYMENT_GATEWAY_NOT_CONFIGURED", "Cổng thanh toán online chưa được cấu hình. Vui lòng thanh toán tại quầy.");

        var booking = await _bookings.GetByIdAsync(bookingId, includeDetails: true)
            ?? throw new NotFoundException("Booking", bookingId);
        if (booking.CustomerId != customerId)
            throw new ForbiddenException("Không có quyền thanh toán booking này");
        if (booking.Status is not (BookingStatus.DaXacNhan or BookingStatus.DangThue or BookingStatus.DaTraXe))
            throw new ConflictException("INVALID_STATUS", "Chỉ thanh toán online cho đơn đã được xác nhận");

        // Lần thanh toán online trước chưa xong (khách đóng tab, hết hạn...) thì thay bằng lần mới.
        var now = DateTime.UtcNow;
        foreach (var stale in booking.Payments.Where(p => !p.IsDeleted && p.Method == PaymentMethod.VnPay && p.Status == PaymentStatus.ChuaThanhToan))
        {
            stale.IsDeleted = true;
            stale.UpdatedAt = now;
        }

        var amount = Math.Round(RentalService.AmountDue(booking), 0);
        if (amount <= 0)
            throw new ConflictException("NOTHING_TO_PAY", "Đơn không còn khoản nào cần thanh toán");

        var txnRef = $"CR{booking.Id}T{now:yyMMddHHmmssfff}{Random.Shared.Next(100, 999)}";
        var payment = new Payment
        {
            BookingId = booking.Id,
            Amount = amount,
            Method = PaymentMethod.VnPay,
            Status = PaymentStatus.ChuaThanhToan,
            TransactionCode = txnRef,
            CreatedAt = now
        };
        booking.Payments.Add(payment);
        await _unitOfWork.SaveChangesAsync();

        var expires = now.AddMinutes(_options.ExpireMinutes);
        var parameters = new Dictionary<string, string>
        {
            ["vnp_Version"] = _options.Version,
            ["vnp_Command"] = "pay",
            ["vnp_TmnCode"] = _options.TmnCode,
            ["vnp_Amount"] = ((long)(amount * 100)).ToString(CultureInfo.InvariantCulture),
            ["vnp_CurrCode"] = "VND",
            ["vnp_TxnRef"] = txnRef,
            ["vnp_OrderInfo"] = $"Thanh toan don thue xe {booking.Id}",
            ["vnp_OrderType"] = "other",
            ["vnp_Locale"] = _options.Locale,
            ["vnp_ReturnUrl"] = _options.ReturnUrl,
            ["vnp_IpAddr"] = string.IsNullOrWhiteSpace(clientIp) ? "127.0.0.1" : clientIp,
            ["vnp_CreateDate"] = VnPaySigner.VnTime(now),
            ["vnp_ExpireDate"] = VnPaySigner.VnTime(expires),
        };
        var url = VnPaySigner.BuildPaymentUrl(_options.BaseUrl, parameters, _options.HashSecret);
        return new VnPayCheckoutDto(payment.Id, booking.Id, amount, txnRef, url, expires);
    }

    public async Task<VnPayIpnResult> ProcessIpnAsync(IReadOnlyList<KeyValuePair<string, string>> query)
    {
        if (!_options.IsConfigured) return new("99", "Gateway not configured");
        if (!VnPaySigner.Verify(query, _options.HashSecret)) return new("97", "Invalid signature");

        string? Get(string key) => query.FirstOrDefault(kv => kv.Key == key).Value;
        var txnRef = Get("vnp_TxnRef");
        if (string.IsNullOrEmpty(txnRef)) return new("01", "Order not found");

        var payment = await _payments.FindByTxnRefAsync(txnRef);
        if (payment is null || payment.Method != PaymentMethod.VnPay) return new("01", "Order not found");

        if (!long.TryParse(Get("vnp_Amount"), NumberStyles.None, CultureInfo.InvariantCulture, out var raw) || raw != (long)(payment.Amount * 100))
            return new("04", "Invalid amount");

        if (payment.Status != PaymentStatus.ChuaThanhToan) return new("02", "Order already confirmed");

        var responseCode = Get("vnp_ResponseCode") ?? "";
        var transactionNo = Get("vnp_TransactionNo");
        var success = responseCode == "00" && Get("vnp_TransactionStatus") == "00";
        if (!success)
        {
            // Thất bại/khách hủy: giữ ChuaThanhToan, chỉ lưu mã phản hồi để đối soát.
            await _payments.RecordGatewayResponseAsync(payment.Id, responseCode, transactionNo);
            _log?.LogInformation("VNPay IPN thất bại {TxnRef} mã {Code}", txnRef, responseCode);
            return new("00", "Confirm Success");
        }

        if (!await _payments.TryMarkPaidAsync(payment.Id, transactionNo, responseCode, DateTime.UtcNow))
            return new("02", "Order already confirmed");

        _log?.LogInformation("VNPay IPN thành công {TxnRef} đơn {BookingId}", txnRef, payment.BookingId);
        var b = payment.Booking;
        if (_notifications is not null && b?.Customer is not null)
        {
            _notifications.Enqueue(NotificationTemplates.PaymentSucceeded(
                b.Customer.FullName, b.Customer.Email, b.Customer.PhoneNumber, b.Id,
                b.Car is null ? "" : $"{b.Car.Brand} {b.Car.Model}", payment.Amount, transactionNo ?? txnRef));
        }
        return new("00", "Confirm Success");
    }

    public async Task<VnPayReturnDto> GetReturnResultAsync(IReadOnlyList<KeyValuePair<string, string>> query)
    {
        string? Get(string key) => query.FirstOrDefault(kv => kv.Key == key).Value;
        var valid = _options.IsConfigured && VnPaySigner.Verify(query, _options.HashSecret);
        var code = Get("vnp_ResponseCode");
        if (!valid)
            return new VnPayReturnDto(false, false, code, "Chữ ký không hợp lệ, không thể xác nhận giao dịch.", null, null, 0, null);

        if (_options.ConfirmOnReturn)
            await ProcessIpnAsync(query); // chỉ dùng khi chạy local không nhận được IPN

        var payment = await _payments.FindByTxnRefAsync(Get("vnp_TxnRef") ?? "");
        if (payment is null)
            return new VnPayReturnDto(true, false, code, "Không tìm thấy giao dịch.", null, null, 0, null);

        var paid = payment.Status == PaymentStatus.DaThanhToan;
        var message = paid
            ? "Thanh toán thành công."
            : code == "00"
                ? "VNPay báo giao dịch thành công, hệ thống đang chờ xác nhận từ cổng thanh toán. Vui lòng tải lại sau ít phút."
                : VnPaySigner.Describe(code);
        return new VnPayReturnDto(true, paid, code, message, payment.BookingId, payment.Id, payment.Amount, payment.Status.ToString());
    }
}
