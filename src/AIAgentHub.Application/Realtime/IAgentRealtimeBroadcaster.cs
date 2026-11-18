using AIAgentHub.Domain.FileChanges;
using AIAgentHub.Domain.Permissions;
using AIAgentHub.Domain.Providers;

namespace AIAgentHub.Application.Realtime;

public interface IAgentRealtimeBroadcaster
{
    Task SendMessageStreamChunkAsync(Guid conversationId, string chunk, string? userId = null, CancellationToken cancellationToken = default);
    Task SendConversationEventAsync(string eventName, Guid conversationId, object payload, string? userId = null, CancellationToken cancellationToken = default);
    Task SendProviderStatusChangedAsync(string providerId, ProviderStatus status, CancellationToken cancellationToken = default);
    Task SendDiffCreatedAsync(Guid conversationId, FileChange change, string? userId = null, CancellationToken cancellationToken = default);
    Task SendPermissionRequestedAsync(PermissionRequest request, string? userId = null, CancellationToken cancellationToken = default);
    Task SendNotificationAsync(string level, string title, string message, string? userId = null, CancellationToken cancellationToken = default);
}
