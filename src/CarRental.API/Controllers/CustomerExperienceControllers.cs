using CarRental.API.Authorization;
using CarRental.API.DependencyInjection;
using CarRental.API.Security;
using CarRental.Application.Modules.Ai;
using CarRental.Application.Modules.Bookings;
using CarRental.Application.Modules.Cars;
using CarRental.Application.Modules.Engagement;
using CarRental.Application.Modules.Payments;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace CarRental.API.Controllers;

/// <summary>Đánh giá xe và chấm sao.</summary>
[ApiController]
public class ReviewsController : ControllerBase
{
    private readonly ReviewService _reviews;
    public ReviewsController(ReviewService reviews) => _reviews = reviews;

    /// <summary>Công khai: đánh giá của một xe kèm điểm trung bình và phân bố số sao.</summary>
    [AllowAnonymous]
    [HttpGet("api/cars/{carId:int}/reviews")]
    public async Task<ActionResult<CarReviewsDto>> ForCar(int carId, int page = 1, int pageSize = 10)
        => Ok(await _reviews.GetForCarAsync(carId, page, pageSize));

    /// <summary>Khách đánh giá đơn của mình sau khi trả xe (mỗi đơn một lần).</summary>
    [Authorize]
    [HttpPost("api/bookings/{bookingId:int}/review")]
    public async Task<ActionResult<ReviewDto>> Create(int bookingId, CreateReviewRequest request)
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();
        var dto = await _reviews.CreateAsync(userId.Value, bookingId, request);
        return CreatedAtAction(nameof(ForCar), new { carId = dto.CarId }, dto);
    }

    [Authorize]
    [HttpGet("api/reviews/mine")]
    public async Task<ActionResult<List<ReviewDto>>> Mine()
    {
        var userId = User.UserId();
        return userId is null ? Unauthorized() : Ok(await _reviews.GetMineAsync(userId.Value));
    }

    /// <summary>Kiểm duyệt: xem mọi đánh giá (gồm bị ẩn).</summary>
    [Authorize(Roles = AppRoles.StaffOrAdmin)]
    [HttpGet("api/reviews")]
    public async Task<ActionResult<ReviewPageDto>> List(int? carId, int page = 1, int pageSize = 20)
        => Ok(await _reviews.ListAsync(carId, page, pageSize));

    [Authorize(Roles = AppRoles.StaffOrAdmin)]
    [HttpPut("api/reviews/{id:int}/visibility")]
    public async Task<ActionResult<ReviewDto>> SetVisibility(int id, SetReviewVisibilityRequest request)
        => Ok(await _reviews.SetHiddenAsync(id, request.Hidden));
}

/// <summary>Xe yêu thích của người dùng đang đăng nhập.</summary>
[ApiController]
[Authorize]
[Route("api/favorites")]
public class FavoritesController : ControllerBase
{
    private readonly FavoriteService _favorites;
    public FavoritesController(FavoriteService favorites) => _favorites = favorites;

    [HttpGet]
    public async Task<ActionResult<List<CarDto>>> Cars()
    {
        var userId = User.UserId();
        return userId is null ? Unauthorized() : Ok(await _favorites.GetCarsAsync(userId.Value));
    }

    [HttpGet("ids")]
    public async Task<ActionResult<List<int>>> Ids()
    {
        var userId = User.UserId();
        return userId is null ? Unauthorized() : Ok(await _favorites.GetIdsAsync(userId.Value));
    }

    [HttpPut("{carId:int}")]
    public async Task<IActionResult> Add(int carId)
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();
        await _favorites.AddAsync(userId.Value, carId);
        return NoContent();
    }

    [HttpDelete("{carId:int}")]
    public async Task<IActionResult> Remove(int carId)
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();
        await _favorites.RemoveAsync(userId.Value, carId);
        return NoContent();
    }
}

/// <summary>Danh sách hãng (cho bộ lọc) và gợi ý xe tương tự.</summary>
[ApiController]
public class CarDiscoveryController : ControllerBase
{
    private readonly ICarService _cars;
    public CarDiscoveryController(ICarService cars) => _cars = cars;

    [HttpGet("api/cars/brands")]
    public async Task<ActionResult<List<string>>> Brands() => Ok(await _cars.GetBrandsAsync());

    [HttpGet("api/cars/{id:int}/similar")]
    public async Task<ActionResult<List<SimilarCarDto>>> Similar(int id, int take = 4)
        => Ok(await _cars.GetSimilarAsync(id, take, includePending: User.IsStaffOrAdmin()));
}

/// <summary>Xem trước số tiền được hoàn trước khi hủy đơn.</summary>
[ApiController]
[Authorize]
public class BookingCancellationController : ControllerBase
{
    private readonly CancellationService _cancellation;
    public BookingCancellationController(CancellationService cancellation) => _cancellation = cancellation;

    [HttpGet("api/bookings/{id:int}/cancel-preview")]
    public async Task<ActionResult<CancelPreviewDto>> Preview(int id)
    {
        if (!User.TryOwnerFilter(out var customerId)) return Unauthorized();
        return Ok(await _cancellation.PreviewAsync(id, customerId));
    }
}

/// <summary>Thanh toán online qua VNPay.</summary>
[ApiController]
public class OnlinePaymentsController : ControllerBase
{
    private readonly OnlinePaymentService _payments;
    public OnlinePaymentsController(OnlinePaymentService payments) => _payments = payments;

    /// <summary>Khách tạo giao dịch VNPay cho đơn của mình; số tiền do server tính từ đơn.</summary>
    [Authorize]
    [HttpPost("api/bookings/{bookingId:int}/payments/vnpay")]
    public async Task<ActionResult<VnPayCheckoutDto>> Checkout(int bookingId)
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();
        var ip = HttpContext.Connection.RemoteIpAddress;
        var clientIp = ip is null || System.Net.IPAddress.IsLoopback(ip) ? "127.0.0.1" : ip.MapToIPv4().ToString();
        return Ok(await _payments.CreateVnPayCheckoutAsync(bookingId, userId.Value, clientIp));
    }

    /// <summary>IPN: VNPay gọi server-to-server. Trả {RspCode, Message} theo đặc tả VNPay.</summary>
    [AllowAnonymous]
    [HttpGet("api/payments/vnpay/ipn")]
    public async Task<ActionResult<VnPayIpnResult>> Ipn()
        => Ok(await _payments.ProcessIpnAsync(QueryPairs()));

    /// <summary>Trang kết quả trên frontend gửi nguyên query VNPay trả về để hiển thị trạng thái.</summary>
    [AllowAnonymous]
    [HttpGet("api/payments/vnpay/return")]
    public async Task<ActionResult<VnPayReturnDto>> Return()
        => Ok(await _payments.GetReturnResultAsync(QueryPairs()));

    private List<KeyValuePair<string, string>> QueryPairs() =>
        Request.Query.Select(q => new KeyValuePair<string, string>(q.Key, q.Value.ToString())).ToList();
}

/// <summary>Chatbot tư vấn chọn xe.</summary>
[ApiController]
public class AiController : ControllerBase
{
    private readonly AiChatService _chat;
    public AiController(AiChatService chat) => _chat = chat;

    [AllowAnonymous]
    [EnableRateLimiting(CustomerExperienceRegistration.ChatRateLimitPolicy)]
    [HttpPost("api/ai/chat")]
    public async Task<ActionResult<ChatReplyDto>> Chat(ChatRequestDto request, CancellationToken ct)
        => Ok(await _chat.ChatAsync(request, Request.Headers["X-Correlation-Id"].ToString(), ct));
}
