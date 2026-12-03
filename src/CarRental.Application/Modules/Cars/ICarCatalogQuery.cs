using CarRental.Domain.Common;

namespace CarRental.Application.Modules.Cars;

/// <summary>Điểm đánh giá trung bình và số lượt đánh giá (đã bỏ đánh giá bị ẩn).</summary>
public record CarRatingStat(double Average, int Count);

public record BusyRangeDto(DateTime Start, DateTime End);

/// <summary>Một xe trong danh mục gửi cho chatbot: chỉ thông tin công khai, không có dữ liệu khách.</summary>
public record CatalogCarDto(
    int Id,
    string Brand,
    string Model,
    CarType CarType,
    int Seats,
    Transmission? Transmission,
    FuelType? FuelType,
    decimal PricePerDay,
    string? PrimaryImage,
    double? Rating,
    int ReviewCount,
    IReadOnlyList<BusyRangeDto> Busy);

/// <summary>Truy vấn đọc phục vụ khách: điểm đánh giá, danh sách hãng, nhu cầu thuê, danh mục cho chatbot.</summary>
public interface ICarCatalogQuery
{
    Task<Dictionary<int, CarRatingStat>> GetRatingsAsync(IEnumerable<int> carIds);

    Task<List<string>> GetBrandsAsync();

    /// <summary>Tỉ lệ (0..1) xe cùng loại đã có đơn còn hiệu lực trùng khoảng [start, end). 0 khi loại xe chưa có xe nào.</summary>
    Task<double> GetDemandRatioAsync(CarType carType, DateTime start, DateTime end);

    /// <summary>Xe khách có thể đặt (SanSang hoặc đang thuê nhưng còn lịch trống) kèm các khoảng đã kín trong [from, to).</summary>
    Task<List<CatalogCarDto>> GetCatalogAsync(DateTime from, DateTime to);
}
