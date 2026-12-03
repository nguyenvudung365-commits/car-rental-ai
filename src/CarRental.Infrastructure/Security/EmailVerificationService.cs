using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using CarRental.Application.Common;
using CarRental.Application.Modules.Customers;
using CarRental.Application.Modules.Notifications;
using CarRental.Domain.Modules.Customers;
using CarRental.Infrastructure.Notifications;
using CarRental.Infrastructure.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace CarRental.Infrastructure.Security;

public sealed class EmailOtpOptions
{
    public string HashKey { get; set; } = "";
    public SmtpOptions Smtp { get; set; } = new();
}

public sealed class EmailOtp
{
    public int Id { get; set; }
    public Customer Customer { get; set; } = null!;
    public int CustomerId { get; set; }
    public byte[] CodeHash { get; set; } = [];
    public DateTime SentAt { get; set; }
    public int Failures { get; set; }
    public DateTime? LockedUntil { get; set; }
    public DateTime? ConsumedAt { get; set; }
}

public sealed class EmailVerificationService(ApplicationDbContext db, IPasswordHasher passwords,
    IJwtTokenGenerator tokens, IOptions<EmailOtpOptions> settings, TimeProvider clock,
    [FromKeyedServices("otp")] IEmailSender sender)
{
    private EmailOtpOptions Options => settings.Value;
    private DateTime Now => clock.GetUtcNow().UtcDateTime;
    private static string Normalize(string email) => email.Trim().ToLowerInvariant();
    private static ValidationAppException InvalidCode() => new("INVALID_OTP", "Mã không hợp lệ hoặc đã hết hạn.");

    private void CheckConfiguration()
    {
        if (Options.HashKey.Length < 32 || Options.HashKey.StartsWith("CHANGE_ME") || !Options.Smtp.IsConfigured)
            throw new EmailDeliveryException("Chưa cấu hình dịch vụ gửi mã xác minh.");
    }

    private byte[] Hash(string email, string code) => HMACSHA256.HashData(
        Encoding.UTF8.GetBytes(Options.HashKey), Encoding.UTF8.GetBytes($"{email}\n{code}"));

    private string Issue(Customer customer, DateTime now, int failures = 0)
    {
        var code = RandomNumberGenerator.GetInt32(1_000_000).ToString("D6");
        db.Set<EmailOtp>().Add(new EmailOtp { Customer = customer, SentAt = now,
            CodeHash = Hash(customer.Email, code), Failures = failures });
        return code;
    }

    private async Task DeliverAsync(string email, string code, CancellationToken ct)
    {
        try
        {
            await sender.SendAsync(email, "Mã xác minh Car Rental AI",
                $"<p>Mã xác minh đăng ký của bạn là <strong>{code}</strong>. Mã có hiệu lực 5 phút.</p>", ct);
        }
        catch (SmtpException)
        {
            throw new EmailDeliveryException("Chưa gửi được mã. Vui lòng thử gửi lại sau một phút.");
        }
    }

    public async Task<PendingEmailResponse> RegisterAsync(RegisterRequest request, CancellationToken ct)
    {
        CheckConfiguration();
        var email = Normalize(request.Email);
        if (await db.Customers.AnyAsync(c => c.Email == email, ct))
            throw new ConflictException("EMAIL_EXISTS", "Email đã được sử dụng.");
        if (await db.Customers.AnyAsync(c => c.PhoneNumber == request.PhoneNumber, ct))
            throw new ConflictException("PHONE_EXISTS", "Số điện thoại đã được sử dụng.");
        var customer = new Customer { Email = email, PhoneNumber = request.PhoneNumber, FullName = request.FullName,
            PasswordHash = passwords.Hash(request.Password), IsEmailVerified = false };
        var code = Issue(customer, Now);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
        {
            throw new ConflictException("ACCOUNT_EXISTS", "Email hoặc số điện thoại đã được sử dụng.");
        }
        await DeliverAsync(email, code, ct);
        return new(email);
    }

    // Both resend and verification serialize on the same customer row.
    private Task<Customer?> LockCustomerAsync(string email, CancellationToken ct) => db.Customers
        .FromSqlInterpolated($"SELECT * FROM [Customers] WITH (UPDLOCK, ROWLOCK) WHERE [Email] = {email}")
        .SingleOrDefaultAsync(c => !c.IsDeleted && !c.IsLocked && !c.IsEmailVerified, ct);

    private Task<EmailOtp?> LatestAsync(int id, CancellationToken ct) => db.Set<EmailOtp>()
        .Where(o => o.CustomerId == id).OrderByDescending(o => o.Id).FirstOrDefaultAsync(ct);

    public async Task ResendAsync(string address, CancellationToken ct)
    {
        CheckConfiguration();
        var email = Normalize(address);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var customer = await LockCustomerAsync(email, ct);
        if (customer is null) return;
        var last = await LatestAsync(customer.Id, ct);
        var now = Now;
        if (last?.LockedUntil > now || last?.SentAt > now.AddMinutes(-1) ||
            await db.Set<EmailOtp>().CountAsync(o => o.CustomerId == customer.Id && o.SentAt > now.AddHours(-1), ct) >= 5)
            throw new OtpLimitException();
        var code = Issue(customer, now, last?.LockedUntil is null ? last?.Failures ?? 0 : 0);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        await DeliverAsync(email, code, ct);
    }

    public async Task<AuthResponse> VerifyAsync(VerifyEmailRequest request, CancellationToken ct)
    {
        CheckConfiguration();
        var email = Normalize(request.Email);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var customer = await LockCustomerAsync(email, ct) ?? throw InvalidCode();
        var otp = await LatestAsync(customer.Id, ct) ?? throw InvalidCode();
        var now = Now;
        if (otp.LockedUntil > now) throw new OtpLimitException();
        if (otp.ConsumedAt.HasValue || now >= otp.SentAt.AddMinutes(5)) throw InvalidCode();
        if (!CryptographicOperations.FixedTimeEquals(otp.CodeHash, Hash(email, request.Code)))
        {
            if (++otp.Failures >= 5) otp.LockedUntil = now.AddMinutes(15);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            if (otp.LockedUntil.HasValue) throw new OtpLimitException();
            throw InvalidCode();
        }
        customer.IsEmailVerified = true;
        otp.ConsumedAt = now;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(tokens.GenerateToken(customer), customer.FullName, customer.Role.ToString());
    }
}

public sealed class EmailDeliveryException(string message) : Exception(message);
public sealed class OtpLimitException() : Exception("Đã vượt giới hạn thử hoặc gửi mã. Vui lòng thử lại sau.");
