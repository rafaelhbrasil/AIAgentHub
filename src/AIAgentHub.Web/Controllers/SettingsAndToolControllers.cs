using System.Net.NetworkInformation;

using AIAgentHub.Application.Execution;
using AIAgentHub.Application.Skills;
using AIAgentHub.Domain.Repositories;
using AIAgentHub.Domain.Security;
using AIAgentHub.Domain.Skills;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

using IAppAuthService = AIAgentHub.Application.Security.IAuthenticationService;

namespace AIAgentHub.Web.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/permissions")]
public sealed class PermissionsController(IPermissionService permissionService) : ControllerBase
{
    private readonly IPermissionService _permissionService = permissionService;

    [HttpGet]
    public async Task<IActionResult> GetByConversation([FromQuery] Guid conversationId, CancellationToken cancellationToken)
    {
        var requests = await _permissionService.GetRequestsByConversationAsync(conversationId, cancellationToken);
        return Ok(requests);
    }

    public sealed record DecidePermissionRequest(bool? Approve);

    [HttpPost("{id:guid}/decide")]
    public async Task<IActionResult> Decide(Guid id, [FromBody] DecidePermissionRequest request, CancellationToken cancellationToken)
    {
        try
        {
            var updated = await _permissionService.DecideAsync(id, request.Approve ?? false, cancellationToken);
            return Ok(updated);
        }
        catch (KeyNotFoundException)
        {
            return NotFound(new { code = "permission_request_not_found", message = $"Permission request {id} was not found." });
        }
    }
}

[ApiController]
[Authorize]
[Route("api/v1/settings")]
public sealed class SettingsController(IServerSettingsRepository settingsRepository, IAppAuthService authService) : ControllerBase
{
    private readonly IServerSettingsRepository _settingsRepository = settingsRepository;
    private readonly IAppAuthService _authService = authService;

    public sealed record UpdateServerSettingsRequest(
        NetworkMode? NetworkMode,
        int? ListeningPortHttps = null,
        int? ListeningPortHttp = null,
        List<string>? SelectedInterfaces = null,
        string? Theme = null);

    [HttpGet]
    public async Task<IActionResult> GetSettings(CancellationToken cancellationToken)
    {
        var settings = await _settingsRepository.GetAsync(cancellationToken);
        return Ok(settings);
    }

    [HttpPut("{id:guid}")]
    public async Task<IActionResult> UpdateSettings(Guid id, [FromBody] UpdateServerSettingsRequest request, CancellationToken cancellationToken)
    {
        var existing = await _settingsRepository.GetAsync(cancellationToken);
        if (existing.Id != id)
        {
            return NotFound(new { code = "settings_not_found", message = $"Server settings with ID '{id}' was not found." });
        }

        existing.NetworkMode = request.NetworkMode ?? NetworkMode.Localhost;
        if (request.ListeningPortHttps.HasValue)
        {
            existing.ListeningPortHttps = request.ListeningPortHttps.Value;
        }

        if (request.ListeningPortHttp.HasValue)
        {
            existing.ListeningPortHttp = request.ListeningPortHttp.Value;
        }

        if (request.SelectedInterfaces != null)
        {
            existing.SelectedInterfaces = request.SelectedInterfaces;
        }

        if (!string.IsNullOrWhiteSpace(request.Theme))
        {
            existing.Theme = request.Theme;
        }

        existing.UpdatedAtUtc = DateTimeOffset.UtcNow;

        await _settingsRepository.UpdateAsync(existing, cancellationToken);
        return Ok(existing);
    }

    [HttpGet("recovery-code")]
    public async Task<IActionResult> GetRecoveryCode(CancellationToken cancellationToken)
    {
        var admin = await _authService.GetAdminAsync(cancellationToken);
        return admin == null
            ? NotFound()
            : Ok(new
            {
                username = admin.Username,
                hasRecoveryCode = !string.IsNullOrEmpty(admin.RecoveryCodeHash)
            });
    }
}

[ApiController]
[Authorize]
[Route("api/v1/settings")]
public sealed class NetworkSettingsController : ControllerBase
{
    [HttpGet("network-interfaces")]
    public IActionResult GetNetworkInterfaces()
    {
        var list = new List<object>();
        foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (nic.OperationalStatus != OperationalStatus.Up)
            {
                continue;
            }

            var props = nic.GetIPProperties();
            foreach (var addr in props.UnicastAddresses)
            {
                if (addr.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork)
                {
                    list.Add(new
                    {
                        name = nic.Name,
                        description = nic.Description,
                        ipAddress = addr.Address.ToString(),
                        status = nic.OperationalStatus.ToString()
                    });
                }
            }
        }
        return Ok(list);
    }
}

[ApiController]
[Authorize]
[Route("api/v1/skills")]
public sealed class SkillsController(
    ISkillRepository skillRepository,
    ISkillDiscoveryService skillDiscoveryService,
    IWorkspaceRepository workspaceRepository) : ControllerBase
{
    private readonly ISkillRepository _skillRepository = skillRepository;
    private readonly ISkillDiscoveryService _skillDiscoveryService = skillDiscoveryService;
    private readonly IWorkspaceRepository _workspaceRepository = workspaceRepository;

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] Guid? workspaceId, CancellationToken cancellationToken)
    {
        string? workspacePath = null;
        if (workspaceId.HasValue && workspaceId.Value != Guid.Empty)
        {
            var workspace = await _workspaceRepository.GetByIdAsync(workspaceId.Value, cancellationToken);
            workspacePath = workspace?.Path;
        }

        var persisted = await _skillRepository.GetAllAsync(cancellationToken);
        var discovered = await _skillDiscoveryService.DiscoverSkillsAsync(workspacePath, cancellationToken);

        var merged = new Dictionary<string, Skill>(StringComparer.OrdinalIgnoreCase);
        foreach (var skill in discovered)
        {
            merged[skill.Name] = skill;
        }

        foreach (var skill in persisted)
        {
            if (merged.TryGetValue(skill.Name, out var diskSkill))
            {
                merged[skill.Name] = new Skill
                {
                    Id = skill.Id,
                    Name = skill.Name,
                    Description = string.IsNullOrWhiteSpace(skill.Description) ? diskSkill.Description : skill.Description,
                    Author = skill.Author ?? diskSkill.Author,
                    ProviderId = skill.ProviderId ?? diskSkill.ProviderId,
                    IsEnabled = skill.IsEnabled,
                    FilePath = string.IsNullOrWhiteSpace(skill.FilePath) ? diskSkill.FilePath : skill.FilePath,
                    Content = string.IsNullOrWhiteSpace(skill.Content) ? diskSkill.Content : skill.Content,
                    CreatedAtUtc = skill.CreatedAtUtc,
                };
            }
            else
            {
                merged[skill.Name] = skill;
            }
        }

        var ordered = merged.Values
            .OrderBy(s => s.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();

        return Ok(ordered);
    }
}

[ApiController]
[Authorize]
[Route("api/v1/mcps")]
public sealed class McpsController(IMcpServerRepository mcpRepository) : ControllerBase
{
    private readonly IMcpServerRepository _mcpRepository = mcpRepository;

    [HttpGet]
    public async Task<IActionResult> GetAll(CancellationToken cancellationToken)
    {
        var mcps = await _mcpRepository.GetAllAsync(cancellationToken);
        return Ok(mcps);
    }
}
