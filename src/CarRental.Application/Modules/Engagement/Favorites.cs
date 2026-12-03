using CarRental.Application.Common;
using CarRental.Application.Modules.Cars;
using CarRental.Domain.Common;
using CarRental.Domain.Modules.Engagement;
using CarEntity = CarRental.Domain.Modules.Cars.Car;

namespace CarRental.Application.Modules.Engagement;

public interface IFavoriteRepository
{
    Task<bool> ExistsAsync(int customerId, int carId);
    Task AddAsync(FavoriteCar favorite);
    /// <summary>Xóa hẳn dòng yêu thích (không cần giữ lịch sử).</summary>
    Task RemoveAsync(int customerId, int carId);
    Task<List<int>> GetCarIdsAsync(int customerId);
    /// <summary>Xe yêu thích kèm ảnh, mới thêm trước; bỏ xe chờ duyệt.</summary>
    Task<List<CarEntity>> GetCarsAsync(int customerId);
}

public class FavoriteService
{
    private readonly IFavoriteRepository _favorites;
    private readonly ICarRepository _cars;
    private readonly IUnitOfWork _unitOfWork;
    private readonly ICarCatalogQuery? _catalog;

    public FavoriteService(IFavoriteRepository favorites, ICarRepository cars, IUnitOfWork unitOfWork, ICarCatalogQuery? catalog = null)
    {
        _favorites = favorites;
        _cars = cars;
        _unitOfWork = unitOfWork;
        _catalog = catalog;
    }

    /// <summary>Idempotent: thêm lần nữa không lỗi.</summary>
    public async Task AddAsync(int customerId, int carId)
    {
        var car = await _cars.GetByIdAsync(carId);
        if (car is null || car.Status == CarStatus.ChoDuyet) throw new NotFoundException("Car", carId);
        if (await _favorites.ExistsAsync(customerId, carId)) return;

        await _favorites.AddAsync(new FavoriteCar { CustomerId = customerId, CarId = carId });
        try
        {
            await _unitOfWork.SaveChangesAsync();
        }
        catch (Exception)
        {
            // Request song song đã thêm trước: coi như thành công.
            if (!await _favorites.ExistsAsync(customerId, carId)) throw;
        }
    }

    public async Task RemoveAsync(int customerId, int carId)
    {
        await _favorites.RemoveAsync(customerId, carId);
        await _unitOfWork.SaveChangesAsync();
    }

    public Task<List<int>> GetIdsAsync(int customerId) => _favorites.GetCarIdsAsync(customerId);

    public async Task<List<CarDto>> GetCarsAsync(int customerId)
    {
        var cars = await _favorites.GetCarsAsync(customerId);
        var ratings = _catalog is null ? new() : await _catalog.GetRatingsAsync(cars.Select(c => c.Id));
        return cars.Select(c => CarService.ToDto(c, ratings.GetValueOrDefault(c.Id))).ToList();
    }
}
