using CarRental.Application.Modules.Customers;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;
using CarRental.Infrastructure.Security;
using Microsoft.AspNetCore.RateLimiting;

namespace CarRental.API.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly ICustomerService _customerService;
    public AuthController(ICustomerService customerService) => _customerService = customerService;

    [HttpPost("register")]
    [EnableRateLimiting("otp")]
    public async Task<ActionResult<PendingEmailResponse>> Register(RegisterRequest request,
        [FromServices] EmailVerificationService verification, CancellationToken ct)
        => Accepted(await verification.RegisterAsync(request, ct));

    [HttpPost("verify-otp")]
    [EnableRateLimiting("otp")]
    public async Task<ActionResult<AuthResponse>> VerifyOtp(VerifyEmailRequest request,
        [FromServices] EmailVerificationService verification, CancellationToken ct)
        => Ok(await verification.VerifyAsync(request, ct));

    [HttpPost("resend-otp")]
    [EnableRateLimiting("otp")]
    public async Task<IActionResult> ResendOtp(OtpEmailRequest request,
        [FromServices] EmailVerificationService verification, CancellationToken ct)
    {
        await verification.ResendAsync(request.Email, ct);
        return Accepted();
    }

    [HttpPost("login")]
    public async Task<ActionResult<AuthResponse>> Login(LoginRequest request)
        => Ok(await _customerService.LoginAsync(request));

    private int CurrentUserId => int.Parse(User.FindFirst(ClaimTypes.NameIdentifier)?.Value
        ?? User.FindFirst("sub")!.Value);

    [Authorize]
    [HttpGet("me")]
    public async Task<ActionResult<ProfileDto>> GetProfile()
        => Ok(await _customerService.GetProfileAsync(CurrentUserId));

    [Authorize]
    [HttpPut("me")]
    public async Task<IActionResult> UpdateProfile(UpdateProfileRequest request)
    {
        await _customerService.UpdateProfileAsync(CurrentUserId, request);
        return NoContent();
    }

    [Authorize]
    [HttpPost("me/password")]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest request)
    {
        await _customerService.ChangePasswordAsync(CurrentUserId, request);
        return NoContent();
    }

    [Authorize]
    [HttpPost("me/avatar")]
    public async Task<ActionResult<AvatarDto>> UploadAvatar(IFormFile file)
        => Ok(await _customerService.UpdateAvatarAsync(CurrentUserId, file));
}
