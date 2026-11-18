using System.Security.Claims;
using AIAgentHub.Application.Execution;
using AIAgentHub.Web.Controllers;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using NSubstitute;

namespace AgentHub.UnitTests.Controllers;

public sealed class ExecuteControllerTests
{
    private readonly IServiceScopeFactory _scopeFactory = Substitute.For<IServiceScopeFactory>();
    private readonly IActiveExecutionTracker _tracker = Substitute.For<IActiveExecutionTracker>();
    private readonly IExecutionOrchestrator _orchestrator = Substitute.For<IExecutionOrchestrator>();
    private readonly ILogger<ExecuteController> _logger = Substitute.For<ILogger<ExecuteController>>();
    private readonly ExecuteController _controller;

    public ExecuteControllerTests()
    {
        var sp = Substitute.For<IServiceProvider>();
        _ = sp.GetService(typeof(IExecutionOrchestrator)).Returns(_orchestrator);
        var scope = Substitute.For<IServiceScope>();
        _ = scope.ServiceProvider.Returns(sp);
        _ = _scopeFactory.CreateScope().Returns(scope);

        var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, "admin")], "Cookies");
        _controller = new ExecuteController(_scopeFactory, _tracker, _logger)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(identity) }
            }
        };
    }

    [Fact]
    public void ExecutePrompt_ReturnsBadRequest_WhenPromptIsWhitespace()
    {
        var result = _controller.ExecutePrompt(Guid.NewGuid(), new ExecuteController.PromptRequest("   "));
        _ = Assert.IsType<BadRequestObjectResult>(result);
    }

    [Fact]
    public void ExecutePrompt_ReturnsConflict_WhenExecutionAlreadyRunning()
    {
        var id = Guid.NewGuid();
        _ = _tracker.TryStart(id, Arg.Any<CancellationTokenSource>()).Returns(false);

        var result = _controller.ExecutePrompt(id, new ExecuteController.PromptRequest("Fix bug"));
        _ = Assert.IsType<ConflictObjectResult>(result);
    }

    [Fact]
    public async Task ExecutePrompt_ReturnsAccepted_AndDispatchesOrchestrator()
    {
        var id = Guid.NewGuid();
        var dispatched = new TaskCompletionSource();
        _ = _tracker.TryStart(id, Arg.Any<CancellationTokenSource>()).Returns(true);
        _ = _orchestrator.ExecuteAsync(id, "Fix bug", "admin", Arg.Any<CancellationToken>())
            .Returns(_ =>
            {
                dispatched.SetResult();
                return Task.CompletedTask;
            });

        var result = _controller.ExecutePrompt(id, new ExecuteController.PromptRequest("Fix bug"));
        _ = Assert.IsType<AcceptedResult>(result);
        await dispatched.Task.WaitAsync(TimeSpan.FromSeconds(5));
        await _orchestrator.Received(1).ExecuteAsync(id, "Fix bug", "admin", Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task AbortExecution_CallsOrchestratorAbort_AndReturnsOk()
    {
        var id = Guid.NewGuid();
        var result = await _controller.AbortExecution(id);

        _ = Assert.IsType<OkObjectResult>(result);
        await _orchestrator.Received(1).AbortAsync(id, "admin");
    }
}
