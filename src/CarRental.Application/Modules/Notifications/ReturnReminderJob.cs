using CarRental.Application.Common;
using Microsoft.Extensions.Logging;

namespace CarRental.Application.Modules.Notifications;

/// <summary>Nhắc trả xe: đơn đang thuê có hạn trả trong 24 giờ tới và chưa được nhắc. Chạy định kỳ bởi worker nền.</summary>
public class ReturnReminderJob
{
    public static readonly TimeSpan Window = TimeSpan.FromHours(24);

    private readonly IReminderRepository _repo;
    private readonly IUnitOfWork _unitOfWork;
    private readonly INotificationQueue _queue;
    private readonly ILogger<ReturnReminderJob>? _log;

    public ReturnReminderJob(IReminderRepository repo, IUnitOfWork unitOfWork, INotificationQueue queue, ILogger<ReturnReminderJob>? log = null)
    {
        _repo = repo;
        _unitOfWork = unitOfWork;
        _queue = queue;
        _log = log;
    }

    /// <returns>Số đơn đã nhắc.</returns>
    public async Task<int> RunOnceAsync(DateTime nowUtc)
    {
        // Gồm cả đơn vừa quá hạn trong 1 ngày mà chưa được nhắc (ví dụ worker vừa khởi động lại).
        var due = await _repo.GetDueForReturnReminderAsync(nowUtc.AddDays(-1), nowUtc + Window);
        foreach (var b in due)
        {
            var car = b.Car is null ? "" : $"{b.Car.Brand} {b.Car.Model}";
            _queue.Enqueue(NotificationTemplates.ReturnReminder(
                b.Customer?.FullName ?? "bạn", b.Customer?.Email, b.Customer?.PhoneNumber, b.Id, car, b.EndDate));
            b.ReturnReminderSentAt = nowUtc;
        }
        if (due.Count > 0)
        {
            await _unitOfWork.SaveChangesAsync();
            _log?.LogInformation("Đã nhắc trả xe {Count} đơn", due.Count);
        }
        return due.Count;
    }
}
