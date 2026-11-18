using AIAgentHub.Application.Filesystem;
using AIAgentHub.Application.Workspaces;
using AIAgentHub.Domain.Repositories;
using AIAgentHub.Domain.Workspaces;

using NSubstitute;

namespace AgentHub.UnitTests.Application.Workspaces;

public sealed class WorkspaceServiceTests
{
    [Fact]
    public async Task WorkspaceService_CrudOperations_ShouldWork()
    {
        var repo = Substitute.For<IWorkspaceRepository>();
        var fs = Substitute.For<IFilesystemService>();
        var validator = Substitute.For<ISystemPathValidator>();
        var providerMgr = Substitute.For<AIAgentHub.Application.Providers.IProviderManager>();
        var service = new WorkspaceService(repo, fs, validator, providerMgr);

        var ws1 = Workspace.Create("WS1", Path.GetTempPath());
        _ = repo.GetAllAsync(Arg.Any<CancellationToken>()).Returns(new List<Workspace> { ws1 });
        _ = repo.GetByIdAsync(ws1.Id, Arg.Any<CancellationToken>()).Returns(ws1);

        var all = await service.GetAllAsync();
        _ = Assert.Single(all);
        Assert.Equal("WS1", all[0].Name);

        var found = await service.GetByIdAsync(ws1.Id);
        Assert.NotNull(found);
        Assert.Equal("WS1", found!.Name);

        var notFound = await service.GetByIdAsync(Guid.NewGuid());
        Assert.Null(notFound);

        // Create new
        _ = fs.SuggestWorkspaceName(Arg.Any<string>()).Returns("SuggestedName");
        var createReq = new CreateWorkspaceRequest(null!, Path.GetTempPath(), WorkspaceOrigin.Server, "gemini", "gemini-2.5-pro");
        var created = await service.CreateAsync(createReq);
        Assert.Equal("SuggestedName", created.Name);

        // Create existing path -> touches
        _ = repo.GetByPathAsync(Arg.Any<string>(), Arg.Any<CancellationToken>()).Returns(ws1);
        var existingResult = await service.CreateAsync(new CreateWorkspaceRequest("WS1", Path.GetTempPath()));
        Assert.Equal(ws1.Id, existingResult.Id);
        await repo.Received(1).UpdateAsync(ws1, Arg.Any<CancellationToken>());

        // Update
        var updateReq = new UpdateWorkspaceRequest("RenamedWS", new WorkspaceSettings { DefaultProviderId = "claude" });
        var updated = await service.UpdateAsync(ws1.Id, updateReq);
        Assert.Equal("RenamedWS", updated.Name);

        _ = await Assert.ThrowsAsync<KeyNotFoundException>(() => service.UpdateAsync(Guid.NewGuid(), updateReq));

        // Delete & Touch
        await service.DeleteAsync(ws1.Id);
        await repo.Received(1).DeleteAsync(ws1.Id, Arg.Any<CancellationToken>());

        await service.TouchAsync(ws1.Id);
        await service.TouchAsync(Guid.NewGuid());
    }

    [Fact]
    public async Task WorkspaceService_CreateAsync_ForbiddenPath_ShouldThrowArgumentException()
    {
        var repo = Substitute.For<IWorkspaceRepository>();
        var fs = Substitute.For<IFilesystemService>();
        var validator = Substitute.For<ISystemPathValidator>();

        var reasonOut = "Directory is a protected system folder.";
        _ = validator.IsPathForbidden(Arg.Any<string>(), out Arg.Any<string?>())
            .Returns(x =>
            {
                x[1] = reasonOut;
                return true;
            });

        var service = new WorkspaceService(repo, fs, validator, Substitute.For<AIAgentHub.Application.Providers.IProviderManager>());
        var request = new CreateWorkspaceRequest("WindowsWS", @"C:\Windows", WorkspaceOrigin.Server);

        var ex = await Assert.ThrowsAsync<ArgumentException>(() => service.CreateAsync(request));
        Assert.Contains("protected system folder", ex.Message);
    }

    [Fact]
    public async Task WorkspaceService_Clone_Favorite_And_Archive_HandleValidAndErrorPaths()
    {
        var repo = Substitute.For<IWorkspaceRepository>();
        var fs = Substitute.For<IFilesystemService>();
        var validator = Substitute.For<ISystemPathValidator>();
        var providerMgr = Substitute.For<AIAgentHub.Application.Providers.IProviderManager>();
        var gitService = Substitute.For<AIAgentHub.Application.Git.IGitService>();

        var serviceWithoutGit = new WorkspaceService(repo, fs, validator, providerMgr, null);
        _ = await Assert.ThrowsAsync<ArgumentException>(() => serviceWithoutGit.CloneAsync(new CloneWorkspaceRequest("", @"D:\Temp\r")));
        _ = await Assert.ThrowsAsync<InvalidOperationException>(() => serviceWithoutGit.CloneAsync(new CloneWorkspaceRequest("https://example.com/r.git", @"D:\Temp\r")));

        var service = new WorkspaceService(repo, fs, validator, providerMgr, gitService);
        _ = gitService.CloneAsync("https://example.com/fail.git", Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns(new AIAgentHub.Application.Git.GitOperationResult(false, "", "Auth failed"));
        _ = await Assert.ThrowsAsync<InvalidOperationException>(() => service.CloneAsync(new CloneWorkspaceRequest("https://example.com/fail.git", @"D:\Temp\r")));

        _ = gitService.CloneAsync("https://example.com/ok.git", Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns(new AIAgentHub.Application.Git.GitOperationResult(true, "Cloned", null));
        _ = providerMgr.GetAllAsync(Arg.Any<CancellationToken>())
            .Returns([new AIAgentHub.Domain.Providers.ProviderInfo { Id = "claude", Status = AIAgentHub.Domain.Providers.ProviderStatus.Ready }]);
        _ = fs.SuggestWorkspaceName(Arg.Any<string>()).Returns("ok");

        var cloned = await service.CloneAsync(new CloneWorkspaceRequest("https://example.com/ok.git", Path.Combine(Path.GetTempPath(), "clone_ws")));
        Assert.Equal("ok", cloned.Name);
        Assert.Equal("claude", cloned.Settings.DefaultProviderId);

        var ws = Workspace.Create("FavWs", Path.GetTempPath());
        _ = repo.GetByIdAsync(ws.Id, Arg.Any<CancellationToken>()).Returns(ws);

        var fav = await service.SetFavoriteAsync(ws.Id, true);
        Assert.True(fav.IsFavorite);
        var arch = await service.SetArchivedAsync(ws.Id, true);
        Assert.True(arch.IsArchived);

        _ = await Assert.ThrowsAsync<KeyNotFoundException>(() => service.SetFavoriteAsync(Guid.NewGuid(), true));
        _ = await Assert.ThrowsAsync<KeyNotFoundException>(() => service.SetArchivedAsync(Guid.NewGuid(), true));
    }
}
