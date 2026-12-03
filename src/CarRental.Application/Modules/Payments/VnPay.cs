using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;

namespace CarRental.Application.Modules.Payments;

/// <summary>Cấu hình VNPay (section "VnPay"). TmnCode và HashSecret chỉ đặt bằng biến môi trường/user-secrets.</summary>
public class VnPayOptions
{
    public const string SectionName = "VnPay";

    public string TmnCode { get; set; } = "";
    public string HashSecret { get; set; } = "";
    public string BaseUrl { get; set; } = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
    /// <summary>Trang kết quả trên frontend; VNPay chuyển khách về đây kèm tham số đã ký.</summary>
    public string ReturnUrl { get; set; } = "http://localhost:3000/payment/vnpay-return";
    public string Version { get; set; } = "2.1.0";
    public string Locale { get; set; } = "vn";
    public int ExpireMinutes { get; set; } = 15;

    /// <summary>
    /// Chỉ dùng khi chạy local không có URL công khai cho IPN: cho phép trang kết quả (đã kiểm chữ ký)
    /// ghi nhận thanh toán. Môi trường thật để false và chỉ tin IPN.
    /// </summary>
    public bool ConfirmOnReturn { get; set; }

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(TmnCode) && !string.IsNullOrWhiteSpace(HashSecret)
        && !HashSecret.StartsWith("CHANGE_ME", StringComparison.OrdinalIgnoreCase)
        && !TmnCode.StartsWith("CHANGE_ME", StringComparison.OrdinalIgnoreCase);
}

/// <summary>Ký và kiểm chữ ký theo tài liệu VNPay 2.1.0: sắp tham số theo tên, URL-encode, HMAC-SHA512.</summary>
public static class VnPaySigner
{
    public const string HashKey = "vnp_SecureHash";
    public const string HashTypeKey = "vnp_SecureHashType";

    /// <summary>Chuỗi query đã sắp xếp (bỏ tham số rỗng và tham số chữ ký) – cũng là dữ liệu đem ký.</summary>
    public static string BuildQuery(IEnumerable<KeyValuePair<string, string>> data) =>
        string.Join("&", data
            .Where(kv => !string.IsNullOrEmpty(kv.Value) && kv.Key != HashKey && kv.Key != HashTypeKey)
            .OrderBy(kv => kv.Key, StringComparer.Ordinal)
            .Select(kv => WebUtility.UrlEncode(kv.Key) + "=" + WebUtility.UrlEncode(kv.Value)));

    public static string Sign(string data, string secret)
    {
        var hash = HMACSHA512.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(data));
        return Convert.ToHexStringLower(hash);
    }

    public static string BuildPaymentUrl(string baseUrl, IDictionary<string, string> parameters, string secret)
    {
        var query = BuildQuery(parameters);
        return $"{baseUrl}?{query}&{HashKey}={Sign(query, secret)}";
    }

    /// <summary>Kiểm chữ ký tham số VNPay gửi về (IPN hoặc trang kết quả). Chỉ xét các khóa vnp_*.</summary>
    public static bool Verify(IEnumerable<KeyValuePair<string, string>> query, string secret)
    {
        var list = query.ToList();
        var received = list.FirstOrDefault(kv => kv.Key == HashKey).Value;
        if (string.IsNullOrEmpty(received)) return false;
        var data = BuildQuery(list.Where(kv => kv.Key.StartsWith("vnp_", StringComparison.Ordinal)));
        var expected = Sign(data, secret);
        return CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(received.ToLowerInvariant()));
    }

    /// <summary>VNPay dùng giờ Việt Nam (GMT+7, không có giờ mùa hè).</summary>
    public static string VnTime(DateTime utc) => utc.AddHours(7).ToString("yyyyMMddHHmmss", CultureInfo.InvariantCulture);

    /// <summary>Diễn giải mã phản hồi vnp_ResponseCode cho khách.</summary>
    public static string Describe(string? code) => code switch
    {
        "00" => "Giao dịch thành công.",
        "07" => "Trừ tiền thành công nhưng giao dịch bị nghi ngờ, vui lòng liên hệ cửa hàng.",
        "09" => "Thẻ/tài khoản chưa đăng ký dịch vụ Internet Banking.",
        "10" => "Xác thực thông tin thẻ/tài khoản sai quá 3 lần.",
        "11" => "Đã hết hạn chờ thanh toán. Vui lòng thực hiện lại.",
        "12" => "Thẻ/tài khoản bị khóa.",
        "13" => "Nhập sai mật khẩu xác thực giao dịch (OTP).",
        "24" => "Bạn đã hủy giao dịch.",
        "51" => "Tài khoản không đủ số dư.",
        "65" => "Tài khoản đã vượt hạn mức giao dịch trong ngày.",
        "75" => "Ngân hàng thanh toán đang bảo trì.",
        "79" => "Nhập sai mật khẩu thanh toán quá số lần quy định.",
        _ => "Giao dịch không thành công.",
    };
}
