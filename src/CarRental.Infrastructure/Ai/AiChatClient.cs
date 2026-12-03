using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using CarRental.Application.Modules.Ai;
using Microsoft.Extensions.Logging;

namespace CarRental.Infrastructure.Ai;

/// <summary>Gọi FastAPI POST /chat (snake_case). Không retry: Gemini có thể chậm, khách chờ tối đa ChatTimeoutSeconds.</summary>
public sealed class AiChatClient : IAiChatClient
{
    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly HttpClient _http;
    private readonly ILogger<AiChatClient> _logger;

    public AiChatClient(HttpClient http, ILogger<AiChatClient> logger)
    {
        _http = http;
        _logger = logger;
    }

    public async Task<AiChatResult?> ChatAsync(AiChatRequest request, CancellationToken ct = default)
    {
        var payload = new
        {
            message = request.Message,
            correlation_id = request.CorrelationId,
            today = request.Today.ToString("yyyy-MM-dd"),
            history = request.History.Select(h => new { role = h.Role, content = h.Content }),
            cars = request.Cars.Select(c => new
            {
                id = c.Id,
                name = $"{c.Brand} {c.Model}",
                brand = c.Brand,
                car_type = (int)c.CarType,
                seats = c.Seats,
                transmission = (int?)c.Transmission,
                fuel_type = (int?)c.FuelType,
                price_per_day = c.PricePerDay,
                rating = c.Rating,
                review_count = c.ReviewCount,
                busy = c.Busy.Select(b => new { start = b.Start.ToString("yyyy-MM-dd"), end = b.End.ToString("yyyy-MM-dd") }),
            }),
        };

        try
        {
            using var message = new HttpRequestMessage(HttpMethod.Post, "chat") { Content = JsonContent.Create(payload, options: Json) };
            if (!string.IsNullOrEmpty(request.CorrelationId))
                message.Headers.Add("X-Correlation-Id", request.CorrelationId);

            using var response = await _http.SendAsync(message, ct);
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("AI chat trả {Status}", response.StatusCode);
                return null;
            }

            var body = await response.Content.ReadFromJsonAsync<ChatResponse>(Json, ct);
            if (body is null || string.IsNullOrWhiteSpace(body.Reply)) return null;
            return new AiChatResult(body.Reply, body.SuggestedCarIds ?? [], body.Source ?? "unknown");
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or NotSupportedException)
        {
            if (ct.IsCancellationRequested) throw;
            _logger.LogWarning(ex, "Không gọi được AI chat");
            return null;
        }
    }

    private sealed record ChatResponse(string Reply, List<int>? SuggestedCarIds, string? Source);
}
