using AIAgentHub.Application.Conversations;
using AIAgentHub.Domain.Conversations;
using AIAgentHub.Web.Controllers;
using Microsoft.AspNetCore.Mvc;
using NSubstitute;

namespace AgentHub.UnitTests.Controllers;

public class ConversationsControllerTests
{
    private readonly IConversationService _conversationService = Substitute.For<IConversationService>();
    private readonly IConversationSwitchService _conversationSwitchService = Substitute.For<IConversationSwitchService>();
    private readonly ConversationsController _controller;

    public ConversationsControllerTests()
    {
        _controller = new ConversationsController(_conversationService, _conversationSwitchService, Microsoft.Extensions.Options.Options.Create(new AIAgentHub.Domain.Configuration.ProviderSwitchOptions()));
    }

    [Fact]
    public async Task SwitchProvider_CallsSwitchService_ReturnsOk()
    {
        var convId = Guid.NewGuid();
        var request = new SwitchProviderRequest("claude-code", "claude-3-7-sonnet", "all");
        var expectedResult = new SwitchProviderResult(convId, "claude-code", "claude-3-7-sonnet", 5, "sess-1");

        _ = _conversationSwitchService.SwitchProviderAsync(convId, request, Arg.Any<string?>(), Arg.Any<CancellationToken>())
            .Returns(expectedResult);

        var actionResult = await _controller.SwitchProvider(convId, request, CancellationToken.None);
        var okResult = Assert.IsType<OkObjectResult>(actionResult);
        Assert.Equal(expectedResult, okResult.Value);
    }

    [Fact]
    public async Task GetSessions_CallsSwitchService_ReturnsOk()
    {
        var convId = Guid.NewGuid();
        var sessions = new List<ConversationProviderSessionDto>
        {
            new(Guid.NewGuid(), convId, "gemini", "sess-1", null, 2, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow)
        };

        _ = _conversationSwitchService.GetSessionsAsync(convId, Arg.Any<CancellationToken>())
            .Returns(sessions);

        var actionResult = await _controller.GetSessions(convId, CancellationToken.None);
        var okResult = Assert.IsType<OkObjectResult>(actionResult);
        Assert.Equal(sessions, okResult.Value);
    }

    [Fact]
    public async Task SetPin_CallsConversationService_ReturnsOk()
    {
        var convId = Guid.NewGuid();
        var dto = new ConversationDto(convId, Guid.NewGuid(), "Pinned Conv", "gemini", null, null, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, 0, 0, null, ConversationStatus.Active, true);

        _ = _conversationService.SetPinnedAsync(convId, true, Arg.Any<CancellationToken>())
            .Returns(dto);

        var actionResult = await _controller.SetPin(convId, new ConversationsController.SetConversationPinRequest(true), CancellationToken.None);
        var okResult = Assert.IsType<OkObjectResult>(actionResult);
        Assert.Equal(dto, okResult.Value);
    }

    [Fact]
    public async Task SwitchProvider_InvalidOperation_ReturnsBadRequest()
    {
        var convId = Guid.NewGuid();
        var request = new SwitchProviderRequest("discontinued-prov", null, "all");

        _ = _conversationSwitchService.SwitchProviderAsync(convId, request, Arg.Any<string?>(), Arg.Any<CancellationToken>())
            .Returns<SwitchProviderResult>(_ => throw new InvalidOperationException("Provider discontinued"));

        var actionResult = await _controller.SwitchProvider(convId, request, CancellationToken.None);
        _ = Assert.IsType<BadRequestObjectResult>(actionResult);
    }

    [Fact]
    public async Task SwitchProvider_NotFound_ReturnsNotFound()
    {
        var convId = Guid.NewGuid();
        var request = new SwitchProviderRequest("non-existent", null, "all");

        _ = _conversationSwitchService.SwitchProviderAsync(convId, request, Arg.Any<string?>(), Arg.Any<CancellationToken>())
            .Returns<SwitchProviderResult>(_ => throw new KeyNotFoundException("Conversation not found"));

        var actionResult = await _controller.SwitchProvider(convId, request, CancellationToken.None);
        _ = Assert.IsType<NotFoundObjectResult>(actionResult);
    }

    [Fact]
    public async Task Crud_SwitchConfig_UpdateModel_AbortSwitch_And_Delete_ReturnExpectedResults()
    {
        var wsId = Guid.NewGuid();
        var convId = Guid.NewGuid();
        var dto = new ConversationDto(convId, wsId, "Conv", "claude", "m1", null, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, 0, 0, null, ConversationStatus.Active, false);
        var detail = new ConversationDetailDto(convId, wsId, "Conv", "claude", "m1", null, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, []);

        _ = Assert.IsType<OkObjectResult>(_controller.GetSwitchConfig());

        _ = _conversationService.GetByWorkspaceIdAsync(wsId, Arg.Any<CancellationToken>()).Returns([dto]);
        _ = Assert.IsType<OkObjectResult>(await _controller.GetByWorkspace(wsId, CancellationToken.None));

        _ = _conversationService.GetByIdAsync(convId, Arg.Any<CancellationToken>()).Returns(detail);
        _ = _conversationService.GetByIdAsync(Arg.Is<Guid>(g => g != convId), Arg.Any<CancellationToken>()).Returns((ConversationDetailDto?)null);
        _ = Assert.IsType<OkObjectResult>(await _controller.GetById(convId, CancellationToken.None));
        _ = Assert.IsType<NotFoundObjectResult>(await _controller.GetById(Guid.NewGuid(), CancellationToken.None));

        var createReq = new CreateConversationRequest(wsId, "Conv", "claude", "m1");
        _ = _conversationService.CreateAsync(createReq, Arg.Any<CancellationToken>()).Returns(dto);
        _ = Assert.IsType<CreatedAtActionResult>(await _controller.Create(createReq, CancellationToken.None));

        _ = _conversationService.RenameAsync(convId, "NewTitle", Arg.Any<CancellationToken>()).Returns(dto);
        _ = Assert.IsType<OkObjectResult>(await _controller.Rename(convId, new ConversationsController.RenameConversationRequest("NewTitle"), CancellationToken.None));

        _ = Assert.IsType<NotFoundObjectResult>(await _controller.UpdateModel(Guid.NewGuid(), new ConversationsController.UpdateConversationModelRequest("m2"), CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await _controller.UpdateModel(convId, new ConversationsController.UpdateConversationModelRequest("m2", null, "high"), CancellationToken.None));

        _ = _conversationSwitchService.AbortSwitchAsync(convId, Arg.Any<string?>(), Arg.Any<CancellationToken>()).Returns(detail);
        _ = Assert.IsType<OkObjectResult>(await _controller.AbortSwitch(convId, CancellationToken.None));
        _ = _conversationSwitchService.AbortSwitchAsync(Arg.Is<Guid>(g => g != convId), Arg.Any<string?>(), Arg.Any<CancellationToken>())
            .Returns<ConversationDetailDto>(_ => throw new KeyNotFoundException("Not found"));
        _ = Assert.IsType<NotFoundObjectResult>(await _controller.AbortSwitch(Guid.NewGuid(), CancellationToken.None));

        _ = Assert.IsType<NoContentResult>(await _controller.Delete(convId, CancellationToken.None));
        await _conversationService.Received(1).DeleteAsync(convId, Arg.Any<CancellationToken>());
    }
}
