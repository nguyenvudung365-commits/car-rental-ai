using System.Globalization;
using System.Net;
using CarRental.Domain.Modules.Bookings;

namespace CarRental.Application.Modules.Notifications;

/// <summary>Một thông báo gửi cho khách. Email và SMS đều tùy chọn (thiếu địa chỉ thì bỏ qua kênh đó).</summary>
public record NotificationMessage(
    string Kind,
    string? Email,
    string? Phone,
    string Subject,
    string HtmlBody,
    string SmsText);

/// <summary>Hàng đợi gửi nền: thao tác nghiệp vụ chỉ xếp hàng, không chờ SMTP/SMS và không lỗi theo kênh gửi.</summary>
public interface INotificationQueue
{
    void Enqueue(NotificationMessage message);
}

public interface IEmailSender
{
    Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default);
}

public interface ISmsSender
{
    Task SendAsync(string phone, string text, CancellationToken ct = default);
}

/// <summary>Truy vấn cho nhắc trả xe.</summary>
public interface IReminderRepository
{
    /// <summary>Đơn đang thuê có hạn trả trong [fromUtc, toUtc] và chưa được nhắc (kèm Customer, Car).</summary>
    Task<List<Booking>> GetDueForReturnReminderAsync(DateTime fromUtc, DateTime toUtc);
}

/// <summary>Nội dung thông báo tiếng Việt. Mọi dữ liệu chèn vào HTML đều được encode.</summary>
public static class NotificationTemplates
{
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");

    public static string Money(decimal v) => v.ToString("#,##0", Vi) + " đ";
    private static string Date(DateTime d) => d.ToString("dd/MM/yyyy", Vi);
    private static string H(string? s) => WebUtility.HtmlEncode(s ?? "");

    private static string Layout(string name, string title, string body) => $"""
        <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
          <div style="background:#047857;color:#fff;padding:16px 20px;font-size:18px;font-weight:bold">Car Rental AI</div>
          <div style="padding:20px;color:#111827;line-height:1.6">
            <p>Xin chào {H(name)},</p>
            <h2 style="font-size:18px;margin:12px 0">{H(title)}</h2>
            {body}
            <p style="color:#6b7280;font-size:13px;margin-top:24px">Email gửi tự động, vui lòng không trả lời.</p>
          </div>
        </div>
        """;

    private static string Row(string label, string value) =>
        $"<tr><td style=\"padding:4px 12px 4px 0;color:#6b7280\">{H(label)}</td><td style=\"padding:4px 0;font-weight:bold\">{H(value)}</td></tr>";

    private static string Table(params (string Label, string Value)[] rows) =>
        "<table style=\"border-collapse:collapse\">" + string.Concat(rows.Select(r => Row(r.Label, r.Value))) + "</table>";

    public static NotificationMessage BookingCreated(string name, string? email, string? phone, int bookingId, string car, DateTime start, DateTime end, decimal total) =>
        new("booking_created", email, phone,
            $"Đã nhận đơn đặt xe #{bookingId}",
            Layout(name, $"Đã nhận đơn đặt xe #{bookingId}", Table(
                ("Xe", car), ("Nhận xe", Date(start)), ("Trả xe", Date(end)), ("Tổng tiền", Money(total))) +
                "<p>Đơn đang chờ cửa hàng xác nhận. Chúng tôi sẽ báo cho bạn ngay khi đơn được xác nhận.</p>"),
            $"Car Rental AI: da nhan don #{bookingId} ({car}) {start:dd/MM}-{end:dd/MM}, tong {Money(total)}. Dang cho xac nhan.");

    public static NotificationMessage BookingConfirmed(string name, string? email, string? phone, int bookingId, string car, DateTime start, DateTime end, decimal total) =>
        new("booking_confirmed", email, phone,
            $"Đơn #{bookingId} đã được xác nhận",
            Layout(name, $"Đơn #{bookingId} đã được xác nhận", Table(
                ("Xe", car), ("Nhận xe", Date(start)), ("Trả xe", Date(end)), ("Tổng tiền", Money(total))) +
                "<p>Bạn có thể thanh toán online qua VNPay trong mục <b>Lịch sử thuê</b>. " +
                "Khi nhận xe vui lòng mang CCCD và bằng lái còn hạn.</p>"),
            $"Car Rental AI: don #{bookingId} ({car}) da duoc xac nhan. Nhan xe {start:dd/MM}. Mang CCCD + bang lai khi nhan xe.");

    public static NotificationMessage BookingCancelled(string name, string? email, string? phone, int bookingId, string car, int refundPercent, decimal refundAmount) =>
        new("booking_cancelled", email, phone,
            $"Đơn #{bookingId} đã được hủy",
            Layout(name, $"Đơn #{bookingId} đã được hủy", Table(
                ("Xe", car), ("Tỉ lệ hoàn", $"{refundPercent}%"), ("Số tiền hoàn", Money(refundAmount))) +
                (refundAmount > 0
                    ? "<p>Khoản hoàn tiền được chuyển về phương thức bạn đã thanh toán trong 3–7 ngày làm việc.</p>"
                    : "<p>Đơn chưa có khoản thanh toán nào cần hoàn.</p>")),
            $"Car Rental AI: don #{bookingId} da huy. Hoan {refundPercent}% = {Money(refundAmount)}.");

    public static NotificationMessage PaymentSucceeded(string name, string? email, string? phone, int bookingId, string car, decimal amount, string transactionNo) =>
        new("payment_succeeded", email, phone,
            $"Thanh toán thành công cho đơn #{bookingId}",
            Layout(name, "Thanh toán thành công", Table(
                ("Đơn", $"#{bookingId} – {car}"), ("Số tiền", Money(amount)), ("Mã giao dịch VNPay", transactionNo))),
            $"Car Rental AI: da nhan thanh toan {Money(amount)} cho don #{bookingId}. Ma GD {transactionNo}.");

    public static NotificationMessage ReturnReminder(string name, string? email, string? phone, int bookingId, string car, DateTime end) =>
        new("return_reminder", email, phone,
            $"Nhắc trả xe đơn #{bookingId}",
            Layout(name, "Nhắc lịch trả xe", Table(("Xe", car), ("Hạn trả", Date(end))) +
                "<p>Vui lòng trả xe đúng hạn để tránh phí trễ. Nếu cần thêm thời gian, bạn có thể gửi yêu cầu gia hạn trong mục <b>Lịch sử thuê</b>.</p>"),
            $"Car Rental AI: nhac tra xe don #{bookingId} ({car}) ngay {end:dd/MM}. Tre han se tinh phi.");
}
