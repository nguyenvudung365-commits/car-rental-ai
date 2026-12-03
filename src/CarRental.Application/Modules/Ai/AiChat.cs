using System.ComponentModel.DataAnnotations;
using CarRental.Application.Modules.Cars;
using CarRental.Domain.Common;
using Microsoft.Extensions.Logging;

namespace CarRental.Application.Modules.Ai;

public record ChatTurnDto(
    [Required, StringLength(20)] string Role,
    [StringLength(2000)] string Content);

public record ChatRequestDto(
    [Required, StringLength(1000, MinimumLength = 1)] string Message,
    [MaxLength(20)] List<ChatTurnDto>? History = null);

public record ChatSuggestedCarDto(int Id, string Name, CarType CarType, int Seats, decimal PricePerDay, string? PrimaryImage, double? Rating, int ReviewCount);

/// <summary>Trả lời chatbot. IsError = true khi AI service không phản hồi (frontend hiện câu thông báo thân thiện).</summary>
public record ChatReplyDto(string Reply, List<ChatSuggestedCarDto> SuggestedCars, bool IsError, string Source, string? CorrelationId);

public record AiChatRequest(
    string Message,
    IReadOnlyList<ChatTurnDto> History,
    IReadOnlyList<CatalogCarDto> Cars,
    DateTime Today,
    string? CorrelationId);

public record AiChatResult(string Reply, IReadOnlyList<int> SuggestedCarIds, string Source);

/// <summary>Cổng gọi FastAPI /chat. Trả null khi lỗi/timeout.</summary>
public interface IAiChatClient
{
    Task<AiChatResult?> ChatAsync(AiChatRequest request, CancellationToken ct = default);
}

/// <summary>
/// Gom danh mục xe (thông số, giá, điểm đánh giá, lịch đã kín 90 ngày tới) rồi chuyển câu hỏi sang AI service.
/// Không gửi dữ liệu cá nhân của khách hay token cho AI.
/// </summary>
public class AiChatService
{
    public const int CatalogDays = 90;
    public const int MaxHistory = 6;

    private readonly ICarCatalogQuery _catalog;
    private readonly IAiChatClient _client;
    private readonly ILogger<AiChatService>? _log;

    public AiChatService(ICarCatalogQuery catalog, IAiChatClient client, ILogger<AiChatService>? log = null)
    {
        _catalog = catalog;
        _client = client;
        _log = log;
    }

    public async Task<ChatReplyDto> ChatAsync(ChatRequestDto request, string? correlationId, CancellationToken ct = default)
    {
        var today = DateTime.UtcNow.Date;
        var cars = await _catalog.GetCatalogAsync(today, today.AddDays(CatalogDays));
        var history = (request.History ?? [])
            .Where(t => !string.IsNullOrWhiteSpace(t.Content))
            .TakeLast(MaxHistory)
            .Select(t => t with { Content = t.Content.Length > 500 ? t.Content[..500] : t.Content })
            .ToList();

        var result = await _client.ChatAsync(new AiChatRequest(request.Message.Trim(), history, cars, today, correlationId), ct);
        if (result is null)
        {
            _log?.LogWarning("Chatbot không phản hồi (cid {CorrelationId})", correlationId);
            return new ChatReplyDto("Trợ lý AI tạm thời không khả dụng, bạn vui lòng thử lại sau hoặc xem danh sách xe nhé.",
                [], true, "unavailable", correlationId);
        }

        var byId = cars.ToDictionary(c => c.Id);
        var suggested = result.SuggestedCarIds
            .Where(byId.ContainsKey)
            .Distinct()
            .Select(id => byId[id])
            .Select(c => new ChatSuggestedCarDto(c.Id, $"{c.Brand} {c.Model}", c.CarType, c.Seats, c.PricePerDay, c.PrimaryImage, c.Rating, c.ReviewCount))
            .ToList();
        return new ChatReplyDto(result.Reply, suggested, false, result.Source, correlationId);
    }
}
