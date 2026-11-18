using System.Net;
using System.Security.Claims;
using AIAgentHub.Application.Security;
using AIAgentHub.Domain.Security;
using AIAgentHub.Web.Controllers;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using NSubstitute;

namespace AgentHub.UnitTests.Controllers;

public sealed class AuthControllerTests
{
    private readonly ISetupService _setupService = Substitute.For<ISetupService>();
    private readonly IAuthenticationService _authService = Substitute.For<IAuthenticationService>();
    private readonly Microsoft.AspNetCore.Authentication.IAuthenticationService _aspAuth = Substitute.For<Microsoft.AspNetCore.Authentication.IAuthenticationService>();
    private readonly AuthController _controller;

    public AuthControllerTests()
    {
        var sp = Substitute.For<IServiceProvider>();
        _ = sp.GetService(typeof(Microsoft.AspNetCore.Authentication.IAuthenticationService)).Returns(_aspAuth);
        var httpContext = new DefaultHttpContext { RequestServices = sp };
        httpContext.Connection.RemoteIpAddress = IPAddress.Loopback;

        _controller = new AuthController(_setupService, _authService, new RecoveryOptions())
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };
    }

    [Fact]
    public async Task InitializeSetup_HandlesFailureAndSuccess()
    {
        var req = new AuthController.SetupInitRequest("admin", "pass123", "pass123");
        _ = _setupService.InitializeAdminAsync("admin", "pass123", "pass123", Arg.Any<CancellationToken>())
            .Returns(new SetupResult(false, null, "Already set up"));

        _ = Assert.IsType<BadRequestObjectResult>(await _controller.InitializeSetup(req, CancellationToken.None));

        _ = _setupService.InitializeAdminAsync("admin", "pass123", "pass123", Arg.Any<CancellationToken>())
            .Returns(new SetupResult(true, "1111-2222-3333-4444"));

        _ = Assert.IsType<OkObjectResult>(await _controller.InitializeSetup(req, CancellationToken.None));
        await _aspAuth.Received(1).SignInAsync(
            _controller.HttpContext,
            CookieAuthenticationDefaults.AuthenticationScheme,
            Arg.Any<ClaimsPrincipal>(),
            Arg.Any<Microsoft.AspNetCore.Authentication.AuthenticationProperties>());
    }

    [Fact]
    public async Task Login_HandlesLockedOut_Invalid_AndSuccess()
    {
        var req = new AuthController.LoginRequest("admin", "pass123");
        _ = _authService.LoginAsync("admin", "pass123", Arg.Any<CancellationToken>())
            .Returns(new AuthResult(false, null, "Locked", IsLockedOut: true));

        var locked = Assert.IsType<ObjectResult>(await _controller.Login(req, CancellationToken.None));
        Assert.Equal(StatusCodes.Status423Locked, locked.StatusCode);

        _ = _authService.LoginAsync("admin", "pass123", Arg.Any<CancellationToken>())
            .Returns(new AuthResult(false, null, "Bad pass", IsLockedOut: false));
        _ = Assert.IsType<UnauthorizedObjectResult>(await _controller.Login(req, CancellationToken.None));

        var account = UserAccount.Create("admin", "h", "s", "r");
        _ = _authService.LoginAsync("admin", "pass123", Arg.Any<CancellationToken>())
            .Returns(new AuthResult(true, account));
        _ = Assert.IsType<OkObjectResult>(await _controller.Login(req, CancellationToken.None));
    }

    [Fact]
    public async Task Logout_And_GetSession_HandleAuthenticatedAndUnauthenticated()
    {
        _ = Assert.IsType<UnauthorizedResult>(await _controller.GetSession(CancellationToken.None));

        var identity = new ClaimsIdentity([new Claim(ClaimTypes.Name, "admin")], CookieAuthenticationDefaults.AuthenticationScheme);
        _controller.HttpContext.User = new ClaimsPrincipal(identity);
        _ = _authService.GetAdminAsync(Arg.Any<CancellationToken>()).Returns(UserAccount.Create("admin", "h", "s", "r"));

        _ = Assert.IsType<OkObjectResult>(await _controller.GetSession(CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await _controller.Logout());
        await _aspAuth.Received(1).SignOutAsync(
            _controller.HttpContext,
            CookieAuthenticationDefaults.AuthenticationScheme,
            Arg.Any<Microsoft.AspNetCore.Authentication.AuthenticationProperties?>());
    }

    [Fact]
    public async Task UpdateUsername_And_UpdatePassword_HandleValidationAndSuccess()
    {
        _ = _authService.UpdateUsernameAsync("newadmin", Arg.Any<CancellationToken>())
            .Returns(new UpdateAccountResult(false, "Invalid"));
        _ = Assert.IsType<BadRequestObjectResult>(await _controller.UpdateUsername(new AuthController.UpdateUsernameRequest("newadmin"), CancellationToken.None));

        _ = _authService.UpdateUsernameAsync(" newadmin ", Arg.Any<CancellationToken>())
            .Returns(new UpdateAccountResult(true));
        _ = Assert.IsType<OkObjectResult>(await _controller.UpdateUsername(new AuthController.UpdateUsernameRequest(" newadmin "), CancellationToken.None));

        _ = _authService.UpdatePasswordAsync("cur", "new", "new", Arg.Any<CancellationToken>())
            .Returns(new UpdateAccountResult(false, "Mismatch"));
        _ = Assert.IsType<BadRequestObjectResult>(await _controller.UpdatePassword(new AuthController.UpdatePasswordRequest("cur", "new", "new"), CancellationToken.None));

        _ = _authService.UpdatePasswordAsync("cur", "new", "new", Arg.Any<CancellationToken>())
            .Returns(new UpdateAccountResult(true));
        _ = _authService.GetAdminAsync(Arg.Any<CancellationToken>()).Returns(UserAccount.Create("admin", "h", "s", "r"));
        _ = Assert.IsType<OkObjectResult>(await _controller.UpdatePassword(new AuthController.UpdatePasswordRequest("cur", "new", "new"), CancellationToken.None));
    }

    [Fact]
    public async Task ResetWithPassword_And_RecoverPassword_HandleErrorsAndSuccess()
    {
        _ = Assert.IsType<BadRequestObjectResult>(await _controller.ResetWithPassword(new AuthController.ResetWithPasswordRequest("  "), CancellationToken.None));

        _ = _authService.VerifyCurrentPasswordAsync("wrong", Arg.Any<CancellationToken>()).Returns(false);
        _ = Assert.IsType<BadRequestObjectResult>(await _controller.ResetWithPassword(new AuthController.ResetWithPasswordRequest("wrong"), CancellationToken.None));

        _ = _authService.VerifyCurrentPasswordAsync("right", Arg.Any<CancellationToken>()).Returns(true);
        _ = _setupService.WipeAllDataAsync(Arg.Any<CancellationToken>()).Returns(true);
        _ = Assert.IsType<OkObjectResult>(await _controller.ResetWithPassword(new AuthController.ResetWithPasswordRequest("right"), CancellationToken.None));

        _ = _setupService.ResetToSetupModeAsync("bad", Arg.Any<CancellationToken>()).Returns(false);
        _ = Assert.IsType<BadRequestObjectResult>(await _controller.RecoverPassword(new AuthController.RecoverRequest("bad"), CancellationToken.None));

        _ = _setupService.ResetToSetupModeAsync("good", Arg.Any<CancellationToken>()).Returns(true);
        _ = Assert.IsType<OkObjectResult>(await _controller.RecoverPassword(new AuthController.RecoverRequest("good"), CancellationToken.None));
    }
}
