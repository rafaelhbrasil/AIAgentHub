using AIAgentHub.Application.Execution;
using AIAgentHub.Application.Security;
using AIAgentHub.Application.Skills;
using AIAgentHub.Domain.Mcp;
using AIAgentHub.Domain.Permissions;
using AIAgentHub.Domain.Repositories;
using AIAgentHub.Domain.Security;
using AIAgentHub.Domain.Skills;
using AIAgentHub.Web.Controllers;
using Microsoft.AspNetCore.Mvc;
using NSubstitute;

namespace AgentHub.UnitTests.Controllers;

public sealed class SettingsAndToolControllersTests
{
    [Fact]
    public async Task PermissionsController_GetAndDecide_HandleFoundAndNotFound()
    {
        var permService = Substitute.For<IPermissionService>();
        var controller = new PermissionsController(permService);
        var convId = Guid.NewGuid();
        var req = PermissionRequest.Create(convId, "claude", PermissionType.CommandExecution, "ls", "list");

        _ = permService.GetRequestsByConversationAsync(convId, Arg.Any<CancellationToken>()).Returns([req]);
        var getOk = Assert.IsType<OkObjectResult>(await controller.GetByConversation(convId, CancellationToken.None));
        _ = Assert.Single(Assert.IsType<IReadOnlyList<PermissionRequest>>(getOk.Value, exactMatch: false));

        _ = permService.DecideAsync(req.Id, true, Arg.Any<CancellationToken>()).Returns(req);
        _ = Assert.IsType<OkObjectResult>(await controller.Decide(req.Id, new PermissionsController.DecidePermissionRequest(true), CancellationToken.None));

        _ = permService.DecideAsync(req.Id, false, Arg.Any<CancellationToken>())
            .Returns<PermissionRequest>(_ => throw new KeyNotFoundException());
        _ = Assert.IsType<NotFoundObjectResult>(await controller.Decide(req.Id, new PermissionsController.DecidePermissionRequest(null), CancellationToken.None));
    }

    [Fact]
    public async Task SettingsController_GetAndUpdate_HandleIdMatchAndMismatch()
    {
        var repo = Substitute.For<IServerSettingsRepository>();
        var settings = new ServerSettings();
        _ = repo.GetAsync(Arg.Any<CancellationToken>()).Returns(settings);
        var controller = new SettingsController(repo);

        var getOk = Assert.IsType<OkObjectResult>(await controller.GetSettings(CancellationToken.None));
        Assert.Same(settings, getOk.Value);

        _ = Assert.IsType<NotFoundObjectResult>(await controller.UpdateSettings(
            Guid.NewGuid(),
            new SettingsController.UpdateServerSettingsRequest(NetworkMode.Lan),
            CancellationToken.None));

        var updateReq = new SettingsController.UpdateServerSettingsRequest(
            NetworkMode.SelectedInterfaces,
            ListeningPortHttps: 6443,
            ListeningPortHttp: 6080,
            SelectedInterfaces: ["127.0.0.1"],
            Theme: "light");

        var ok = Assert.IsType<OkObjectResult>(await controller.UpdateSettings(settings.Id, updateReq, CancellationToken.None));
        var updated = Assert.IsType<ServerSettings>(ok.Value);
        Assert.Equal(NetworkMode.SelectedInterfaces, updated.NetworkMode);
        Assert.Equal(6443, updated.ListeningPortHttps);
        Assert.Equal(6080, updated.ListeningPortHttp);
        Assert.Equal("light", updated.Theme);
        await repo.Received(1).UpdateAsync(settings, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task RecoverySettings_NetworkSettings_Skills_And_Mcps_Controllers_ReturnExpectedData()
    {
        var authService = Substitute.For<IAuthenticationService>();
        var recoveryCtrl = new RecoverySettingsController(authService);

        _ = authService.GetAdminAsync(Arg.Any<CancellationToken>()).Returns((UserAccount?)null);
        _ = Assert.IsType<NotFoundResult>(await recoveryCtrl.GetRecoveryCode(CancellationToken.None));

        var account = UserAccount.Create("admin", "hash", "salt", "rec-hash");
        _ = authService.GetAdminAsync(Arg.Any<CancellationToken>()).Returns(account);
        _ = Assert.IsType<OkObjectResult>(await recoveryCtrl.GetRecoveryCode(CancellationToken.None));

        var netCtrl = new NetworkSettingsController();
        _ = Assert.IsType<OkObjectResult>(netCtrl.GetNetworkInterfaces());

        var skillRepo = Substitute.For<ISkillRepository>();
        var skillDiscovery = Substitute.For<ISkillDiscoveryService>();
        var workspaceRepo = Substitute.For<IWorkspaceRepository>();
        _ = skillRepo.GetAllAsync(Arg.Any<CancellationToken>()).Returns([new Skill { Name = "s1" }]);
        _ = skillDiscovery.DiscoverSkillsAsync(Arg.Any<string?>(), Arg.Any<CancellationToken>()).Returns([]);
        var skillsCtrl = new SkillsController(skillRepo, skillDiscovery, workspaceRepo);
        var skillsOk = Assert.IsType<OkObjectResult>(await skillsCtrl.GetAll(null, CancellationToken.None));
        _ = Assert.Single(Assert.IsType<IReadOnlyList<Skill>>(skillsOk.Value, exactMatch: false));

        var mcpRepo = Substitute.For<IMcpServerRepository>();
        _ = mcpRepo.GetAllAsync(Arg.Any<CancellationToken>()).Returns([new McpServer { Name = "m1", Command = "npx" }]);
        var mcpsCtrl = new McpsController(mcpRepo);
        var mcpsOk = Assert.IsType<OkObjectResult>(await mcpsCtrl.GetAll(CancellationToken.None));
        _ = Assert.Single(Assert.IsType<IReadOnlyList<McpServer>>(mcpsOk.Value, exactMatch: false));
    }
}
