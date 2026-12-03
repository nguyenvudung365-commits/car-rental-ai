using CarRental.Domain.Common;
using CarRental.Domain.Modules.Bookings;
using CarRental.Domain.Modules.Cars;
using CarRental.Domain.Modules.Customers;

namespace CarRental.Domain.Modules.Engagement;

/// <summary>Đánh giá xe của khách sau khi trả xe. Mỗi đơn chỉ đánh giá một lần (BookingId duy nhất).</summary>
public class CarReview : BaseEntity
{
    public int BookingId { get; set; }

    public Booking? Booking { get; set; }

    public int CarId { get; set; }

    public Car? Car { get; set; }

    public int CustomerId { get; set; }

    public Customer? Customer { get; set; }

    /// <summary>Số sao 1 đến 5.</summary>
    public int Rating { get; set; }

    public string? Comment { get; set; }

    /// <summary>Quản trị viên ẩn đánh giá vi phạm: không hiển thị công khai, không tính điểm trung bình.</summary>
    public bool IsHidden { get; set; }
}
