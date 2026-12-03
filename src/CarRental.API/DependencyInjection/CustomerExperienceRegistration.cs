using System.Threading.RateLimiting;
using CarRental.Application.Modules.Ai;
using CarRental.Application.Modules.Bookings;
using CarRental.Application.Modules.Cars;
using CarRental.Application.Modules.Engagement;
using CarRental.Application.Modules.Notifications;
using CarRental.Application.Modules.Payments;
using CarRental.Infrastructure.Ai;
using CarRental.Infrastructure.Notifications;
using CarRental.Infrastructure.Persistence.Repository;

namespace CarRental.API.DependencyInjection;

public static class CustomerExperienceRegistration
{
    public const string ChatRateLimitPolicy = "chat";

    /// <summary>
    /// Tính năng cho khách và AI (phần của Năng): đánh giá, yêu thích, gợi ý xe tương tự, hủy và hoàn tiền,
    /// thanh toán VNPay, thông báo email/SMS, chatbot, giá động theo nhu cầu.
    /// </summary>
    public static IServiceCollection AddCustomerExperienceModule(this IServiceCollection services, IConfiguration configuration, IHostEnvironment env)
    {
        // Truy vấn danh mục: điểm đánh giá, hãng, nhu cầu thuê (giá động), danh mục cho chatbot.
        services.AddScoped<ICarCatalogQuery, CarCatalogQuery>();

        // Đánh giá, yêu thích
        services.AddScoped<IReviewRepository, ReviewRepository>();
        services.AddScoped<ReviewService>();
        services.AddScoped<IFavoriteRepository, FavoriteRepository>();
        services.AddScoped<FavoriteService>();

        // Hủy đơn: xem trước số tiền hoàn
        services.AddScoped<CancellationService>();

        // VNPay
        // Đọc lúc resolve (không đọc lúc đăng ký) để biến môi trường/cấu hình test ghi đè được.
        services.AddSingleton(sp => sp.GetRequiredService<IConfiguration>().GetSection(VnPayOptions.SectionName).Get<VnPayOptions>() ?? new VnPayOptions());
        services.AddScoped<IOnlinePaymentRepository, OnlinePaymentRepository>();
        services.AddScoped<OnlinePaymentService>();

        // Thông báo: hàng đợi nền + email SMTP (chưa cấu hình thì ghi log) + SMS ghi log
        services.Configure<NotificationOptions>(configuration.GetSection(NotificationOptions.SectionName));
        var notify = configuration.GetSection(NotificationOptions.SectionName).Get<NotificationOptions>() ?? new NotificationOptions();
        services.AddSingleton<ChannelNotificationQueue>();
        services.AddSingleton<INotificationQueue>(sp => sp.GetRequiredService<ChannelNotificationQueue>());
        if (notify.Smtp.IsConfigured) services.AddSingleton<IEmailSender, SmtpEmailSender>();
        else services.AddSingleton<IEmailSender, LoggingEmailSender>();
        services.AddSingleton<ISmsSender, LoggingSmsSender>();
        services.AddHostedService<NotificationDispatcher>();
        services.AddScoped<IReminderRepository, ReminderRepository>();
        services.AddScoped<ReturnReminderJob>();
        if (!env.IsEnvironment("Testing")) services.AddHostedService<ReturnReminderWorker>();

        // Chatbot: proxy sang FastAPI /chat
        var ai = configuration.GetSection(AiSettings.SectionName).Get<AiSettings>() ?? new AiSettings();
        services.AddHttpClient<IAiChatClient, AiChatClient>(client =>
        {
            client.BaseAddress = new Uri(ai.BaseUrl);
            client.Timeout = TimeSpan.FromSeconds(ai.ChatTimeoutSeconds);
        });
        services.AddScoped<AiChatService>();

        // Chatbot công khai: giới hạn 20 câu hỏi/phút mỗi IP để tránh lạm dụng quota Gemini.
        services.AddRateLimiter(o =>
        {
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            o.OnRejected = (ctx, ct) => new ValueTask(ctx.HttpContext.Response.WriteAsJsonAsync(
                new { code = "RATE_LIMITED", message = "Bạn gửi quá nhiều yêu cầu, vui lòng thử lại sau ít phút." }, ct));
            o.AddPolicy("otp", http => RateLimitPartition.GetFixedWindowLimiter(
                http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            o.AddPolicy(ChatRateLimitPolicy, http => RateLimitPartition.GetFixedWindowLimiter(
                http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
        });

        return services;
    }

    /// <summary>Bọc IBookingService (đã có Guard) thêm decorator gửi thông báo. Gọi sau AddBookingsModule.</summary>
    public static IServiceCollection AddBookingNotifications(this IServiceCollection services)
    {
        var existing = services.Last(d => d.ServiceType == typeof(IBookingService));
        services.Remove(existing);
        services.AddScoped<IBookingService>(sp =>
        {
            var inner = (IBookingService)existing.ImplementationFactory!(sp);
            return ActivatorUtilities.CreateInstance<BookingNotificationDecorator>(sp, inner);
        });
        return services;
    }
}
