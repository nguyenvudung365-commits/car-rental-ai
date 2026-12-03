using System.Web;
using CarRental.Application.Modules.Ai;
using CarRental.Application.Modules.Bookings;
using CarRental.Application.Modules.Cars;
using CarRental.Application.Modules.Customers;
using CarRental.Application.Modules.Engagement;
using CarRental.Application.Modules.Notifications;
using CarRental.Application.Modules.Payments;
using CarRental.Domain.Common;
using CarRental.Domain.Modules.Bookings;
using CarRental.Domain.Modules.Cars;
using CarRental.Domain.Modules.Customers;
using Moq;

namespace CarRental.Tests.Unit;

public class CancellationPolicyTests
{
    private static readonly DateTime Now = new(2026, 11, 20, 8, 0, 0, DateTimeKind.Utc);

    private static Booking Booking(BookingStatus status, double hoursBefore, params Payment[] payments) => new()
    {
        Id = 1, Status = status, StartDate = Now.AddHours(hoursBefore), EndDate = Now.AddHours(hoursBefore + 48),
        TotalPrice = 1_000_000, Payments = payments.ToList()
    };

    private static Payment Paid(decimal amount, PaymentMethod method = PaymentMethod.ChuyenKhoan, PaymentStatus status = PaymentStatus.DaThanhToan)
        => new() { Amount = amount, Method = method, Status = status };

    [Theory]
    [InlineData(24 * 8, 100)]
    [InlineData(24 * 7, 100)]
    [InlineData(24 * 5, 70)]
    [InlineData(24 * 3, 70)]
    [InlineData(48, 50)]
    [InlineData(24, 50)]
    [InlineData(10, 0)]
    [InlineData(-5, 0)]
    public void Customer_cancel_of_confirmed_booking_follows_tiers(double hours, int expectedPercent)
    {
        var q = CancellationPolicy.Evaluate(Booking(BookingStatus.DaXacNhan, hours, Paid(1_000_000)), Now, byStaff: false);
        Assert.True(q.CanCancel);
        Assert.Equal(expectedPercent, q.RefundPercent);
        Assert.Equal(1_000_000m * expectedPercent / 100, q.RefundAmount);
        Assert.Equal(1_000_000m - q.RefundAmount, q.CancellationFee);
    }

    [Fact]
    public void Unconfirmed_or_staff_cancel_refunds_everything()
    {
        Assert.Equal(100, CancellationPolicy.Evaluate(Booking(BookingStatus.ChoXacNhan, 2, Paid(500_000)), Now, false).RefundPercent);
        Assert.Equal(100, CancellationPolicy.Evaluate(Booking(BookingStatus.DaXacNhan, 2, Paid(500_000)), Now, true).RefundPercent);
    }

    [Theory]
    [InlineData(BookingStatus.DangThue)]
    [InlineData(BookingStatus.DaTraXe)]
    [InlineData(BookingStatus.DaHuy)]
    public void Cannot_cancel_after_pickup_or_twice(BookingStatus status)
    {
        var q = CancellationPolicy.Evaluate(Booking(status, 100, Paid(500_000)), Now, false);
        Assert.False(q.CanCancel);
        Assert.Equal(0, q.RefundAmount);
    }

    [Fact]
    public void Paid_amount_ignores_unpaid_deleted_and_deposit_deductions()
    {
        var booking = Booking(BookingStatus.DaXacNhan, 24 * 10,
            Paid(300_000),
            Paid(200_000, PaymentMethod.VnPay),
            Paid(999_000, status: PaymentStatus.ChuaThanhToan),
            Paid(50_000, PaymentMethod.TruCoc),
            new Payment { Amount = 400_000, Method = PaymentMethod.VnPay, Status = PaymentStatus.DaThanhToan, IsDeleted = true });
        Assert.Equal(500_000, CancellationPolicy.PaidAmount(booking));
        Assert.Equal(PaymentMethod.ChuyenKhoan, CancellationPolicy.RefundMethod(booking));
    }

    [Fact]
    public void Refund_rounds_to_whole_dong()
    {
        var q = CancellationPolicy.Evaluate(Booking(BookingStatus.DaXacNhan, 24 * 4, Paid(333_333)), Now, false);
        Assert.Equal(233_333, q.RefundAmount); // 70% của 333.333 = 233.333,1
    }
}

public class VnPaySignerTests
{
    private const string Secret = "TESTSECRET0123456789";

    private static Dictionary<string, string> Parse(string url) =>
        HttpUtility.ParseQueryString(new Uri(url).Query).AllKeys.ToDictionary(k => k!, k => HttpUtility.ParseQueryString(new Uri(url).Query)[k]!);

    [Fact]
    public void Built_url_verifies_and_is_sorted()
    {
        var url = VnPaySigner.BuildPaymentUrl("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html", new Dictionary<string, string>
        {
            ["vnp_TxnRef"] = "CR1T1",
            ["vnp_Amount"] = "70000000",
            ["vnp_OrderInfo"] = "Thanh toan don thue xe 1",
            ["vnp_Command"] = "pay",
            ["vnp_Empty"] = "",
        }, Secret);

        var query = new Uri(url).Query.TrimStart('?');
        Assert.StartsWith("vnp_Amount=70000000&vnp_Command=pay&vnp_OrderInfo=Thanh+toan+don+thue+xe+1&vnp_TxnRef=CR1T1&vnp_SecureHash=", query);
        Assert.DoesNotContain("vnp_Empty", query);
        Assert.True(VnPaySigner.Verify(Parse(url), Secret));
    }

    [Fact]
    public void Tampered_or_unsigned_data_is_rejected()
    {
        var url = VnPaySigner.BuildPaymentUrl("https://x/pay", new Dictionary<string, string> { ["vnp_Amount"] = "100", ["vnp_TxnRef"] = "A" }, Secret);
        var q = Parse(url);

        var tampered = new Dictionary<string, string>(q) { ["vnp_Amount"] = "1" };
        Assert.False(VnPaySigner.Verify(tampered, Secret));
        Assert.False(VnPaySigner.Verify(q, "WRONG-SECRET"));
        q.Remove(VnPaySigner.HashKey);
        Assert.False(VnPaySigner.Verify(q, Secret));
    }

    [Fact]
    public void Signature_is_hmac_sha512_hex()
    {
        // Giá trị tính độc lập bằng Python: hmac.new(b"TESTSECRET0123456789", b"a=1", hashlib.sha512).hexdigest()
        Assert.Equal(
            "e37860c05e46ffd186f07e6f13a42e0ca0b4d3a7d2c173540e957b250eab131627aa8fb5634fa0bfa50acbd75734ccecb1360cc9b18aaa4198d97635ad189a57",
            VnPaySigner.Sign("a=1", Secret));
        Assert.NotEqual(VnPaySigner.Sign("a=1", Secret), VnPaySigner.Sign("a=2", Secret));
    }

    [Fact]
    public void Options_treat_placeholders_as_not_configured()
    {
        Assert.False(new VnPayOptions().IsConfigured);
        Assert.False(new VnPayOptions { TmnCode = "ABC", HashSecret = "CHANGE_ME_secret" }.IsConfigured);
        Assert.True(new VnPayOptions { TmnCode = "ABC", HashSecret = "real" }.IsConfigured);
    }
}

public class SimilarCarsAndReviewTests
{
    private static Car C(int id, CarType type, int seats, decimal price, Transmission? tx = Transmission.SoTuDong, string brand = "Toyota")
        => new() { Id = id, CarType = type, Seats = seats, BasePricePerDay = price, Transmission = tx, FuelType = FuelType.Xang, Brand = brand };

    [Fact]
    public void Same_segment_scores_higher_than_different()
    {
        var target = C(1, CarType.SUV, 7, 1_000_000);
        var close = SimilarCars.Score(target, C(2, CarType.SUV, 7, 1_050_000, brand: "Kia"));
        var far = SimilarCars.Score(target, C(3, CarType.Hatchback, 4, 450_000, Transmission.SoSan));
        Assert.True(close.Score > far.Score);
        Assert.True(close.Score >= SimilarCars.MinScore);
        Assert.True(far.Score < SimilarCars.MinScore);
        Assert.Contains("Cùng phân khúc", close.Reasons);
    }

    [Fact]
    public void Good_rating_breaks_ties()
    {
        var target = C(1, CarType.Sedan, 5, 700_000);
        var other = C(2, CarType.Sedan, 5, 700_000);
        Assert.True(SimilarCars.Score(target, other, new CarRatingStat(5, 10)).Score > SimilarCars.Score(target, other, new CarRatingStat(2, 10)).Score);
    }

    [Theory]
    [InlineData("Nguyễn Văn An", "An N.")]
    [InlineData("Linh", "Linh")]
    [InlineData("", "Khách hàng")]
    [InlineData(null, "Khách hàng")]
    public void Reviewer_name_is_masked(string? full, string expected) => Assert.Equal(expected, ReviewService.MaskName(full));
}

public class NotificationTests
{
    private sealed class CaptureQueue : INotificationQueue
    {
        public List<NotificationMessage> Items { get; } = [];
        public void Enqueue(NotificationMessage message) => Items.Add(message);
    }

    private static BookingDto Dto(int id = 7) => new(id, 3, "Khách", 2, "Kia Morning", "51A", new DateTime(2026, 12, 1), new DateTime(2026, 12, 3),
        2, null, 500_000, 1_000_000, false, "ChoXacNhan", null, null, DateTime.UtcNow, RefundPercent: 70, RefundAmount: 700_000);

    [Fact]
    public void Templates_html_encode_user_data()
    {
        var msg = NotificationTemplates.BookingCreated("<script>x</script>", "a@b.vn", null, 1, "<b>Car</b>", DateTime.Today, DateTime.Today.AddDays(1), 1);
        Assert.DoesNotContain("<script>", msg.HtmlBody);
        Assert.Contains("&lt;script&gt;", msg.HtmlBody);
        Assert.Contains("&lt;b&gt;Car&lt;/b&gt;", msg.HtmlBody);
    }

    [Fact]
    public async Task Decorator_enqueues_after_create_confirm_cancel()
    {
        var inner = new Mock<IBookingService>();
        inner.Setup(i => i.CreateAsync(3, It.IsAny<CreateBookingRequest>())).ReturnsAsync(Dto());
        inner.Setup(i => i.ConfirmAsync(7)).ReturnsAsync(Dto());
        inner.Setup(i => i.CancelAsync(7, "r")).ReturnsAsync(Dto());
        var customers = new Mock<ICustomerRepository>();
        customers.Setup(c => c.GetByIdAsync(3)).ReturnsAsync(new Customer { Id = 3, FullName = "An", Email = "an@x.vn", PhoneNumber = "0901234567" });
        var queue = new CaptureQueue();
        var sut = new BookingNotificationDecorator(inner.Object, customers.Object, queue);

        await sut.CreateAsync(3, new CreateBookingRequest(2, DateTime.Today, DateTime.Today.AddDays(1), null));
        await sut.ConfirmAsync(7);
        await sut.CancelAsync(7, "r");

        Assert.Equal(["booking_created", "booking_confirmed", "booking_cancelled"], queue.Items.Select(i => i.Kind));
        Assert.All(queue.Items, m => Assert.Equal("an@x.vn", m.Email));
        Assert.Contains("70%", queue.Items[2].HtmlBody);
    }

    [Fact]
    public async Task Decorator_never_fails_the_business_operation()
    {
        var inner = new Mock<IBookingService>();
        inner.Setup(i => i.ConfirmAsync(7)).ReturnsAsync(Dto());
        var customers = new Mock<ICustomerRepository>();
        customers.Setup(c => c.GetByIdAsync(It.IsAny<int>())).ThrowsAsync(new InvalidOperationException("db down"));
        var dto = await new BookingNotificationDecorator(inner.Object, customers.Object, new CaptureQueue()).ConfirmAsync(7);
        Assert.Equal(7, dto.Id);
    }

    [Fact]
    public async Task Reminder_job_marks_and_enqueues_once()
    {
        var booking = new Booking { Id = 5, EndDate = DateTime.UtcNow.AddHours(5), Car = new Car { Brand = "Kia", Model = "K3" },
            Customer = new Customer { FullName = "An", Email = "an@x.vn" } };
        var repo = new Mock<IReminderRepository>();
        repo.Setup(r => r.GetDueForReturnReminderAsync(It.IsAny<DateTime>(), It.IsAny<DateTime>())).ReturnsAsync([booking]);
        var uow = new Mock<CarRental.Application.Common.IUnitOfWork>();
        var queue = new CaptureQueue();

        var count = await new ReturnReminderJob(repo.Object, uow.Object, queue).RunOnceAsync(DateTime.UtcNow);

        Assert.Equal(1, count);
        Assert.NotNull(booking.ReturnReminderSentAt);
        Assert.Equal("return_reminder", Assert.Single(queue.Items).Kind);
        uow.Verify(u => u.SaveChangesAsync(default), Times.Once);
    }
}

public class AiChatServiceTests
{
    private static CatalogCarDto Car(int id) => new(id, "Kia", "Morning", CarType.Hatchback, 4, Transmission.SoTuDong, FuelType.Xang,
        450_000, "cars/a.webp", 4.5, 2, [new BusyRangeDto(new DateTime(2026, 12, 1), new DateTime(2026, 12, 3))]);

    [Fact]
    public async Task Maps_suggested_ids_to_catalog_and_drops_unknown()
    {
        var catalog = new Mock<ICarCatalogQuery>();
        catalog.Setup(c => c.GetCatalogAsync(It.IsAny<DateTime>(), It.IsAny<DateTime>())).ReturnsAsync([Car(1), Car(2)]);
        AiChatRequest? sent = null;
        var client = new Mock<IAiChatClient>();
        client.Setup(c => c.ChatAsync(It.IsAny<AiChatRequest>(), It.IsAny<CancellationToken>()))
            .Callback<AiChatRequest, CancellationToken>((r, _) => sent = r)
            .ReturnsAsync(new AiChatResult("Gợi ý", [2, 999, 2], "gemini"));

        var history = Enumerable.Range(0, 10).Select(i => new ChatTurnDto("user", new string('x', 800))).ToList();
        var reply = await new AiChatService(catalog.Object, client.Object).ChatAsync(new ChatRequestDto(" xe 4 chỗ ", history), "cid");

        Assert.False(reply.IsError);
        Assert.Equal([2], reply.SuggestedCars.Select(c => c.Id));
        Assert.Equal("xe 4 chỗ", sent!.Message);
        Assert.Equal(AiChatService.MaxHistory, sent.History.Count);
        Assert.All(sent.History, h => Assert.True(h.Content.Length <= 500));
        Assert.Equal("cid", reply.CorrelationId);
    }

    [Fact]
    public async Task Returns_friendly_error_when_ai_unavailable()
    {
        var catalog = new Mock<ICarCatalogQuery>();
        catalog.Setup(c => c.GetCatalogAsync(It.IsAny<DateTime>(), It.IsAny<DateTime>())).ReturnsAsync([]);
        var client = new Mock<IAiChatClient>();
        client.Setup(c => c.ChatAsync(It.IsAny<AiChatRequest>(), It.IsAny<CancellationToken>())).ReturnsAsync((AiChatResult?)null);

        var reply = await new AiChatService(catalog.Object, client.Object).ChatAsync(new ChatRequestDto("hi"), null);
        Assert.True(reply.IsError);
        Assert.Empty(reply.SuggestedCars);
    }
}
