using AIAgentHub.Infrastructure.Realtime;
using Microsoft.AspNetCore.SignalR;
using NSubstitute;

namespace AgentHub.UnitTests.Infrastructure.Realtime;

public class SignalRAgentRealtimeBroadcasterTests
{
    private readonly IHubContext<AgentHubHub> _hubContext = Substitute.For<IHubContext<AgentHubHub>>();
    private readonly IHubClients _hubClients = Substitute.For<IHubClients>();
    private readonly IClientProxy _groupProxy = Substitute.For<IClientProxy>();
    private readonly IClientProxy _userProxy = Substitute.For<IClientProxy>();
    private readonly IClientProxy _allProxy = Substitute.For<IClientProxy>();

    public SignalRAgentRealtimeBroadcasterTests()
    {
        _ = _hubContext.Clients.Returns(_hubClients);
        _ = _hubClients.Group(Arg.Any<string>()).Returns(_groupProxy);
        _ = _hubClients.User(Arg.Any<string>()).Returns(_userProxy);
        _ = _hubClients.All.Returns(_allProxy);
    }

    [Fact]
    public void GetGroupName_WithUserId_ReturnsScopedFormat()
    {
        var convId = Guid.NewGuid();
        var group = AgentHubHub.GetGroupName("User123", convId);
        Assert.Equal($"usr_user123_conv_{convId}", group);
    }

    [Fact]
    public void GetGroupName_WithoutUserId_ReturnsFallbackFormat()
    {
        var convId = Guid.NewGuid();
        var group = AgentHubHub.GetGroupName(null, convId);
        Assert.Equal($"conv_{convId}", group);

        var emptyGroup = AgentHubHub.GetGroupName("   ", convId);
        Assert.Equal($"conv_{convId}", emptyGroup);
    }

    [Fact]
    public async Task SendMessageStreamChunkAsync_WithUserId_TargetsUserScopedGroup()
    {
        var broadcaster = new SignalRAgentRealtimeBroadcaster(_hubContext);
        var convId = Guid.NewGuid();

        await broadcaster.SendMessageStreamChunkAsync(convId, "hello", "User42");

        _ = _hubClients.Received(1).Group($"usr_user42_conv_{convId}");
        await _groupProxy.Received(1).SendCoreAsync(
            "streamChunk",
            Arg.Is<object?[]>(args => args.Length == 1),
            Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task SendConversationEventAsync_WithUserId_TargetsUserScopedGroup()
    {
        var broadcaster = new SignalRAgentRealtimeBroadcaster(_hubContext);
        var convId = Guid.NewGuid();

        await broadcaster.SendConversationEventAsync("conversation.started", convId, new { status = "active" }, "User42");

        _ = _hubClients.Received(1).Group($"usr_user42_conv_{convId}");
        await _groupProxy.Received(1).SendCoreAsync(
            "conversationEvent",
            Arg.Is<object?[]>(args => args.Length == 1),
            Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task SendNotificationAsync_WithUserId_TargetsUser()
    {
        var broadcaster = new SignalRAgentRealtimeBroadcaster(_hubContext);

        await broadcaster.SendNotificationAsync("info", "Test Title", "Test Message", "User42");

        _ = _hubClients.Received(1).User("User42");
        await _userProxy.Received(1).SendCoreAsync(
            "notification",
            Arg.Is<object?[]>(args => args.Length == 1),
            Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task SendNotificationAsync_WithoutUserId_TargetsAll()
    {
        var broadcaster = new SignalRAgentRealtimeBroadcaster(_hubContext);

        await broadcaster.SendNotificationAsync("info", "Test Title", "Test Message");

        _ = _hubClients.Received(1).All;
        await _allProxy.Received(1).SendCoreAsync(
            "notification",
            Arg.Is<object?[]>(args => args.Length == 1),
            Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task SendProviderStatus_DiffCreated_PermissionRequested_And_HubJoinLeave_Work()
    {
        var broadcaster = new SignalRAgentRealtimeBroadcaster(_hubContext);
        var convId = Guid.NewGuid();

        await broadcaster.SendProviderStatusChangedAsync("claude", AIAgentHub.Domain.Providers.ProviderStatus.Ready);
        await _allProxy.Received(1).SendCoreAsync("providerStatusChanged", Arg.Any<object?[]>(), Arg.Any<CancellationToken>());

        var fc = AIAgentHub.Domain.FileChanges.FileChange.Create(convId, "a.ts", AIAgentHub.Domain.FileChanges.FileChangeType.Modified);
        await broadcaster.SendDiffCreatedAsync(convId, fc, "admin");
        await _groupProxy.Received(1).SendCoreAsync("diffCreated", Arg.Any<object?[]>(), Arg.Any<CancellationToken>());

        var perm = AIAgentHub.Domain.Permissions.PermissionRequest.Create(convId, "claude", AIAgentHub.Domain.Permissions.PermissionType.CommandExecution, "ls", "list");
        await broadcaster.SendPermissionRequestedAsync(perm, "admin");
        await _groupProxy.Received(1).SendCoreAsync("permissionRequested", Arg.Any<object?[]>(), Arg.Any<CancellationToken>());

        var groups = Substitute.For<IGroupManager>();
        var hubContext = Substitute.For<HubCallerContext>();
        _ = hubContext.ConnectionId.Returns("conn-1");
        _ = hubContext.UserIdentifier.Returns("admin");
        var hub = new AgentHubHub { Groups = groups, Context = hubContext };

        await hub.JoinConversation(convId.ToString());
        await groups.Received(1).AddToGroupAsync("conn-1", $"usr_admin_conv_{convId}", Arg.Any<CancellationToken>());
        await groups.Received(1).AddToGroupAsync("conn-1", $"conv_{convId}", Arg.Any<CancellationToken>());

        await hub.LeaveConversation(convId.ToString());
        await groups.Received(1).RemoveFromGroupAsync("conn-1", $"usr_admin_conv_{convId}", Arg.Any<CancellationToken>());
        await groups.Received(1).RemoveFromGroupAsync("conn-1", $"conv_{convId}", Arg.Any<CancellationToken>());

        await hub.JoinConversation("RAW-ID");
        await groups.Received(1).AddToGroupAsync("conn-1", "conv_raw-id", Arg.Any<CancellationToken>());
        await hub.LeaveConversation("RAW-ID");
        await groups.Received(1).RemoveFromGroupAsync("conn-1", "conv_raw-id", Arg.Any<CancellationToken>());
    }
}
