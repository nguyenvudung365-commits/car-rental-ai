using CarRental.Domain.Modules.Bookings;
using CarRental.Domain.Modules.Engagement;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CarRental.Infrastructure.Persistence.Configurations;

public class CarReviewConfiguration : IEntityTypeConfiguration<CarReview>
{
    public void Configure(EntityTypeBuilder<CarReview> b)
    {
        b.ToTable("CarReviews", t => t.HasCheckConstraint("CK_CarReviews_Rating", "[Rating] BETWEEN 1 AND 5"));
        b.Property(x => x.Comment).HasMaxLength(1000);
        // Mỗi đơn chỉ một đánh giá (chặn cả khi gửi đồng thời).
        b.HasIndex(x => x.BookingId).IsUnique();
        b.HasIndex(x => new { x.CarId, x.IsHidden });
        b.HasIndex(x => x.CustomerId);
        b.HasOne(x => x.Booking).WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(x => x.Car).WithMany().HasForeignKey(x => x.CarId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class FavoriteCarConfiguration : IEntityTypeConfiguration<FavoriteCar>
{
    public void Configure(EntityTypeBuilder<FavoriteCar> b)
    {
        b.ToTable("FavoriteCars");
        b.HasIndex(x => new { x.CustomerId, x.CarId }).IsUnique();
        b.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(x => x.Car).WithMany().HasForeignKey(x => x.CarId).OnDelete(DeleteBehavior.Cascade);
    }
}

/// <summary>Cột mới của đơn: hoàn tiền khi hủy, đã nhắc trả xe.</summary>
public class BookingRefundConfiguration : IEntityTypeConfiguration<Booking>
{
    public void Configure(EntityTypeBuilder<Booking> b)
    {
        b.Property(x => x.RefundAmount).HasPrecision(18, 2);
        b.HasIndex(x => new { x.Status, x.EndDate });
    }
}

/// <summary>Thanh toán online: tra cứu theo mã TxnRef khi nhận IPN.</summary>
public class PaymentGatewayConfiguration : IEntityTypeConfiguration<Payment>
{
    public void Configure(EntityTypeBuilder<Payment> b)
    {
        b.Property(x => x.TransactionCode).HasMaxLength(100);
        b.Property(x => x.GatewayTransactionNo).HasMaxLength(50);
        b.Property(x => x.GatewayResponseCode).HasMaxLength(10);
        b.HasIndex(x => x.TransactionCode);
    }
}
