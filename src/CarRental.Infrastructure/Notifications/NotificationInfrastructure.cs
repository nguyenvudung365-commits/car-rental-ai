using System.Net;
using System.Net.Mail;
using System.Threading.Channels;
using CarRental.Application.Modules.Notifications;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CarRental.Infrastructure.Notifications;

/// <summary>Cấu hình section "Notifications". SMTP trống thì chỉ ghi log (không gửi thật).</summary>
public class NotificationOptions
{
    public const string SectionName = "Notifications";

    public bool Enabled { get; set; } = true;
    public bool SmsEnabled { get; set; }
    public bool ReminderEnabled { get; set; } = true;
    public int ReminderIntervalMinutes { get; set; } = 30;
    public SmtpOptions Smtp { get; set; } = new();
}

public class SmtpOptions
{
    public string Host { get; set; } = "";
    public int Port { get; set; } = 587;
    public string User { get; set; } = "";
    public string Password { get; set; } = "";
    public string From { get; set; } = "Car Rental AI <no-reply@carrental.local>";
    public bool EnableSsl { get; set; } = true;

    public bool IsConfigured => !string.IsNullOrWhiteSpace(Host) && !Host.StartsWith("CHANGE_ME", StringComparison.OrdinalIgnoreCase);
}

/// <summary>Hàng đợi trong bộ nhớ (giới hạn 1000; đầy thì bỏ thông báo cũ nhất). Mất khi tiến trình khởi động lại.</summary>
public sealed class ChannelNotificationQueue : INotificationQueue
{
    private readonly Channel<NotificationMessage> _channel =
        Channel.CreateBounded<NotificationMessage>(new BoundedChannelOptions(1000) { FullMode = BoundedChannelFullMode.DropOldest });

    public ChannelReader<NotificationMessage> Reader => _channel.Reader;

    public void Enqueue(NotificationMessage message) => _channel.Writer.TryWrite(message);
}

/// <summary>Gửi email qua SMTP (Gmail App Password, Mailtrap, SendGrid SMTP...).</summary>
public sealed class SmtpEmailSender : IEmailSender
{
    private readonly SmtpOptions _smtp;
    public SmtpEmailSender(IOptions<NotificationOptions> options) => _smtp = options.Value.Smtp;

    public async Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default)
    {
        using var client = new SmtpClient(_smtp.Host, _smtp.Port) { EnableSsl = _smtp.EnableSsl };
        if (!string.IsNullOrEmpty(_smtp.User))
            client.Credentials = new NetworkCredential(_smtp.User, _smtp.Password);
        // From dạng "Tên hiển thị <email>" hoặc chỉ email.
        using var mail = new MailMessage { From = new MailAddress(_smtp.From), Subject = subject, Body = htmlBody, IsBodyHtml = true };
        mail.To.Add(to);
        await client.SendMailAsync(mail, ct);
    }
}

/// <summary>Dùng khi chưa cấu hình SMTP: ghi log nội dung tóm tắt để kiểm thử luồng.</summary>
public sealed class LoggingEmailSender : IEmailSender
{
    private readonly ILogger<LoggingEmailSender> _log;
    public LoggingEmailSender(ILogger<LoggingEmailSender> log) => _log = log;

    public Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default)
    {
        _log.LogInformation("[EMAIL giả lập] tới {To}: {Subject}", MaskEmail(to), subject);
        return Task.CompletedTask;
    }

    internal static string MaskEmail(string email)
    {
        var at = email.IndexOf('@');
        return at <= 1 ? "***" : $"{email[0]}***{email[at..]}";
    }
}

/// <summary>
/// SMS: chưa tích hợp nhà mạng/nhà cung cấp trả phí (eSMS, SpeedSMS, Twilio...), chỉ ghi log.
/// Thay implement ISmsSender khi có tài khoản.
/// </summary>
public sealed class LoggingSmsSender : ISmsSender
{
    private readonly ILogger<LoggingSmsSender> _log;
    public LoggingSmsSender(ILogger<LoggingSmsSender> log) => _log = log;

    public Task SendAsync(string phone, string text, CancellationToken ct = default)
    {
        var masked = phone.Length > 4 ? new string('*', phone.Length - 3) + phone[^3..] : "***";
        _log.LogInformation("[SMS giả lập] tới {Phone}: {Text}", masked, text);
        return Task.CompletedTask;
    }
}

/// <summary>Worker nền đọc hàng đợi và gửi; lỗi một thông báo không dừng worker.</summary>
public sealed class NotificationDispatcher : BackgroundService
{
    private readonly ChannelNotificationQueue _queue;
    private readonly IEmailSender _email;
    private readonly ISmsSender _sms;
    private readonly NotificationOptions _options;
    private readonly ILogger<NotificationDispatcher> _log;

    public NotificationDispatcher(ChannelNotificationQueue queue, IEmailSender email, ISmsSender sms,
        IOptions<NotificationOptions> options, ILogger<NotificationDispatcher> log)
    {
        _queue = queue;
        _email = email;
        _sms = sms;
        _options = options.Value;
        _log = log;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var msg in _queue.Reader.ReadAllAsync(stoppingToken))
        {
            if (!_options.Enabled) continue;
            try
            {
                if (!string.IsNullOrWhiteSpace(msg.Email))
                    await _email.SendAsync(msg.Email, msg.Subject, msg.HtmlBody, stoppingToken);
                if (_options.SmsEnabled && !string.IsNullOrWhiteSpace(msg.Phone))
                    await _sms.SendAsync(msg.Phone, msg.SmsText, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _log.LogError(ex, "Gửi thông báo {Kind} thất bại", msg.Kind);
            }
        }
    }
}

/// <summary>Chạy ReturnReminderJob định kỳ (mặc định 30 phút) trong scope riêng.</summary>
public sealed class ReturnReminderWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopes;
    private readonly NotificationOptions _options;
    private readonly ILogger<ReturnReminderWorker> _log;

    public ReturnReminderWorker(IServiceScopeFactory scopes, IOptions<NotificationOptions> options, ILogger<ReturnReminderWorker> log)
    {
        _scopes = scopes;
        _options = options.Value;
        _log = log;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_options.ReminderEnabled) return;
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(Math.Max(1, _options.ReminderIntervalMinutes)));
        do
        {
            try
            {
                using var scope = _scopes.CreateScope();
                await scope.ServiceProvider.GetRequiredService<ReturnReminderJob>().RunOnceAsync(DateTime.UtcNow);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _log.LogError(ex, "Chạy nhắc trả xe thất bại");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
