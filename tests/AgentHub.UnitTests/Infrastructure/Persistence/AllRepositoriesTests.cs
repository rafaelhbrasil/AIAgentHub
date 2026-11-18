using AIAgentHub.Domain.Conversations;
using AIAgentHub.Domain.FileChanges;
using AIAgentHub.Domain.Mcp;
using AIAgentHub.Domain.Permissions;
using AIAgentHub.Domain.Providers;
using AIAgentHub.Domain.Security;
using AIAgentHub.Domain.Skills;
using AIAgentHub.Domain.Workspaces;
using AIAgentHub.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace AgentHub.UnitTests.Infrastructure.Persistence;

public sealed class AllRepositoriesTests : IDisposable
{
    private readonly string _tempDb;
    private readonly DbContextOptions<AgentHubDbContext> _options;

    public AllRepositoriesTests()
    {
        _tempDb = Path.Combine(Path.GetTempPath(), $"AgentHubRepos_{Guid.NewGuid():N}.db");
        _options = new DbContextOptionsBuilder<AgentHubDbContext>()
            .UseSqlite($"Data Source={_tempDb}")
            .ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.RelationalEventId.PendingModelChangesWarning))
            .Options;

        using var db = new AgentHubDbContext(_options);
        _ = db.Database.EnsureCreated();
    }

    public void Dispose()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        if (File.Exists(_tempDb))
        {
            try { File.Delete(_tempDb); } catch { }
        }
    }

    [Fact]
    public async Task WorkspaceAndConversationRepositories_PerformFullCrud()
    {
        var wsPath = Path.Combine(Path.GetTempPath(), $"ws_{Guid.NewGuid():N}");
        using var db = new AgentHubDbContext(_options);
        var wsRepo = new WorkspaceRepository(db);
        var convRepo = new ConversationRepository(db);

        var ws = Workspace.Create("RepoTest", wsPath);
        await wsRepo.AddAsync(ws);
        _ = Assert.Single(await wsRepo.GetAllAsync());
        Assert.NotNull(await wsRepo.GetByIdAsync(ws.Id));
        Assert.NotNull(await wsRepo.GetByPathAsync(wsPath));

        ws.Rename("RepoUpdated");
        await wsRepo.UpdateAsync(ws);
        Assert.Equal("RepoUpdated", (await wsRepo.GetByIdAsync(ws.Id))!.Name);

        var conv = Conversation.Create(ws.Id, "Conv 1", "claude", "m1", "s1");
        await convRepo.AddAsync(conv);
        _ = conv.AddMessage(MessageRole.User, "Hello");
        conv.AddFileChange(FileChange.Create(conv.Id, "a.cs", FileChangeType.Modified));
        _ = conv.AddOrUpdateProviderSession("claude", "s1");
        await convRepo.UpdateAsync(conv);

        var loaded = await convRepo.GetByIdAsync(conv.Id);
        Assert.NotNull(loaded);
        _ = Assert.Single(loaded!.Messages);
        _ = Assert.Single(loaded.FileChanges);
        _ = Assert.Single(loaded.ProviderSessions);

        await convRepo.DeleteAsync(conv.Id);
        Assert.Null(await convRepo.GetByIdAsync(conv.Id));

        await wsRepo.DeleteAsync(ws.Id);
        Assert.Empty(await wsRepo.GetAllAsync());
    }

    [Fact]
    public async Task UserSettingsSecretsSkillsMcpsPermissionsAndProvidersRepositories_PerformFullCrud()
    {
        using var db = new AgentHubDbContext(_options);

        // UserAccountRepository
        var userRepo = new UserAccountRepository(db);
        Assert.Null(await userRepo.GetAdminAsync());
        var user = UserAccount.Create("admin", "h", "s", "r");
        await userRepo.AddAsync(user);
        Assert.NotNull(await userRepo.GetAdminAsync());
        user.UpdateUsername("admin2");
        await userRepo.UpdateAsync(user);
        Assert.Equal("admin2", (await userRepo.GetAdminAsync())!.Username);
        await userRepo.DeleteAllAsync();
        Assert.Null(await userRepo.GetAdminAsync());

        // ServerSettingsRepository
        var settingsRepo = new ServerSettingsRepository(db);
        var settings = await settingsRepo.GetAsync();
        settings.Theme = "light";
        await settingsRepo.UpdateAsync(settings);
        Assert.Equal("light", (await settingsRepo.GetAsync()).Theme);

        // FileChangeRepository & FileSnapshotRepository
        var ws = Workspace.Create("FilesWs", Path.GetTempPath());
        _ = db.Workspaces.Add(ws);
        var conv = Conversation.Create(ws.Id, "C", "claude");
        _ = db.Conversations.Add(conv);
        _ = await db.SaveChangesAsync();

        var fcRepo = new FileChangeRepository(db);
        var fc = FileChange.Create(conv.Id, "dir/file.txt", FileChangeType.Created);
        await fcRepo.AddAsync(fc);
        _ = Assert.Single(await fcRepo.GetByConversationIdAsync(conv.Id));
        Assert.NotNull(await fcRepo.GetByIdAsync(fc.Id));
        fc.Accept();
        await fcRepo.UpdateAsync(fc);
        await fcRepo.DeleteAsync(fc);
        Assert.Empty(await fcRepo.GetByConversationIdAsync(conv.Id));

        var snapRepo = new FileSnapshotRepository(db);
        var snap = FileSnapshot.Create(ws.Id, conv.Id, "dir\\file.txt", "key1", "hash1", 10);
        await snapRepo.AddAsync(snap);
        _ = Assert.Single(await snapRepo.GetByConversationIdAsync(conv.Id));
        Assert.NotNull(await snapRepo.GetLatestByPathAsync(ws.Id, "dir/file.txt"));
        await snapRepo.DeleteAsync(snap);
        Assert.Empty(await snapRepo.GetByConversationIdAsync(conv.Id));

        // EncryptedSecretRepository
        var secretRepo = new EncryptedSecretRepository(db);
        var secret = new EncryptedSecret { ProviderId = "claude", KeyName = "apiKey", CiphertextBase64 = "c1", NonceBase64 = "n1", TagBase64 = "t1" };
        await secretRepo.UpsertAsync(secret);
        _ = Assert.Single(await secretRepo.GetAllAsync());
        secret.CiphertextBase64 = "c2";
        await secretRepo.UpsertAsync(secret);
        Assert.Equal("c2", (await secretRepo.GetAsync("claude", "apiKey"))!.CiphertextBase64);
        await secretRepo.DeleteAsync("claude", "apiKey");
        Assert.Empty(await secretRepo.GetAllAsync());

        // SkillRepository & McpServerRepository
        var skillRepo = new SkillRepository(db);
        var skill = new Skill { Name = "refactor", Description = "desc" };
        await skillRepo.UpsertAsync(skill);
        _ = Assert.Single(await skillRepo.GetAllAsync());
        skill.Description = "updated";
        await skillRepo.UpsertAsync(skill);
        Assert.Equal("updated", (await skillRepo.GetByIdAsync(skill.Id))!.Description);
        await skillRepo.DeleteAsync(skill.Id);
        Assert.Empty(await skillRepo.GetAllAsync());

        var mcpRepo = new McpServerRepository(db);
        var mcp = new McpServer { Name = "playwright", Command = "npx" };
        await mcpRepo.UpsertAsync(mcp);
        _ = Assert.Single(await mcpRepo.GetAllAsync());
        mcp.Command = "node";
        await mcpRepo.UpsertAsync(mcp);
        Assert.Equal("node", (await mcpRepo.GetByIdAsync(mcp.Id))!.Command);
        await mcpRepo.DeleteAsync(mcp.Id);
        Assert.Empty(await mcpRepo.GetAllAsync());

        // PermissionRequestRepository
        var permRepo = new PermissionRequestRepository(db);
        var perm = PermissionRequest.Create(conv.Id, "claude", PermissionType.CommandExecution, "ls", "list");
        await permRepo.AddAsync(perm);
        _ = Assert.Single(await permRepo.GetByConversationIdAsync(conv.Id));
        perm.Decide(true);
        await permRepo.UpdateAsync(perm);
        Assert.Equal(PermissionDecision.Approved, (await permRepo.GetByIdAsync(perm.Id))!.Decision);

        // ProviderDetectionRecordRepository
        var detRepo = new ProviderDetectionRecordRepository(db);
        var rec = new ProviderDetectionRecord { ProviderId = "claude", Status = ProviderStatus.Ready, IsInstalled = true, IsAuthenticated = true };
        await detRepo.UpsertAsync(rec);
        _ = Assert.Single(await detRepo.GetAllAsync());
        rec.Version = "2.0";
        await detRepo.UpsertAsync(rec);
        Assert.Equal("2.0", (await detRepo.GetByProviderIdAsync("claude"))!.Version);
        await detRepo.DeleteAsync("claude");
        Assert.Empty(await detRepo.GetAllAsync());
    }
}
