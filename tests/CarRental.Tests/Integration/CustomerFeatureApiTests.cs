using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Web;
using CarRental.Application.Common;
using CarRental.Application.Modules.Ai;
using CarRental.Application.Modules.Notifications;
using CarRental.Application.Modules.Payments;
using CarRental.Domain.Common;
using CarRental.Domain.Modules.Bookings;
using CarRental.Domain.Modules.Cars;
using CarRental.Tests.Support;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CarRental.Tests.Integration;

/// <summary>Tính năng cho khách và AI: đánh giá, yêu thích, bộ lọc, xe tương tự, hủy hoàn tiền, VNPay, thông báo, chatbot, giá động.</summary>
public sealed class CustomerFeatureApiTests : IClassFixture<ApiFixture>
{
    private const string Secret = "VNPAYTESTSECRET0123456789";
    private readonly ApiFixture _fx;
    public CustomerFeatureApiTests(ApiFixture fx) => _fx = fx;

    // ----------------------------------------------------------------- helpers

    private static string Uniq(string p) => p + Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();

    private static async Task<JsonElement> Json(HttpResponseMessage r) => await r.Content.ReadFromJsonAsync<JsonElement>();

    private static async Task<string?> Code(HttpResponseMessage r) =>
        (await Json(r)).TryGetProperty("code", out var c) ? c.GetString() : null;

    private async Task<int> Car(CarType type = CarType.Sedan, string? brand = null, int seats = 5, decimal price = 700_000,
        Transmission? tx = Transmission.SoTuDong, FuelType? fuel = FuelType.Xang, CarStatus status = CarStatus.SanSang)
    {
        await using var db = _fx.NewContext();
        var c = new Car
        {
            CarType = type, Brand = brand ?? Uniq("Brand"), Model = "M", LicensePlate = Uniq("51A-"), Seats = seats, CarAgeYears = 1,
            BasePricePerDay = price, Transmission = tx, FuelType = fuel, Status = status
        };
        db.Cars.Add(c);
        await db.SaveChangesAsync();
        return c.Id;
    }

    private async Task<int> Booking(int carId, int customerId, BookingStatus status, DateTime start, DateTime end,
        decimal total = 1_000_000, decimal paid = 0, PaymentMethod method = PaymentMethod.ChuyenKhoan)
    {
        await using var db = _fx.NewContext();
        var b = new Booking
        {
            CustomerId = customerId, CarId = carId, StartDate = start, EndDate = end, FinalPricePerDay = total, TotalPrice = total,
            Status = status, CorrelationId = Guid.NewGuid().ToString()
        };
        if (paid > 0) b.Payments.Add(new Payment { Amount = paid, Method = method, Status = PaymentStatus.DaThanhToan, PaidAt = DateTime.UtcNow });
        db.Bookings.Add(b);
        await db.SaveChangesAsync();
        return b.Id;
    }

    private static async Task<HttpClient> Login(WebApplicationFactory<Program> factory, string email)
    {
        var c = factory.CreateClient();
        var r = await c.PostAsJsonAsync("/api/auth/login", new { Email = email, Password = ApiFixture.Password });
        r.EnsureSuccessStatusCode();
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (await Json(r)).GetProperty("Token").GetString());
        return c;
    }

    private WebApplicationFactory<Program> WithServices(Action<IServiceCollection> configure, params (string Key, string Value)[] settings) =>
        _fx.Factory!.WithWebHostBuilder(b =>
        {
            foreach (var (k, v) in settings) b.UseSetting(k, v);
            b.ConfigureTestServices(configure);
        });

    private sealed class CaptureQueue : INotificationQueue
    {
        public List<NotificationMessage> Items { get; } = [];
        public void Enqueue(NotificationMessage message) { lock (Items) Items.Add(message); }
    }

    // ----------------------------------------------------------------- 6. Đánh giá

    [LocalDbFact]
    public async Task Review_only_after_return_once_per_booking_and_hidden_reviews_excluded()
    {
        var carId = await Car();
        var (custId, email) = await _fx.SeedUser(UserRole.Customer);
        var done = await Booking(carId, custId, BookingStatus.DaTraXe, DateTime.UtcNow.AddDays(-5), DateTime.UtcNow.AddDays(-3));
        var active = await Booking(carId, custId, BookingStatus.DaXacNhan, DateTime.UtcNow.AddDays(10), DateTime.UtcNow.AddDays(12));
        var (otherId, _) = await _fx.SeedUser(UserRole.Customer);
        var others = await Booking(carId, otherId, BookingStatus.DaTraXe, DateTime.UtcNow.AddDays(-9), DateTime.UtcNow.AddDays(-8));
        var c = await _fx.LoginAs(email);

        var r = await c.PostAsJsonAsync($"/api/bookings/{done}/review", new { Rating = 4, Comment = "  Xe sạch  " });
        Assert.Equal(HttpStatusCode.Created, r.StatusCode);
        var review = await Json(r);
        Assert.Equal("Xe sạch", review.GetProperty("Comment").GetString());

        r = await c.PostAsJsonAsync($"/api/bookings/{done}/review", new { Rating = 5 });
        Assert.Equal(("REVIEW_EXISTS", HttpStatusCode.Conflict), (await Code(r), r.StatusCode));
        r = await c.PostAsJsonAsync($"/api/bookings/{active}/review", new { Rating = 5 });
        Assert.Equal("REVIEW_NOT_ALLOWED", await Code(r));
        r = await c.PostAsJsonAsync($"/api/bookings/{others}/review", new { Rating = 5 });
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        r = await c.PostAsJsonAsync($"/api/bookings/{done}/review", new { Rating = 6 });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);

        // Khách khác đánh giá 2 sao → trung bình 3
        var c2 = await _fx.LoginAs((await _fx.NewContext().Customers.SingleAsync(x => x.Id == otherId)).Email);
        Assert.Equal(HttpStatusCode.Created, (await c2.PostAsJsonAsync($"/api/bookings/{others}/review", new { Rating = 2 })).StatusCode);

        var anon = _fx.Anonymous();
        var list = await Json(await anon.GetAsync($"/api/cars/{carId}/reviews"));
        Assert.Equal(2, list.GetProperty("Total").GetInt32());
        Assert.Equal(3.0, list.GetProperty("Summary").GetProperty("Average").GetDouble());
        Assert.Equal(1, list.GetProperty("Summary").GetProperty("Distribution").GetProperty("4").GetInt32());
        var car = await Json(await anon.GetAsync($"/api/cars/{carId}"));
        Assert.Equal((3.0, 2), (car.GetProperty("AverageRating").GetDouble(), car.GetProperty("ReviewCount").GetInt32()));

        // Ẩn đánh giá 2 sao: khách không được ẩn, nhân viên ẩn → trung bình còn 4
        var lowId = (await Json(await anon.GetAsync($"/api/cars/{carId}/reviews"))).GetProperty("Items").EnumerateArray()
            .Single(i => i.GetProperty("Rating").GetInt32() == 2).GetProperty("Id").GetInt32();
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PutAsJsonAsync($"/api/reviews/{lowId}/visibility", new { Hidden = true })).StatusCode);
        var staff = await _fx.As(UserRole.Staff);
        Assert.Equal(HttpStatusCode.OK, (await staff.PutAsJsonAsync($"/api/reviews/{lowId}/visibility", new { Hidden = true })).StatusCode);
        list = await Json(await anon.GetAsync($"/api/cars/{carId}/reviews"));
        Assert.Equal((1, 4.0), (list.GetProperty("Total").GetInt32(), list.GetProperty("Summary").GetProperty("Average").GetDouble()));

        var mine = await Json(await c.GetAsync("/api/reviews/mine"));
        Assert.Equal(done, mine.EnumerateArray().Single().GetProperty("BookingId").GetInt32());
    }

    // ----------------------------------------------------------------- 11. Yêu thích + xe tương tự

    [LocalDbFact]
    public async Task Favorites_are_idempotent_and_per_user()
    {
        var carId = await Car();
        var pending = await Car(status: CarStatus.ChoDuyet);
        var c = await _fx.As(UserRole.Customer);

        Assert.Equal(HttpStatusCode.NoContent, (await c.PutAsync($"/api/favorites/{carId}", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await c.PutAsync($"/api/favorites/{carId}", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await c.PutAsync($"/api/favorites/{pending}", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await c.PutAsync("/api/favorites/999999", null)).StatusCode);

        Assert.Equal([carId], (await Json(await c.GetAsync("/api/favorites/ids"))).EnumerateArray().Select(e => e.GetInt32()));
        Assert.Equal(carId, (await Json(await c.GetAsync("/api/favorites"))).EnumerateArray().Single().GetProperty("Id").GetInt32());

        var other = await _fx.As(UserRole.Customer);
        Assert.Empty((await Json(await other.GetAsync("/api/favorites/ids"))).EnumerateArray());

        Assert.Equal(HttpStatusCode.NoContent, (await c.DeleteAsync($"/api/favorites/{carId}")).StatusCode);
        Assert.Empty((await Json(await c.GetAsync("/api/favorites/ids"))).EnumerateArray());
        Assert.Equal(HttpStatusCode.Unauthorized, (await _fx.Anonymous().GetAsync("/api/favorites")).StatusCode);
    }

    [LocalDbFact]
    public async Task Similar_cars_prefer_same_segment_and_exclude_self()
    {
        var brand = Uniq("Sim");
        var target = await Car(CarType.MPV, brand, 7, 900_000);
        var twin = await Car(CarType.MPV, Uniq("X"), 7, 900_000);
        var tiny = await Car(CarType.Hatchback, Uniq("Y"), 4, 400_000, Transmission.SoSan, FuelType.Dien);

        var list = await Json(await _fx.Anonymous().GetAsync($"/api/cars/{target}/similar?take=12"));
        var ids = list.EnumerateArray().Select(e => e.GetProperty("Car").GetProperty("Id").GetInt32()).ToList();
        Assert.DoesNotContain(target, ids);
        Assert.DoesNotContain(tiny, ids);
        Assert.Equal(twin, ids[0]);
        Assert.Equal(HttpStatusCode.NotFound, (await _fx.Anonymous().GetAsync("/api/cars/999999/similar")).StatusCode);
    }

    // ----------------------------------------------------------------- 9. Bộ lọc nâng cao

    [LocalDbFact]
    public async Task Advanced_filters_and_sort()
    {
        var brand = Uniq("Flt");
        var cheap = await Car(CarType.SUV, brand, 7, 800_000, Transmission.SoTuDong, FuelType.Dau);
        var pricey = await Car(CarType.SUV, brand, 7, 1_200_000, Transmission.SoTuDong, FuelType.Dau);
        await Car(CarType.SUV, brand, 5, 900_000, Transmission.SoSan, FuelType.Xang);
        var anon = _fx.Anonymous();

        async Task<List<int>> Ids(string q) =>
            (await Json(await anon.GetAsync($"/api/cars?Brand={brand}&PageSize=50&{q}"))).GetProperty("items").EnumerateArray()
            .Select(e => e.GetProperty("Id").GetInt32()).ToList();

        Assert.Equal(3, (await Ids("")).Count);
        Assert.Equal([cheap, pricey], await Ids("Transmission=SoTuDong&FuelType=Dau&MinSeats=7&SortBy=price_asc"));
        Assert.Equal([pricey, cheap], await Ids("Transmission=2&MinSeats=6&SortBy=price_desc"));
        Assert.Single(await Ids("MaxSeats=5"));
        Assert.Contains(brand, (await Json(await anon.GetAsync("/api/cars/brands"))).EnumerateArray().Select(e => e.GetString()));

        Assert.Equal(HttpStatusCode.BadRequest, (await anon.GetAsync("/api/cars?SortBy=hack")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await anon.GetAsync("/api/cars?MinSeats=7&MaxSeats=4")).StatusCode);
    }

    // ----------------------------------------------------------------- 7. Hủy và hoàn tiền

    [LocalDbFact]
    public async Task Cancel_refunds_by_policy_and_records_negative_refund_payment()
    {
        var carId = await Car();
        var (custId, email) = await _fx.SeedUser(UserRole.Customer);
        var id = await Booking(carId, custId, BookingStatus.DaXacNhan, DateTime.UtcNow.AddDays(5), DateTime.UtcNow.AddDays(7), paid: 1_000_000);
        var c = await _fx.LoginAs(email);

        var preview = await Json(await c.GetAsync($"/api/bookings/{id}/cancel-preview"));
        Assert.Equal((70, 700_000m), (preview.GetProperty("RefundPercent").GetInt32(), preview.GetProperty("RefundAmount").GetDecimal()));
        Assert.Equal(4, preview.GetProperty("Tiers").GetArrayLength());

        var r = await c.PostAsJsonAsync($"/api/bookings/{id}/cancel", new { Reason = "đổi kế hoạch" });
        var dto = await Json(r);
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal(("DaHuy", 70, 700_000m), (dto.GetProperty("Status").GetString(), dto.GetProperty("RefundPercent").GetInt32(), dto.GetProperty("RefundAmount").GetDecimal()));

        var pays = await Json(await c.GetAsync($"/api/bookings/{id}/payments"));
        Assert.Equal(700_000m, pays.GetProperty("RefundedAmount").GetDecimal());
        Assert.Equal(0m, pays.GetProperty("AmountDue").GetDecimal());
        Assert.Contains(pays.GetProperty("Items").EnumerateArray(), p => p.GetProperty("Status").GetString() == "DaHoanTien" && p.GetProperty("Amount").GetDecimal() == -700_000m);

        // Không hủy lần hai, không xem trước đơn của người khác
        Assert.Equal(HttpStatusCode.Conflict, (await c.PostAsJsonAsync($"/api/bookings/{id}/cancel", new { Reason = "x" })).StatusCode);
        var other = await _fx.As(UserRole.Customer);
        Assert.Equal(HttpStatusCode.Forbidden, (await other.GetAsync($"/api/bookings/{id}/cancel-preview")).StatusCode);
    }

    [LocalDbFact]
    public async Task Staff_cancel_refunds_in_full_even_last_minute()
    {
        var carId = await Car();
        var (custId, _) = await _fx.SeedUser(UserRole.Customer);
        var id = await Booking(carId, custId, BookingStatus.DaXacNhan, DateTime.UtcNow.AddHours(5), DateTime.UtcNow.AddDays(2), paid: 600_000, method: PaymentMethod.VnPay);
        var staff = await _fx.As(UserRole.Staff);

        var dto = await Json(await staff.PostAsJsonAsync($"/api/bookings/{id}/cancel", new { Reason = "xe hỏng" }));
        Assert.Equal((100, 600_000m), (dto.GetProperty("RefundPercent").GetInt32(), dto.GetProperty("RefundAmount").GetDecimal()));
        await using var db = _fx.NewContext();
        var refund = await db.Payments.SingleAsync(p => p.BookingId == id && p.Status == PaymentStatus.DaHoanTien);
        Assert.Equal(PaymentMethod.VnPay, refund.Method);
    }

    // ----------------------------------------------------------------- 8. VNPay

    private WebApplicationFactory<Program> VnPayFactory(bool confirmOnReturn = false) => WithServices(_ => { },
        ("VnPay:TmnCode", "TESTTMN1"), ("VnPay:HashSecret", Secret), ("VnPay:ConfirmOnReturn", confirmOnReturn.ToString()));

    private static List<KeyValuePair<string, string>> GatewayCallback(string paymentUrl, string responseCode = "00", string? amount = null, string? secret = null)
    {
        var q = HttpUtility.ParseQueryString(new Uri(paymentUrl).Query);
        var data = new Dictionary<string, string>
        {
            ["vnp_TmnCode"] = q["vnp_TmnCode"]!,
            ["vnp_TxnRef"] = q["vnp_TxnRef"]!,
            ["vnp_Amount"] = amount ?? q["vnp_Amount"]!,
            ["vnp_OrderInfo"] = q["vnp_OrderInfo"]!,
            ["vnp_ResponseCode"] = responseCode,
            ["vnp_TransactionStatus"] = responseCode == "00" ? "00" : "02",
            ["vnp_TransactionNo"] = "14123456",
            ["vnp_BankCode"] = "NCB",
            ["vnp_PayDate"] = "20261120120000",
        };
        var query = VnPaySigner.BuildQuery(data);
        return [.. data, new(VnPaySigner.HashKey, VnPaySigner.Sign(query, secret ?? Secret)), new(VnPaySigner.HashTypeKey, "HmacSHA512")];
    }

    private static string ToQuery(IEnumerable<KeyValuePair<string, string>> pairs) =>
        string.Join("&", pairs.Select(p => $"{Uri.EscapeDataString(p.Key)}={Uri.EscapeDataString(p.Value)}"));

    [LocalDbFact]
    public async Task VnPay_ipn_marks_paid_once_and_rejects_bad_signature_or_amount()
    {
        var factory = VnPayFactory();
        var carId = await Car();
        var (custId, email) = await _fx.SeedUser(UserRole.Customer);
        var id = await Booking(carId, custId, BookingStatus.DaXacNhan, DateTime.UtcNow.AddDays(3), DateTime.UtcNow.AddDays(4), total: 700_000);
        var c = await Login(factory, email);
        var anon = factory.CreateClient();

        var r = await c.PostAsync($"/api/bookings/{id}/payments/vnpay", null);
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        var checkout = await Json(r);
        var url = checkout.GetProperty("PaymentUrl").GetString()!;
        Assert.StartsWith("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?", url);
        Assert.Contains("vnp_Amount=70000000", url);
        Assert.True(VnPaySigner.Verify(HttpUtility.ParseQueryString(new Uri(url).Query).AllKeys
            .Select(k => new KeyValuePair<string, string>(k!, HttpUtility.ParseQueryString(new Uri(url).Query)[k]!)), Secret));
        var paymentId = checkout.GetProperty("PaymentId").GetInt32();

        async Task<string> Ipn(IEnumerable<KeyValuePair<string, string>> q) =>
            (await Json(await anon.GetAsync("/api/payments/vnpay/ipn?" + ToQuery(q)))).GetProperty("RspCode").GetString()!;

        Assert.Equal("97", await Ipn(GatewayCallback(url, secret: "WRONG")));
        Assert.Equal("04", await Ipn(GatewayCallback(url, amount: "100")));
        Assert.Equal("00", await Ipn(GatewayCallback(url)));
        Assert.Equal("02", await Ipn(GatewayCallback(url))); // gửi lại cùng IPN: không ghi thêm

        await using (var db = _fx.NewContext())
        {
            var p = await db.Payments.AsNoTracking().SingleAsync(x => x.Id == paymentId);
            Assert.Equal((PaymentStatus.DaThanhToan, "14123456"), (p.Status, p.GatewayTransactionNo));
            Assert.Equal(1, await db.Payments.CountAsync(x => x.BookingId == id));
        }

        var ret = await Json(await anon.GetAsync("/api/payments/vnpay/return?" + ToQuery(GatewayCallback(url))));
        Assert.True(ret.GetProperty("Success").GetBoolean());
        Assert.Equal(id, ret.GetProperty("BookingId").GetInt32());

        // Đã trả đủ → không tạo thanh toán mới
        Assert.Equal("NOTHING_TO_PAY", await Code(await c.PostAsync($"/api/bookings/{id}/payments/vnpay", null)));
    }

    [LocalDbFact]
    public async Task VnPay_failed_payment_stays_unpaid_and_retry_replaces_attempt()
    {
        var factory = VnPayFactory();
        var carId = await Car();
        var (custId, email) = await _fx.SeedUser(UserRole.Customer);
        var id = await Booking(carId, custId, BookingStatus.DaXacNhan, DateTime.UtcNow.AddDays(3), DateTime.UtcNow.AddDays(4), total: 500_000);
        var c = await Login(factory, email);
        var anon = factory.CreateClient();

        var first = await Json(await c.PostAsync($"/api/bookings/{id}/payments/vnpay", null));
        var url1 = first.GetProperty("PaymentUrl").GetString()!;
        var ipn = await Json(await anon.GetAsync("/api/payments/vnpay/ipn?" + ToQuery(GatewayCallback(url1, "24"))));
        Assert.Equal("00", ipn.GetProperty("RspCode").GetString());
        var ret = await Json(await anon.GetAsync("/api/payments/vnpay/return?" + ToQuery(GatewayCallback(url1, "24"))));
        Assert.False(ret.GetProperty("Success").GetBoolean());
        Assert.Equal("Bạn đã hủy giao dịch.", ret.GetProperty("Message").GetString());

        // Thử lại: lần cũ bị thay, số tiền vẫn là toàn bộ đơn
        var second = await Json(await c.PostAsync($"/api/bookings/{id}/payments/vnpay", null));
        Assert.Equal(500_000m, second.GetProperty("Amount").GetDecimal());
        await using var db = _fx.NewContext();
        var rows = await db.Payments.AsNoTracking().Where(p => p.BookingId == id).ToListAsync();
        Assert.Equal(PaymentStatus.ChuaThanhToan, rows.Single(p => p.Id == first.GetProperty("PaymentId").GetInt32()).Status);
        Assert.Single(rows, p => !p.IsDeleted);
        Assert.Equal("24", rows.Single(p => p.IsDeleted).GatewayResponseCode);

        // Khách khác không thanh toán hộ được; đơn chưa xác nhận không thanh toán online
        var other = await Login(factory, (await _fx.SeedUser(UserRole.Customer)).Email);
        Assert.Equal(HttpStatusCode.Forbidden, (await other.PostAsync($"/api/bookings/{id}/payments/vnpay", null)).StatusCode);
        var pendingId = await Booking(carId, custId, BookingStatus.ChoXacNhan, DateTime.UtcNow.AddDays(20), DateTime.UtcNow.AddDays(21));
        Assert.Equal("INVALID_STATUS", await Code(await c.PostAsync($"/api/bookings/{pendingId}/payments/vnpay", null)));
    }

    [LocalDbFact]
    public async Task VnPay_not_configured_returns_clear_error()
    {
        var carId = await Car();
        var (custId, email) = await _fx.SeedUser(UserRole.Customer);
        var id = await Booking(carId, custId, BookingStatus.DaXacNhan, DateTime.UtcNow.AddDays(3), DateTime.UtcNow.AddDays(4));
        var c = await _fx.LoginAs(email);
        Assert.Equal("PAYMENT_GATEWAY_NOT_CONFIGURED", await Code(await c.PostAsync($"/api/bookings/{id}/payments/vnpay", null)));
    }

    // ----------------------------------------------------------------- 12. Thông báo

    [LocalDbFact]
    public async Task Booking_lifecycle_enqueues_notifications_and_reminder_runs_once()
    {
        var capture = new CaptureQueue();
        var factory = WithServices(s => { s.RemoveAll<INotificationQueue>(); s.AddSingleton<INotificationQueue>(capture); });
        var carId = await Car();
        var (custId, email) = await _fx.SeedUser(UserRole.Customer);
        var c = await Login(factory, email);

        var start = DateTime.UtcNow.Date.AddDays(30);
        var r = await c.PostAsJsonAsync("/api/bookings", new { CarId = carId, StartDate = start, EndDate = start.AddDays(2) });
        Assert.Equal(HttpStatusCode.Created, r.StatusCode);
        var bookingId = (await Json(r)).GetProperty("Id").GetInt32();
        var staff = await Login(factory, (await _fx.SeedUser(UserRole.Staff)).Email);
        Assert.Equal(HttpStatusCode.OK, (await staff.PostAsync($"/api/bookings/{bookingId}/confirm", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await c.PostAsJsonAsync($"/api/bookings/{bookingId}/cancel", new { Reason = "x" })).StatusCode);

        var mine = capture.Items.Where(m => m.Email == email).Select(m => m.Kind).ToList();
        Assert.Equal(["booking_created", "booking_confirmed", "booking_cancelled"], mine);

        // Nhắc trả xe: đơn đang thuê hết hạn trong 10 giờ
        var renting = await Booking(carId, custId, BookingStatus.DangThue, DateTime.UtcNow.AddDays(-1), DateTime.UtcNow.AddHours(10));
        using (var scope = factory.Services.CreateScope())
        {
            var job = scope.ServiceProvider.GetRequiredService<ReturnReminderJob>();
            Assert.True(await job.RunOnceAsync(DateTime.UtcNow) >= 1);
            Assert.Equal(0, await job.RunOnceAsync(DateTime.UtcNow));
        }
        Assert.Single(capture.Items, m => m.Kind == "return_reminder" && m.Email == email);
        await using var db = _fx.NewContext();
        Assert.NotNull((await db.Bookings.AsNoTracking().SingleAsync(b => b.Id == renting)).ReturnReminderSentAt);
    }

    // ----------------------------------------------------------------- 20. Chatbot

    private sealed class FakeChat(Func<AiChatRequest, AiChatResult?> reply) : IAiChatClient
    {
        public AiChatRequest? Last { get; private set; }
        public Task<AiChatResult?> ChatAsync(AiChatRequest request, CancellationToken ct = default)
        {
            Last = request;
            return Task.FromResult(reply(request));
        }
    }

    [LocalDbFact]
    public async Task Chat_proxy_sends_catalog_with_busy_dates_and_filters_suggestions()
    {
        var carId = await Car(CarType.MPV, Uniq("Chat"), 7, 850_000);
        var (custId, _) = await _fx.SeedUser(UserRole.Customer);
        var start = DateTime.UtcNow.Date.AddDays(10);
        await Booking(carId, custId, BookingStatus.DaXacNhan, start, start.AddDays(2));
        var fake = new FakeChat(_ => new AiChatResult("Bạn thử xe này nhé", [carId, 999999], "rule_based"));
        var factory = WithServices(s => { s.RemoveAll<IAiChatClient>(); s.AddSingleton<IAiChatClient>(fake); });
        var anon = factory.CreateClient();

        var r = await anon.PostAsJsonAsync("/api/ai/chat", new { Message = "xe 7 chỗ", History = new[] { new { Role = "user", Content = "chào" } } });
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        var body = await Json(r);
        Assert.False(body.GetProperty("IsError").GetBoolean());
        Assert.Equal([carId], body.GetProperty("SuggestedCars").EnumerateArray().Select(e => e.GetProperty("Id").GetInt32()));

        var sent = fake.Last!.Cars.Single(c => c.Id == carId);
        Assert.Equal(850_000m, sent.PricePerDay);
        Assert.Equal(start, Assert.Single(sent.Busy).Start);
        Assert.Single(fake.Last.History);

        Assert.Equal(HttpStatusCode.BadRequest, (await anon.PostAsJsonAsync("/api/ai/chat", new { Message = "" })).StatusCode);
    }

    [LocalDbFact]
    public async Task Chat_reports_error_flag_when_ai_down()
    {
        var factory = WithServices(s => { s.RemoveAll<IAiChatClient>(); s.AddSingleton<IAiChatClient>(new FakeChat(_ => null)); });
        var body = await Json(await factory.CreateClient().PostAsJsonAsync("/api/ai/chat", new { Message = "hello" }));
        Assert.True(body.GetProperty("IsError").GetBoolean());
    }

    // ----------------------------------------------------------------- 21. Giá động theo nhu cầu

    private sealed class CapturingAi : IAiPricingClient
    {
        public PredictPriceRequest? Last { get; private set; }
        public Task<PredictPriceResult> PredictPriceAsync(PredictPriceRequest request, CancellationToken ct = default)
        {
            Last = request;
            return Task.FromResult(new PredictPriceResult(request.BasePricePerDay * 1.2m, false));
        }
    }

    [LocalDbFact]
    public async Task Estimate_sends_demand_ratio_of_same_car_type()
    {
        // Loại Pickup dùng riêng cho test này: 2 xe, 1 xe đã kín lịch → nhu cầu 0,5
        await using (var db = _fx.NewContext())
        {
            foreach (var car in db.Cars.Where(c => c.CarType == CarType.Pickup)) car.Status = CarStatus.NgungHoatDong;
            await db.SaveChangesAsync();
        }
        var busyCar = await Car(CarType.Pickup);
        var freeCar = await Car(CarType.Pickup, price: 800_000);
        var (custId, _) = await _fx.SeedUser(UserRole.Customer);
        var start = DateTime.UtcNow.Date.AddDays(40);
        await Booking(busyCar, custId, BookingStatus.DaXacNhan, start, start.AddDays(3));
        var ai = new CapturingAi();
        var factory = WithServices(s => { s.RemoveAll<IAiPricingClient>(); s.AddSingleton<IAiPricingClient>(ai); });

        var client = await Login(factory, (await _fx.SeedUser(UserRole.Customer)).Email);
        var r = await client.PostAsJsonAsync("/api/bookings/estimate", new { CarId = freeCar, StartDate = start.AddDays(1), EndDate = start.AddDays(2) });
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal(0.5, ai.Last!.DemandRatio);
        Assert.Equal(960_000m, (await Json(r)).GetProperty("FinalPricePerDay").GetDecimal());
    }
}
