using CarRental.Domain.Common;
using CarRental.Domain.Modules.Cars;
using CarRental.Domain.Modules.Customers;

namespace CarRental.Domain.Modules.Engagement;

/// <summary>Xe yêu thích của khách. Cặp (CustomerId, CarId) duy nhất.</summary>
public class FavoriteCar : BaseEntity
{
    public int CustomerId { get; set; }

    public Customer? Customer { get; set; }

    public int CarId { get; set; }

    public Car? Car { get; set; }
}
