using AIAgentHub.Application.Providers;
using AIAgentHub.Domain.Providers;
using AIAgentHub.Web.Controllers;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using NSubstitute;

namespace AgentHub.UnitTests.Controllers;

public sealed class ProvidersControllerTests
{
    private readonly IProviderManager _providerManager = Substitute.For<IProviderManager>();
    private readonly ProvidersController _controller;

    public ProvidersControllerTests()
    {
        _controller = new ProvidersController(_providerManager)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };
        _controller.HttpContext.Response.Body = new MemoryStream();
    }

    private static ProviderInfo MakeInfo(string id = "claude") => new()
    {
        Id = id,
        DisplayName = "Claude",
        Description = "Claude Code",
        Status = ProviderStatus.Ready,
        IsInstalled = true,
        IsAuthenticated = true,
    };

    [Fact]
    public async Task RefreshStream_WritesSseEventsToResponseBody()
    {
        static async IAsyncEnumerable<ProviderRefreshEvent> StreamEvents()
        {
            yield return new ProviderRefreshInitEvent(1, [new ProviderHeader("claude", "Claude")]);
            yield return new ProviderRefreshCompletedEvent([MakeInfo()]);
            await Task.CompletedTask;
        }

        _ = _providerManager.StreamRefreshAllAsync(Arg.Any<CancellationToken>()).Returns(StreamEvents());

        await _controller.RefreshStream(CancellationToken.None);

        Assert.Equal("text/event-stream", _controller.Response.ContentType);
        _controller.Response.Body.Position = 0;
        var bodyText = await new StreamReader(_controller.Response.Body).ReadToEndAsync();
        Assert.Contains("event: init", bodyText);
        Assert.Contains("event: completed", bodyText);
    }

    [Fact]
    public async Task GetAll_GetById_Status_Models_ReturnExpectedResults()
    {
        var list = new List<ProviderInfo> { MakeInfo() };
        _ = _providerManager.GetAllAsync(Arg.Any<CancellationToken>()).Returns(list);
        _ = _providerManager.RefreshAllAsync(Arg.Any<CancellationToken>()).Returns(list);

        _ = Assert.IsType<OkObjectResult>(await _controller.GetAll(refresh: false, CancellationToken.None));
        _ = await _providerManager.Received(1).GetAllAsync(Arg.Any<CancellationToken>());

        _ = Assert.IsType<OkObjectResult>(await _controller.GetAll(refresh: true, CancellationToken.None));
        _ = await _providerManager.Received(1).RefreshAllAsync(Arg.Any<CancellationToken>());

        _ = _providerManager.GetProviderInfoAsync("claude", Arg.Any<CancellationToken>()).Returns(MakeInfo());
        _ = _providerManager.GetProviderInfoAsync("missing", Arg.Any<CancellationToken>()).Returns((ProviderInfo?)null);
        _ = Assert.IsType<OkObjectResult>(await _controller.GetById("claude", CancellationToken.None));
        _ = Assert.IsType<NotFoundObjectResult>(await _controller.GetById("missing", CancellationToken.None));

        var det = new ProviderDetectionResult(ProviderStatus.Ready, "OK", null);
        _ = _providerManager.DetectProviderDetailedAsync("claude", false, Arg.Any<CancellationToken>()).Returns(det);
        _ = _providerManager.DetectProviderDetailedAsync("missing", false, Arg.Any<CancellationToken>())
            .Returns<ProviderDetectionResult>(_ => throw new KeyNotFoundException());
        _ = Assert.IsType<OkObjectResult>(await _controller.GetDetailedStatus("claude", false, CancellationToken.None));
        _ = Assert.IsType<NotFoundObjectResult>(await _controller.GetDetailedStatus("missing", false, CancellationToken.None));

        var models = new List<ModelInfo> { new() { Id = "m1", DisplayName = "Model 1", ContextWindow = 128000, IsDefault = true, IsDisplayed = true } };
        _ = _providerManager.GetModelsAsync("claude", false, Arg.Any<CancellationToken>()).Returns(models);
        _ = _providerManager.GetModelsAsync("missing", false, Arg.Any<CancellationToken>())
            .Returns<IReadOnlyList<ModelInfo>>(_ => throw new KeyNotFoundException());
        _ = Assert.IsType<OkObjectResult>(await _controller.GetModels("claude", false, CancellationToken.None));
        _ = Assert.IsType<NotFoundObjectResult>(await _controller.GetModels("missing", false, CancellationToken.None));
    }

    [Fact]
    public async Task Authenticate_And_UpdateSettings_HandleSuccessAndNotFound()
    {
        var provider = Substitute.For<IProvider>();
        _ = provider.LaunchAuthenticationAsync(Arg.Any<CancellationToken>()).Returns("Launched");
        _ = _providerManager.GetProvider("claude").Returns(provider);
        _ = _providerManager.GetProvider("missing").Returns(_ => throw new KeyNotFoundException());

        _ = Assert.IsType<OkObjectResult>(await _controller.Authenticate("claude", CancellationToken.None));
        _ = Assert.IsType<NotFoundObjectResult>(await _controller.Authenticate("missing", CancellationToken.None));

        _ = Assert.IsType<OkObjectResult>(await _controller.UpdateModelSettings(
            "claude",
            new ProvidersController.UpdateModelSettingsRequest(new Dictionary<string, bool> { ["m1"] = false }),
            CancellationToken.None));

        _ = _providerManager.UpdateModelSettingsAsync("missing", Arg.Any<Dictionary<string, bool>>(), Arg.Any<CancellationToken>())
            .Returns(_ => Task.FromException(new KeyNotFoundException()));
        _ = Assert.IsType<NotFoundObjectResult>(await _controller.UpdateModelSettings(
            "missing",
            new ProvidersController.UpdateModelSettingsRequest([]),
            CancellationToken.None));

        _ = _providerManager.GetProviderInfoAsync("claude", Arg.Any<CancellationToken>()).Returns(MakeInfo());
        _ = Assert.IsType<OkObjectResult>(await _controller.UpdateSettings(
            "claude",
            new ProvidersController.UpdateProviderSettingsRequest(true, "m1", "high", null),
            CancellationToken.None));

        _ = _providerManager.UpdateProviderSettingsAsync("missing", Arg.Any<bool?>(), Arg.Any<string?>(), Arg.Any<string?>(), Arg.Any<Dictionary<string, bool>?>(), Arg.Any<CancellationToken>())
            .Returns(_ => Task.FromException(new KeyNotFoundException()));
        _ = Assert.IsType<NotFoundObjectResult>(await _controller.UpdateSettings(
            "missing",
            new ProvidersController.UpdateProviderSettingsRequest(false, null, null, null),
            CancellationToken.None));
    }
}
