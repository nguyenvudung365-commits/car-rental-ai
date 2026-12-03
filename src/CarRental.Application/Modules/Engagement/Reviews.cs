using System.ComponentModel.DataAnnotations;
using CarRental.Application.Common;
using CarRental.Application.Modules.Bookings;
using CarRental.Domain.Common;
using CarRental.Domain.Modules.Engagement;

namespace CarRental.Application.Modules.Engagement;

public record CreateReviewRequest(
    [Range(1, 5)] int Rating,
    [StringLength(1000)] string? Comment);

public record SetReviewVisibilityRequest(bool Hidden);

/// <summary>Đánh giá hiển thị công khai: tên người đánh giá được rút gọn (ví dụ "An N.").</summary>
public record ReviewDto(int Id, int BookingId, int CarId, string CarName, int Rating, string? Comment, string ReviewerName, DateTime CreatedAt, bool IsHidden);

public record ReviewSummaryDto(double? Average, int Count, IReadOnlyDictionary<int, int> Distribution);

public record CarReviewsDto(List<ReviewDto> Items, int Total, ReviewSummaryDto Summary);

public record ReviewPageDto(List<ReviewDto> Items, int Total);

public interface IReviewRepository
{
    Task<bool> ExistsForBookingAsync(int bookingId);
    Task AddAsync(CarReview review);
    Task<CarReview?> GetByIdAsync(int id);
    /// <summary>Kèm Customer và Car, mới nhất trước.</summary>
    Task<(List<CarReview> Items, int Total)> GetPageAsync(int? carId, int? customerId, bool includeHidden, int page, int pageSize);
    /// <summary>Số lượt theo từng mức sao (bỏ đánh giá bị ẩn).</summary>
    Task<Dictionary<int, int>> GetDistributionAsync(int carId);
}

public class ReviewService
{
    public const int MaxPageSize = 50;

    private readonly IReviewRepository _reviews;
    private readonly IBookingRepository _bookings;
    private readonly IUnitOfWork _unitOfWork;

    public ReviewService(IReviewRepository reviews, IBookingRepository bookings, IUnitOfWork unitOfWork)
    {
        _reviews = reviews;
        _bookings = bookings;
        _unitOfWork = unitOfWork;
    }

    /// <summary>Khách đánh giá đơn của mình sau khi đã trả xe, mỗi đơn một lần.</summary>
    public async Task<ReviewDto> CreateAsync(int customerId, int bookingId, CreateReviewRequest request)
    {
        if (request.Rating is < 1 or > 5)
            throw new BadRequestException("INVALID_RATING", "Số sao phải từ 1 đến 5.");

        var booking = await _bookings.GetByIdAsync(bookingId, includeDetails: true)
            ?? throw new NotFoundException("Booking", bookingId);
        if (booking.CustomerId != customerId)
            throw new ForbiddenException("Không có quyền đánh giá đơn này");
        if (booking.Status != BookingStatus.DaTraXe)
            throw new ConflictException("REVIEW_NOT_ALLOWED", "Chỉ đánh giá được sau khi đã trả xe.");
        if (await _reviews.ExistsForBookingAsync(bookingId))
            throw new ConflictException("REVIEW_EXISTS", "Bạn đã đánh giá đơn này.");

        var review = new CarReview
        {
            BookingId = bookingId,
            CarId = booking.CarId,
            CustomerId = customerId,
            Rating = request.Rating,
            Comment = string.IsNullOrWhiteSpace(request.Comment) ? null : request.Comment.Trim(),
            Customer = booking.Customer,
            Car = booking.Car
        };
        await _reviews.AddAsync(review);
        try
        {
            await _unitOfWork.SaveChangesAsync();
        }
        catch (Exception)
        {
            // Hai request đồng thời: chỉ mục duy nhất BookingId chặn bản thứ hai.
            if (await _reviews.ExistsForBookingAsync(bookingId))
                throw new ConflictException("REVIEW_EXISTS", "Bạn đã đánh giá đơn này.");
            throw;
        }
        return ToDto(review);
    }

    public async Task<CarReviewsDto> GetForCarAsync(int carId, int page, int pageSize)
    {
        var (items, total) = await _reviews.GetPageAsync(carId, null, includeHidden: false, Math.Max(1, page), Math.Clamp(pageSize, 1, MaxPageSize));
        var dist = await _reviews.GetDistributionAsync(carId);
        var count = dist.Values.Sum();
        double? avg = count == 0 ? null : Math.Round(dist.Sum(kv => kv.Key * kv.Value) / (double)count, 2);
        var full = Enumerable.Range(1, 5).ToDictionary(i => i, i => dist.GetValueOrDefault(i));
        return new CarReviewsDto(items.Select(ToDto).ToList(), total, new ReviewSummaryDto(avg, count, full));
    }

    public async Task<List<ReviewDto>> GetMineAsync(int customerId)
        => (await _reviews.GetPageAsync(null, customerId, includeHidden: true, 1, 500)).Items.Select(ToDto).ToList();

    /// <summary>Staff/Admin xem mọi đánh giá (gồm cả bị ẩn) để kiểm duyệt.</summary>
    public async Task<ReviewPageDto> ListAsync(int? carId, int page, int pageSize)
    {
        var (items, total) = await _reviews.GetPageAsync(carId, null, includeHidden: true, Math.Max(1, page), Math.Clamp(pageSize, 1, MaxPageSize));
        return new ReviewPageDto(items.Select(ToDto).ToList(), total);
    }

    public async Task<ReviewDto> SetHiddenAsync(int id, bool hidden)
    {
        var review = await _reviews.GetByIdAsync(id) ?? throw new NotFoundException("Review", id);
        review.IsHidden = hidden;
        review.UpdatedAt = DateTime.UtcNow;
        await _unitOfWork.SaveChangesAsync();
        return ToDto(review);
    }

    /// <summary>"Nguyễn Văn An" → "An N.": hiển thị công khai mà không lộ họ tên đầy đủ.</summary>
    public static string MaskName(string? fullName)
    {
        var parts = (fullName ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0) return "Khách hàng";
        return parts.Length == 1 ? parts[0] : $"{parts[^1]} {char.ToUpperInvariant(parts[0][0])}.";
    }

    private static ReviewDto ToDto(CarReview r) => new(
        r.Id, r.BookingId, r.CarId, r.Car is null ? "" : $"{r.Car.Brand} {r.Car.Model}", r.Rating, r.Comment,
        MaskName(r.Customer?.FullName), r.CreatedAt, r.IsHidden);
}
