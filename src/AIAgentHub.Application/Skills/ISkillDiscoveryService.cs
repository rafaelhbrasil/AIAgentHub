using AIAgentHub.Domain.Skills;

namespace AIAgentHub.Application.Skills;

/// <summary>
/// Discovers locally installed agent skills from user-global and workspace-scoped skill directories.
/// </summary>
public interface ISkillDiscoveryService
{
    Task<IReadOnlyList<Skill>> DiscoverSkillsAsync(string? workspacePath = null, CancellationToken cancellationToken = default);
}
