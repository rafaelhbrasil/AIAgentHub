using AIAgentHub.Domain.Workspaces;

namespace AIAgentHub.Application.Workspaces;

public sealed record WorkspaceDto(
    Guid Id,
    string Name,
    string Path,
    WorkspaceOrigin Origin,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset LastAccessedAtUtc,
    WorkspaceSettings Settings,
    int ConversationCount,
    bool IsFavorite = false,
    bool IsArchived = false);

public sealed record CreateWorkspaceRequest(
    string Name,
    string Path,
    WorkspaceOrigin Origin = WorkspaceOrigin.Server,
    string? DefaultProviderId = null,
    string? DefaultModelId = null,
    bool IsFavorite = false);

public sealed record UpdateWorkspaceRequest(
    string Name,
    WorkspaceSettings Settings);

public sealed record CloneWorkspaceRequest(
    string CloneUrl,
    string TargetDirectory,
    string? WorkspaceName = null,
    string? DefaultProviderId = null,
    string? DefaultModelId = null);

public interface IWorkspaceService
{
    Task<IReadOnlyList<WorkspaceDto>> GetAllAsync(CancellationToken cancellationToken = default);
    Task<WorkspaceDto?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<WorkspaceDto> CreateAsync(CreateWorkspaceRequest request, CancellationToken cancellationToken = default);
    Task<WorkspaceDto> CloneAsync(CloneWorkspaceRequest request, CancellationToken cancellationToken = default);
    Task<WorkspaceDto> UpdateAsync(Guid id, UpdateWorkspaceRequest request, CancellationToken cancellationToken = default);
    Task<WorkspaceDto> SetFavoriteAsync(Guid id, bool isFavorite, CancellationToken cancellationToken = default);
    Task<WorkspaceDto> SetArchivedAsync(Guid id, bool isArchived, CancellationToken cancellationToken = default);
    Task DeleteAsync(Guid id, CancellationToken cancellationToken = default);
    Task TouchAsync(Guid id, CancellationToken cancellationToken = default);
}
