using CarRental.Application.Modules.Cars;
using CarRental.Application.Modules.Engagement;
using CarRental.Application.Modules.Notifications;
using CarRental.Application.Modules.Payments;
using CarRental.Domain.Common;
using CarRental.Domain.Modules.Bookings;
using CarRental.Domain.Modules.Engagement;
using Microsoft.EntityFrameworkCore;
using CarEntity = CarRental.Domain.Modules.Cars.Car;

namespace CarRental.Infrastructure.Persistence.Repository;

public class ReviewRepository : IReviewRepository
{
    private readonly ApplicationDbContext _context;
    public ReviewRepository(ApplicationDbContext context) => _context = context;

    private DbSet<CarReview> Reviews => _context.Set<CarReview>();

    public Task<bool> ExistsForBookingAsync(int bookingId) => Reviews.AnyAsync(r => r.BookingId == bookingId);

    public async Task AddAsync(CarReview review) => await Reviews.AddAsync(review);

    public Task<CarReview?> GetByIdAsync(int id) =>
        Reviews.Include(r => r.Customer).Include(r => r.Car).FirstOrDefaultAsync(r => r.Id == id && !r.IsDeleted);

    public async Task<(List<CarReview> Items, int Total)> GetPageAsync(int? carId, int? customerId, bool includeHidden, int page, int pageSize)
    {
        var q = Reviews.AsNoTracking().Where(r => !r.IsDeleted);
        if (carId.HasValue) q = q.Where(r => r.CarId == carId);
        if (customerId.HasValue) q = q.Where(r => r.CustomerId == customerId);
        if (!includeHidden) q = q.Where(r => !r.IsHidden);
        var total = await q.CountAsync();
        var items = await q.Include(r => r.Customer).Include(r => r.Car)
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .ToListAsync();
        return (items, total);
    }

    public Task<Dictionary<int, int>> GetDistributionAsync(int carId) =>
        Reviews.Where(r => r.CarId == carId && !r.IsHidden && !r.IsDeleted)
            .GroupBy(r => r.Rating)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count);
}

public class FavoriteRepository : IFavoriteRepository
{
    private readonly ApplicationDbContext _context;
    public FavoriteRepository(ApplicationDbContext context) => _context = context;

    private DbSet<FavoriteCar> Favorites => _context.Set<FavoriteCar>();

    public Task<bool> ExistsAsync(int customerId, int carId) =>
        Favorites.AnyAsync(f => f.CustomerId == customerId && f.CarId == carId);

    public async Task AddAsync(FavoriteCar favorite) => await Favorites.AddAsync(favorite);

    public async Task RemoveAsync(int customerId, int carId)
    {
        var rows = await Favorites.Where(f => f.CustomerId == customerId && f.CarId == carId).ToListAsync();
        Favorites.RemoveRange(rows);
    }

    public Task<List<int>> GetCarIdsAsync(int customerId) =>
        Favorites.Where(f => f.CustomerId == customerId).OrderByDescending(f => f.CreatedAt).Select(f => f.CarId).ToListAsync();

    public async Task<List<CarEntity>> GetCarsAsync(int customerId)
    {
        var ids = await GetCarIdsAsync(customerId); // mới thêm trước
        var cars = await _context.Cars.AsNoTracking().Include(c => c.Images)
            .Where(c => ids.Contains(c.Id) && c.Status != CarStatus.ChoDuyet)
            .ToListAsync();
        return cars.OrderBy(c => ids.IndexOf(c.Id)).ToList();
    }
}

public class CarCatalogQuery : ICarCatalogQuery
{
    private static readonly BookingStatus[] Active = [BookingStatus.ChoXacNhan, BookingStatus.DaXacNhan, BookingStatus.DangThue];
    private static readonly CarStatus[] Bookable = [CarStatus.SanSang, CarStatus.DangThue];

    private readonly ApplicationDbContext _context;
    public CarCatalogQuery(ApplicationDbContext context) => _context = context;

    public async Task<Dictionary<int, CarRatingStat>> GetRatingsAsync(IEnumerable<int> carIds)
    {
        var ids = carIds.Distinct().ToList();
        if (ids.Count == 0) return new();
        var rows = await _context.Set<CarReview>()
            .Where(r => ids.Contains(r.CarId) && !r.IsHidden && !r.IsDeleted)
            .GroupBy(r => r.CarId)
            .Select(g => new { CarId = g.Key, Avg = g.Average(r => (double)r.Rating), Count = g.Count() })
            .ToListAsync();
        return rows.ToDictionary(r => r.CarId, r => new CarRatingStat(Math.Round(r.Avg, 2), r.Count));
    }

    public Task<List<string>> GetBrandsAsync() =>
        _context.Cars.Where(c => !c.IsDeleted && c.Status != CarStatus.ChoDuyet)
            .Select(c => c.Brand).Distinct().OrderBy(b => b).ToListAsync();

    public async Task<double> GetDemandRatioAsync(CarType carType, DateTime start, DateTime end)
    {
        var total = await _context.Cars.CountAsync(c => c.CarType == carType && !c.IsDeleted && Bookable.Contains(c.Status));
        if (total == 0) return 0;
        // Cùng quy tắc trùng lịch với HasOverlapAsync: [Start, End) và chỉ tính đơn còn hiệu lực.
        var busy = await _context.Bookings
            .Where(b => !b.IsDeleted && Active.Contains(b.Status) && b.StartDate < end && b.EndDate > start
                        && b.Car!.CarType == carType && Bookable.Contains(b.Car.Status))
            .Select(b => b.CarId).Distinct().CountAsync();
        return Math.Min(1.0, busy / (double)total);
    }

    public async Task<List<CatalogCarDto>> GetCatalogAsync(DateTime from, DateTime to)
    {
        var cars = await _context.Cars.AsNoTracking().Include(c => c.Images)
            .Where(c => !c.IsDeleted && Bookable.Contains(c.Status))
            .OrderBy(c => c.Id)
            .ToListAsync();
        var ids = cars.Select(c => c.Id).ToList();
        var ratings = await GetRatingsAsync(ids);
        var busy = (await _context.Bookings.AsNoTracking()
                .Where(b => !b.IsDeleted && Active.Contains(b.Status) && ids.Contains(b.CarId) && b.EndDate > from && b.StartDate < to)
                .OrderBy(b => b.StartDate)
                .Select(b => new { b.CarId, b.StartDate, b.EndDate })
                .ToListAsync())
            .ToLookup(b => b.CarId, b => new BusyRangeDto(b.StartDate, b.EndDate));

        return cars.Select(c =>
        {
            var image = c.Images.OrderByDescending(i => i.IsPrimary).ThenBy(i => i.Id).FirstOrDefault();
            var rating = ratings.GetValueOrDefault(c.Id);
            return new CatalogCarDto(c.Id, c.Brand, c.Model, c.CarType, c.Seats, c.Transmission, c.FuelType,
                c.OverridePrice ?? c.BasePricePerDay, image?.ImageUrl, rating?.Average, rating?.Count ?? 0, busy[c.Id].ToList());
        }).ToList();
    }
}

public class OnlinePaymentRepository : IOnlinePaymentRepository
{
    private readonly ApplicationDbContext _context;
    public OnlinePaymentRepository(ApplicationDbContext context) => _context = context;

    public Task<Payment?> FindByTxnRefAsync(string txnRef) =>
        _context.Payments.AsNoTracking()
            .Include(p => p.Booking).ThenInclude(b => b!.Customer)
            .Include(p => p.Booking).ThenInclude(b => b!.Car)
            .FirstOrDefaultAsync(p => p.TransactionCode == txnRef);

    public async Task<bool> TryMarkPaidAsync(int paymentId, string? gatewayTransactionNo, string responseCode, DateTime paidAtUtc)
    {
        // UPDATE có điều kiện: IPN gửi lặp hoặc đồng thời chỉ một lần cập nhật thành công.
        // Lần thanh toán đã bị thay (IsDeleted) mà VNPay vẫn trừ tiền thì vẫn ghi nhận và khôi phục.
        var rows = await _context.Payments
            .Where(p => p.Id == paymentId && p.Status == PaymentStatus.ChuaThanhToan)
            .ExecuteUpdateAsync(s => s
                .SetProperty(p => p.Status, PaymentStatus.DaThanhToan)
                .SetProperty(p => p.PaidAt, paidAtUtc)
                .SetProperty(p => p.GatewayTransactionNo, gatewayTransactionNo)
                .SetProperty(p => p.GatewayResponseCode, responseCode)
                .SetProperty(p => p.IsDeleted, false)
                .SetProperty(p => p.UpdatedAt, paidAtUtc));
        return rows == 1;
    }

    public Task RecordGatewayResponseAsync(int paymentId, string responseCode, string? gatewayTransactionNo) =>
        _context.Payments
            .Where(p => p.Id == paymentId && p.Status == PaymentStatus.ChuaThanhToan)
            .ExecuteUpdateAsync(s => s
                .SetProperty(p => p.GatewayResponseCode, responseCode)
                .SetProperty(p => p.GatewayTransactionNo, gatewayTransactionNo)
                .SetProperty(p => p.UpdatedAt, DateTime.UtcNow));
}

public class ReminderRepository : IReminderRepository
{
    private readonly ApplicationDbContext _context;
    public ReminderRepository(ApplicationDbContext context) => _context = context;

    public Task<List<Booking>> GetDueForReturnReminderAsync(DateTime fromUtc, DateTime toUtc) =>
        _context.Bookings
            .Include(b => b.Customer).Include(b => b.Car)
            .Where(b => !b.IsDeleted && b.Status == BookingStatus.DangThue && b.ReturnReminderSentAt == null
                        && b.EndDate > fromUtc && b.EndDate <= toUtc)
            .OrderBy(b => b.EndDate)
            .Take(200)
            .ToListAsync();
}
