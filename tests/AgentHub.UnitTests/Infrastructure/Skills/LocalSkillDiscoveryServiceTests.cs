using AIAgentHub.Application.Skills;
using AIAgentHub.Domain.Repositories;
using AIAgentHub.Domain.Skills;
using AIAgentHub.Domain.Workspaces;
using AIAgentHub.Infrastructure.Skills;
using AIAgentHub.Web.Controllers;

using Microsoft.AspNetCore.Mvc;

using NSubstitute;

namespace AgentHub.UnitTests.Infrastructure.Skills;

public sealed class LocalSkillDiscoveryServiceTests : IDisposable
{
    private readonly string _tempRoot;

    public LocalSkillDiscoveryServiceTests()
    {
        _tempRoot = Path.Combine(Path.GetTempPath(), $"ah_skills_{Guid.NewGuid():N}");
        _ = Directory.CreateDirectory(_tempRoot);
    }

    public void Dispose()
    {
        try
        {
            if (Directory.Exists(_tempRoot))
            {
                Directory.Delete(_tempRoot, recursive: true);
            }
        }
        catch (IOException)
        {
            // Ignore transient cleanup lock
        }
    }

    [Fact]
    public async Task DiscoverSkillsAsync_ParsesUserAndWorkspaceSkills_AndWorkspaceOverridesUser()
    {
        var userHome = Path.Combine(_tempRoot, "user");
        var workspaceRoot = Path.Combine(_tempRoot, "ws");

        var userCommitDir = Path.Combine(userHome, ".gemini", "config", "skills", "git-commit");
        var userDeployDir = Path.Combine(userHome, ".agents", "skills", "deploy");
        var wsDeployDir = Path.Combine(workspaceRoot, ".agents", "skills", "deploy");
        var wsFallbackDir = Path.Combine(workspaceRoot, ".claude", "skills", "fallback-skill");
        var noSkillMdDir = Path.Combine(workspaceRoot, ".agents", "skills", "empty-folder");

        _ = Directory.CreateDirectory(userCommitDir);
        _ = Directory.CreateDirectory(userDeployDir);
        _ = Directory.CreateDirectory(wsDeployDir);
        _ = Directory.CreateDirectory(wsFallbackDir);
        _ = Directory.CreateDirectory(noSkillMdDir);

        await File.WriteAllTextAsync(Path.Combine(userCommitDir, "SKILL.md"), """
            ---
            name: git-commit
            description: "Automated commit skill"
            author: Rafael
            ---
            # Git Commit
            """);

        await File.WriteAllTextAsync(Path.Combine(userDeployDir, "SKILL.md"), """
            ---
            name: deploy
            description: Global deploy
            ---
            """);

        await File.WriteAllTextAsync(Path.Combine(wsDeployDir, "SKILL.md"), """
            ---
            name: deploy
            description: Workspace deploy override
            ---
            """);

        await File.WriteAllTextAsync(Path.Combine(wsFallbackDir, "SKILL.md"), """
            # Fallback Title
            First summary line for fallback skill.
            """);

        var sut = new LocalSkillDiscoveryService(userHome);

        var result = await sut.DiscoverSkillsAsync(workspaceRoot);

        Assert.Equal(3, result.Count);
        Assert.Equal(["deploy", "fallback-skill", "git-commit"], result.Select(s => s.Name).ToArray());

        var deploy = result.Single(s => s.Name == "deploy");
        Assert.Equal("Workspace deploy override", deploy.Description);
        Assert.True(deploy.IsEnabled);

        var commit = result.Single(s => s.Name == "git-commit");
        Assert.Equal("Automated commit skill", commit.Description);
        Assert.Equal("Rafael", commit.Author);

        var fallback = result.Single(s => s.Name == "fallback-skill");
        Assert.Equal("First summary line for fallback skill.", fallback.Description);
    }

    [Fact]
    public async Task DiscoverSkillsAsync_WhenDirectoriesMissing_ReturnsEmptyList()
    {
        var missingHome = Path.Combine(_tempRoot, "missing_user");
        var sut = new LocalSkillDiscoveryService(missingHome);

        var result = await sut.DiscoverSkillsAsync(Path.Combine(_tempRoot, "missing_ws"));

        Assert.Empty(result);
    }

    [Fact]
    public async Task SkillsController_GetAll_MergesPersistedAndDiscoveredSkills()
    {
        var wsId = Guid.NewGuid();
        var persistedId = Guid.NewGuid();
        var workspace = Workspace.Create("WS", Path.Combine(_tempRoot, "ws_ctrl"), WorkspaceOrigin.Server);

        var skillRepo = Substitute.For<ISkillRepository>();
        var discovery = Substitute.For<ISkillDiscoveryService>();
        var wsRepo = Substitute.For<IWorkspaceRepository>();

        _ = wsRepo.GetByIdAsync(wsId, Arg.Any<CancellationToken>()).Returns(workspace);
        _ = discovery.DiscoverSkillsAsync(workspace.Path, Arg.Any<CancellationToken>())
            .Returns([
                new Skill { Id = Guid.NewGuid(), Name = "deploy", Description = "Deploy disk", IsEnabled = true, FilePath = "/ws/deploy/SKILL.md" },
                new Skill { Id = Guid.NewGuid(), Name = "review", Description = "Review disk", IsEnabled = true },
            ]);
        _ = skillRepo.GetAllAsync(Arg.Any<CancellationToken>())
            .Returns([
                new Skill { Id = persistedId, Name = "deploy", Description = "", IsEnabled = false },
                new Skill { Id = Guid.NewGuid(), Name = "custom-db", Description = "Stored in DB", IsEnabled = true },
            ]);

        var controller = new SkillsController(skillRepo, discovery, wsRepo);

        var actionResult = await controller.GetAll(wsId, CancellationToken.None);

        var ok = Assert.IsType<OkObjectResult>(actionResult);
        var returned = Assert.IsType<List<Skill>>(ok.Value);

        Assert.Equal(["custom-db", "deploy", "review"], returned.Select(s => s.Name).ToArray());

        var deploy = returned.Single(s => s.Name == "deploy");
        Assert.Equal(persistedId, deploy.Id);
        Assert.False(deploy.IsEnabled);
        Assert.Equal("Deploy disk", deploy.Description);
        Assert.Equal("/ws/deploy/SKILL.md", deploy.FilePath);
    }
}
