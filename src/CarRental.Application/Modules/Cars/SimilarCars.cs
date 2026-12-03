using CarRental.Domain.Common;
using CarEntity = CarRental.Domain.Modules.Cars.Car;

namespace CarRental.Application.Modules.Cars;

/// <summary>
/// Gợi ý xe tương tự theo nội dung (content-based): cộng điểm cho từng thuộc tính giống xe đang xem.
/// Điểm tối đa ≈ 9,5 (+ thưởng đánh giá); chỉ gợi ý xe đạt MinScore.
/// </summary>
public static class SimilarCars
{
    public const double MinScore = 2.5;

    public static (double Score, List<string> Reasons) Score(CarEntity target, CarEntity other, CarRatingStat? rating = null)
    {
        var score = 0.0;
        var reasons = new List<string>();

        if (other.CarType == target.CarType)
        {
            score += 3;
            reasons.Add("Cùng phân khúc");
        }

        var seatDiff = Math.Abs(other.Seats - target.Seats);
        score += 2 * Math.Max(0, 1 - seatDiff / 3.0);
        if (seatDiff == 0) reasons.Add($"Cùng {target.Seats} chỗ");

        // Giá trong khoảng ±40%: càng gần càng nhiều điểm.
        var basePrice = target.BasePricePerDay <= 0 ? 1 : target.BasePricePerDay;
        var priceDiff = (double)(Math.Abs(other.BasePricePerDay - target.BasePricePerDay) / basePrice);
        score += 2 * Math.Max(0, 1 - priceDiff / 0.4);
        if (priceDiff <= 0.15) reasons.Add("Tầm giá tương đương");

        if (target.Transmission.HasValue && other.Transmission == target.Transmission)
        {
            score += 1;
            reasons.Add(target.Transmission == Transmission.SoTuDong ? "Số tự động" : "Số sàn");
        }
        if (target.FuelType.HasValue && other.FuelType == target.FuelType) score += 1;
        if (string.Equals(other.Brand, target.Brand, StringComparison.OrdinalIgnoreCase))
        {
            score += 0.5;
            reasons.Add($"Cùng hãng {target.Brand}");
        }
        if (rating is { Count: > 0 }) score += 0.3 * (rating.Average - 3); // xe được đánh giá cao xếp trước

        return (score, reasons);
    }
}
