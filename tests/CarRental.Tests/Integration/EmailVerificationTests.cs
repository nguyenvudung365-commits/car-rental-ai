using System.Net;
using System.Net.Http.Json;
using System.Net.Mail;
using System.Text.Json;
using System.Text.RegularExpressions;
using CarRental.Application.Modules.Notifications;
using CarRental.Infrastructure.Security;
using CarRental.Tests.Support;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace CarRental.Tests.Integration;

public sealed class EmailVerificationTests(ApiFixture fx) : IClassFixture<ApiFixture>
{
    private sealed class TestClock : TimeProvider
    {
        public DateTimeOffset Current = DateTimeOffset.UtcNow;
        public override DateTimeOffset GetUtcNow() => Current;
    }

    private sealed class Inbox : IEmailSender
    {
        public string Code = "";
        public bool Unavailable;
        public Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default)
        {
            if (Unavailable) throw new SmtpException("Test delivery failure");
            Code = Regex.Match(htmlBody, "[0-9]{6}").Value;
            return Task.CompletedTask;
        }
    }

    [LocalDbFact]
    public async Task Pending_user_can_resend_expired_code_and_verify_once_even_concurrently()
    {
        var inbox = new Inbox();
        var clock = new TestClock();
        using var factory = fx.Factory!.WithWebHostBuilder(b => b.ConfigureTestServices(s =>
        {
            s.Configure<EmailOtpOptions>(o => { o.HashKey = new string('t', 40); o.Smtp.Host = "test"; });
            s.AddKeyedSingleton<IEmailSender>("otp", inbox);
            s.AddSingleton<TimeProvider>(clock);
        }));
        using var client = factory.CreateClient();
        var email = Guid.NewGuid().ToString("N") + "@example.test";
        var password = ApiFixture.Password;
        var registration = new { email, password, fullName = "OTP Test", phoneNumber = "09" + Random.Shared.Next(10000000, 99999999) };
        Task<HttpResponseMessage> Verify(string code) => client.PostAsJsonAsync("/api/auth/verify-otp", new { email, code });
        Task<HttpResponseMessage> Resend() => client.PostAsJsonAsync("/api/auth/resend-otp", new { email });

        var register = await client.PostAsJsonAsync("/api/auth/register", registration);
        Assert.Equal(HttpStatusCode.Accepted, register.StatusCode);
        Assert.False((await register.Content.ReadFromJsonAsync<JsonElement>()).TryGetProperty("Token", out _));
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/api/auth/login", new { email, password })).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Resend()).StatusCode);
        clock.Current = clock.Current.AddMinutes(5);
        Assert.Equal(HttpStatusCode.BadRequest, (await Verify(inbox.Code)).StatusCode);
        inbox.Unavailable = true;
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await Resend()).StatusCode);
        inbox.Unavailable = false;
        clock.Current = clock.Current.AddMinutes(1);
        Assert.Equal(HttpStatusCode.Accepted, (await Resend()).StatusCode);
        var wrong = inbox.Code == "000000" ? "999999" : "000000";
        for (var i = 0; i < 4; i++) Assert.Equal(HttpStatusCode.BadRequest, (await Verify(wrong)).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Verify(wrong)).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Verify(inbox.Code)).StatusCode);
        clock.Current = clock.Current.AddMinutes(15);
        Assert.Equal(HttpStatusCode.Accepted, (await Resend()).StatusCode);
        var attempts = await Task.WhenAll(Verify(inbox.Code), Verify(inbox.Code));
        Assert.Single(attempts, r => r.StatusCode == HttpStatusCode.OK);
        Assert.Single(attempts, r => r.StatusCode == HttpStatusCode.BadRequest);
        var login = await client.PostAsJsonAsync("/api/auth/login", new { email, password });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.NotEmpty((await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("Token").GetString()!);
    }
}
