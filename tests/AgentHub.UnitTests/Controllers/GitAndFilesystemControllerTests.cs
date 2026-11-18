using AIAgentHub.Application.Filesystem;
using AIAgentHub.Application.Git;
using AIAgentHub.Application.Workspaces;
using AIAgentHub.Domain.Workspaces;
using AIAgentHub.Web.Controllers;

using Microsoft.AspNetCore.Mvc;

using NSubstitute;

namespace AgentHub.UnitTests.Controllers;

public sealed class GitAndFilesystemControllerTests
{
    private sealed class FakeWorkspaceService : IWorkspaceService
    {
        public WorkspaceDto? DefaultWorkspace { get; set; }

        public Task<IReadOnlyList<WorkspaceDto>> GetAllAsync(CancellationToken cancellationToken = default)
            => Task.FromResult<IReadOnlyList<WorkspaceDto>>(DefaultWorkspace != null ? [DefaultWorkspace] : []);

        public Task<WorkspaceDto?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
            => Task.FromResult(DefaultWorkspace?.Id == id ? DefaultWorkspace : null);

        public Task<WorkspaceDto> CreateAsync(CreateWorkspaceRequest request, CancellationToken cancellationToken = default)
            => Task.FromResult(DefaultWorkspace!);

        public Task<WorkspaceDto> CloneAsync(CloneWorkspaceRequest request, CancellationToken cancellationToken = default)
            => Task.FromResult(new WorkspaceDto(Guid.NewGuid(), request.WorkspaceName ?? "Cloned", request.TargetDirectory, WorkspaceOrigin.Git, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, new WorkspaceSettings(), 0));

        public Task<WorkspaceDto> UpdateAsync(Guid id, UpdateWorkspaceRequest request, CancellationToken cancellationToken = default)
            => Task.FromResult(DefaultWorkspace!);

        public Task<WorkspaceDto> SetFavoriteAsync(Guid id, bool isFavorite, CancellationToken cancellationToken = default)
            => Task.FromResult(DefaultWorkspace!);

        public Task<WorkspaceDto> SetArchivedAsync(Guid id, bool isArchived, CancellationToken cancellationToken = default)
            => Task.FromResult(DefaultWorkspace!);

        public Task DeleteAsync(Guid id, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task TouchAsync(Guid id, CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    private sealed class FakeGitService : IGitService
    {
        public Task<GitStatusDto> GetStatusAsync(string workspacePath, CancellationToken cancellationToken = default)
            => Task.FromResult(new GitStatusDto(true, true, "main", 0, 0, [], [], []));

        public Task<IReadOnlyList<GitBranchDto>> GetBranchesAsync(string workspacePath, CancellationToken cancellationToken = default)
            => Task.FromResult<IReadOnlyList<GitBranchDto>>([new GitBranchDto("main", true, false)]);

        public Task<GitOperationResult> CreateBranchAsync(string workspacePath, string branchName, bool checkout = true, CancellationToken cancellationToken = default)
            => Task.FromResult(new GitOperationResult(true, "Branch created"));

        public Task<GitOperationResult> CheckoutBranchAsync(string workspacePath, string branchName, CancellationToken cancellationToken = default)
            => Task.FromResult(new GitOperationResult(true, "Switched"));

        public Task<GitOperationResult> StageAsync(string workspacePath, IReadOnlyList<string>? files = null, bool stageAll = false, CancellationToken cancellationToken = default)
            => Task.FromResult(new GitOperationResult(true, "Staged"));

        public Task<GitOperationResult> UnstageAsync(string workspacePath, IReadOnlyList<string>? files = null, bool unstageAll = false, CancellationToken cancellationToken = default)
            => Task.FromResult(new GitOperationResult(true, "Unstaged"));

        public Task<GitOperationResult> CommitAsync(string workspacePath, string message, bool stageAll = false, CancellationToken cancellationToken = default)
            => Task.FromResult(new GitOperationResult(true, "Committed"));

        public Task<GitOperationResult> PushAsync(string workspacePath, string? remote = null, string? branch = null, CancellationToken cancellationToken = default)
            => Task.FromResult(new GitOperationResult(true, "Pushed"));

        public Task<GitOperationResult> PullAsync(string workspacePath, string? remote = null, string? branch = null, CancellationToken cancellationToken = default)
            => Task.FromResult(new GitOperationResult(true, "Pulled"));

        public Task<GitOperationResult> FetchAsync(string workspacePath, string? remote = null, CancellationToken cancellationToken = default)
            => Task.FromResult(new GitOperationResult(true, "Fetched"));

        public Task<GitOperationResult> StashAsync(string workspacePath, string action = "save", string? message = null, CancellationToken cancellationToken = default)
            => Task.FromResult(new GitOperationResult(true, "Stashed"));

        public Task<IReadOnlyList<GitCommitDto>> GetHistoryAsync(string workspacePath, int maxCount = 50, CancellationToken cancellationToken = default)
            => Task.FromResult<IReadOnlyList<GitCommitDto>>([]);

        public Func<string, string, GitCommitDetailDto?>? OnGetCommitDetails { get; set; }
        public Func<string, string, string, GitCommitDiffDto?>? OnGetCommitDiff { get; set; }

        public Task<GitCommitDetailDto?> GetCommitDetailsAsync(string workspacePath, string commitHash, CancellationToken cancellationToken = default)
            => Task.FromResult(OnGetCommitDetails?.Invoke(workspacePath, commitHash));

        public Task<GitCommitDiffDto?> GetCommitDiffAsync(string workspacePath, string commitHash, string filePath, CancellationToken cancellationToken = default)
            => Task.FromResult(OnGetCommitDiff?.Invoke(workspacePath, commitHash, filePath));

        public Task<GitOperationResult> CloneAsync(string cloneUrl, string targetDirectory, CancellationToken cancellationToken = default)
            => Task.FromResult(new GitOperationResult(true, "Cloned"));
    }

    [Fact]
    public async Task GitController_GetStatus_ReturnsStatus()
    {
        var wsId = Guid.NewGuid();
        var wsService = new FakeWorkspaceService
        {
            DefaultWorkspace = new WorkspaceDto(wsId, "Test WS", "C:\\test\\ws", WorkspaceOrigin.Server, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, new WorkspaceSettings(), 0)
        };
        var gitService = new FakeGitService();
        var controller = new GitController(gitService, wsService);

        var actionResult = await controller.GetStatus(wsId, CancellationToken.None);
        var okResult = Assert.IsType<OkObjectResult>(actionResult);
        var status = Assert.IsType<GitStatusDto>(okResult.Value);

        Assert.True(status.IsRepository);
        Assert.Equal("main", status.CurrentBranch);
    }

    [Fact]
    public async Task GitController_CreateBranch_Succeeds()
    {
        var wsId = Guid.NewGuid();
        var wsService = new FakeWorkspaceService
        {
            DefaultWorkspace = new WorkspaceDto(wsId, "Test WS", "C:\\test\\ws", WorkspaceOrigin.Server, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, new WorkspaceSettings(), 0)
        };
        var gitService = new FakeGitService();
        var controller = new GitController(gitService, wsService);

        var actionResult = await controller.CreateBranch(new GitController.CreateBranchRequest(wsId, "feature/test"), CancellationToken.None);
        _ = Assert.IsType<OkObjectResult>(actionResult);
    }

    [Fact]
    public async Task GitController_GetCommitDetails_WhenFound_ReturnsOk()
    {
        var wsId = Guid.NewGuid();
        var wsService = new FakeWorkspaceService
        {
            DefaultWorkspace = new WorkspaceDto(wsId, "Test WS", "C:\\test\\ws", WorkspaceOrigin.Server, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, new WorkspaceSettings(), 0)
        };
        var gitService = new FakeGitService
        {
            OnGetCommitDetails = (path, hash) => new GitCommitDetailDto(hash, "short", "Rafael", "r@b.com", DateTimeOffset.UtcNow, "feat: commit", [], null, [])
        };
        var controller = new GitController(gitService, wsService);

        var actionResult = await controller.GetCommitDetails(wsId, "1234abcd", CancellationToken.None);
        var okResult = Assert.IsType<OkObjectResult>(actionResult);
        var details = Assert.IsType<GitCommitDetailDto>(okResult.Value);
        Assert.Equal("1234abcd", details.Hash);
    }

    [Fact]
    public async Task GitController_GetCommitDetails_WhenNotFound_ReturnsNotFound()
    {
        var wsId = Guid.NewGuid();
        var wsService = new FakeWorkspaceService
        {
            DefaultWorkspace = new WorkspaceDto(wsId, "Test WS", "C:\\test\\ws", WorkspaceOrigin.Server, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, new WorkspaceSettings(), 0)
        };
        var gitService = new FakeGitService();
        var controller = new GitController(gitService, wsService);

        var actionResult = await controller.GetCommitDetails(wsId, "1234abcd", CancellationToken.None);
        _ = Assert.IsType<NotFoundObjectResult>(actionResult);
    }

    [Fact]
    public async Task GitController_GetCommitDiff_WhenFound_ReturnsOk()
    {
        var wsId = Guid.NewGuid();
        var wsService = new FakeWorkspaceService
        {
            DefaultWorkspace = new WorkspaceDto(wsId, "Test WS", "C:\\test\\ws", WorkspaceOrigin.Server, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, new WorkspaceSettings(), 0)
        };
        var gitService = new FakeGitService
        {
            OnGetCommitDiff = (path, hash, file) => new GitCommitDiffDto(file, "old", "new", false)
        };
        var controller = new GitController(gitService, wsService);

        var actionResult = await controller.GetCommitDiff(wsId, "1234abcd", "src/File.cs", CancellationToken.None);
        var okResult = Assert.IsType<OkObjectResult>(actionResult);
        Assert.NotNull(okResult.Value);
        var relativePath = okResult.Value.GetType().GetProperty("relativePath")?.GetValue(okResult.Value)?.ToString();
        var oldContent = okResult.Value.GetType().GetProperty("oldContent")?.GetValue(okResult.Value)?.ToString();
        var newContent = okResult.Value.GetType().GetProperty("newContent")?.GetValue(okResult.Value)?.ToString();
        Assert.Equal("src/File.cs", relativePath);
        Assert.Equal("old", oldContent);
        Assert.Equal("new", newContent);
    }

    [Fact]
    public async Task GitController_GetCommitDiff_WhenNotFound_ReturnsNotFound()
    {
        var wsId = Guid.NewGuid();
        var wsService = new FakeWorkspaceService
        {
            DefaultWorkspace = new WorkspaceDto(wsId, "Test WS", "C:\\test\\ws", WorkspaceOrigin.Server, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, new WorkspaceSettings(), 0)
        };
        var gitService = new FakeGitService();
        var controller = new GitController(gitService, wsService);

        var actionResult = await controller.GetCommitDiff(wsId, "1234abcd", "missing.cs", CancellationToken.None);
        _ = Assert.IsType<NotFoundObjectResult>(actionResult);
    }

    [Fact]
    public async Task GitController_AdditionalEndpoints_ExecuteSuccessfully()
    {
        var wsId = Guid.NewGuid();
        var wsService = new FakeWorkspaceService
        {
            DefaultWorkspace = new WorkspaceDto(wsId, "Test WS", "C:\\test\\ws", WorkspaceOrigin.Server, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, new WorkspaceSettings(), 0)
        };
        var gitService = new FakeGitService();
        var controller = new GitController(gitService, wsService);

        // GetBranches
        var branchesResult = await controller.GetBranches(wsId, CancellationToken.None);
        var okBranches = Assert.IsType<OkObjectResult>(branchesResult);
        var branches = Assert.IsType<IEnumerable<GitBranchDto>>(okBranches.Value, exactMatch: false);
        Assert.NotEmpty(branches);

        // CheckoutBranch
        var checkoutResult = await controller.CheckoutBranch(new GitController.CheckoutBranchRequest(wsId, "main"), CancellationToken.None);
        _ = Assert.IsType<OkObjectResult>(checkoutResult);

        // Stage
        var stageResult = await controller.Stage(new GitController.StageRequest(wsId, ["file.txt"], false), CancellationToken.None);
        _ = Assert.IsType<OkObjectResult>(stageResult);

        // Unstage
        var unstageResult = await controller.Unstage(new GitController.UnstageRequest(wsId, ["file.txt"], false), CancellationToken.None);
        _ = Assert.IsType<OkObjectResult>(unstageResult);

        // Commit
        var commitResult = await controller.Commit(new GitController.CommitRequest(wsId, "feat: test"), CancellationToken.None);
        _ = Assert.IsType<OkObjectResult>(commitResult);

        // Push
        var pushResult = await controller.Push(new GitController.PushRequest(wsId), CancellationToken.None);
        _ = Assert.IsType<OkObjectResult>(pushResult);

        // Pull
        var pullResult = await controller.Pull(new GitController.PullRequest(wsId), CancellationToken.None);
        _ = Assert.IsType<OkObjectResult>(pullResult);

        // Fetch
        var fetchResult = await controller.Fetch(new GitController.FetchRequest(wsId), CancellationToken.None);
        _ = Assert.IsType<OkObjectResult>(fetchResult);

        // Stash
        var stashResult = await controller.Stash(new GitController.StashRequest(wsId, "save", "WIP"), CancellationToken.None);
        _ = Assert.IsType<OkObjectResult>(stashResult);

        // History
        var historyResult = await controller.GetHistory(wsId, 10, CancellationToken.None);
        _ = Assert.IsType<OkObjectResult>(historyResult);
    }

    [Fact]
    public async Task GitController_Endpoints_WhenWorkspaceNotFound_ReturnNotFound()
    {
        var wsId = Guid.NewGuid();
        var wsService = new FakeWorkspaceService(); // DefaultWorkspace is null
        var gitService = new FakeGitService();
        var controller = new GitController(gitService, wsService);

        Assert.IsType<NotFoundObjectResult>(await controller.GetStatus(wsId, CancellationToken.None));
        Assert.IsType<NotFoundObjectResult>(await controller.GetBranches(wsId, CancellationToken.None));
        Assert.IsType<NotFoundObjectResult>(await controller.CreateBranch(new GitController.CreateBranchRequest(wsId, "dev"), CancellationToken.None));
        Assert.IsType<NotFoundObjectResult>(await controller.CheckoutBranch(new GitController.CheckoutBranchRequest(wsId, "dev"), CancellationToken.None));
        Assert.IsType<NotFoundObjectResult>(await controller.Stage(new GitController.StageRequest(wsId), CancellationToken.None));
        Assert.IsType<NotFoundObjectResult>(await controller.Unstage(new GitController.UnstageRequest(wsId), CancellationToken.None));
        Assert.IsType<NotFoundObjectResult>(await controller.Commit(new GitController.CommitRequest(wsId, "msg"), CancellationToken.None));
        Assert.IsType<NotFoundObjectResult>(await controller.Push(new GitController.PushRequest(wsId), CancellationToken.None));
        Assert.IsType<NotFoundObjectResult>(await controller.Pull(new GitController.PullRequest(wsId), CancellationToken.None));
        Assert.IsType<NotFoundObjectResult>(await controller.Fetch(new GitController.FetchRequest(wsId), CancellationToken.None));
        Assert.IsType<NotFoundObjectResult>(await controller.Stash(new GitController.StashRequest(wsId), CancellationToken.None));
        Assert.IsType<NotFoundObjectResult>(await controller.GetHistory(wsId, 10, CancellationToken.None));
    }

    [Fact]
    public async Task GitController_CommitDetails_And_CommitDiff_HandleAllBranches()
    {
        var wsId = Guid.NewGuid();
        var wsService = new FakeWorkspaceService
        {
            DefaultWorkspace = new WorkspaceDto(wsId, "Test WS", "C:\\test\\ws", WorkspaceOrigin.Server, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, new WorkspaceSettings(), 0)
        };
        var gitService = new FakeGitService
        {
            OnGetCommitDetails = (_, h) => h == "abc"
                ? new GitCommitDetailDto("abc", "abc", "Me", "me@x", DateTimeOffset.UtcNow, "msg", [], null, [])
                : null,
            OnGetCommitDiff = (_, h, f) => f switch
            {
                "bin.dat" => new GitCommitDiffDto(f, null, null, true),
                "add.txt" => new GitCommitDiffDto(f, null, "new", false),
                "del.txt" => new GitCommitDiffDto(f, "old", null, false),
                "mod.txt" => new GitCommitDiffDto(f, "a", "b", false),
                _ => null
            }
        };

        var controller = new GitController(gitService, wsService);

        _ = Assert.IsType<NotFoundObjectResult>(await controller.GetCommitDetails(Guid.NewGuid(), "abc", CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.GetCommitDetails(wsId, "", CancellationToken.None));
        _ = Assert.IsType<NotFoundObjectResult>(await controller.GetCommitDetails(wsId, "missing", CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.GetCommitDetails(wsId, "abc", CancellationToken.None));

        _ = Assert.IsType<NotFoundObjectResult>(await controller.GetCommitDiff(Guid.NewGuid(), "abc", "a.txt", CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.GetCommitDiff(wsId, "", "a.txt", CancellationToken.None));
        _ = Assert.IsType<NotFoundObjectResult>(await controller.GetCommitDiff(wsId, "abc", "missing.txt", CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.GetCommitDiff(wsId, "abc", "bin.dat", CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.GetCommitDiff(wsId, "abc", "add.txt", CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.GetCommitDiff(wsId, "abc", "del.txt", CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.GetCommitDiff(wsId, "abc", "mod.txt", CancellationToken.None));
    }

    [Fact]
    public async Task GitController_MutationEndpoints_ReturnBadRequest_WhenGitFails()
    {
        var wsId = Guid.NewGuid();
        var wsService = new FakeWorkspaceService
        {
            DefaultWorkspace = new WorkspaceDto(wsId, "Test WS", "C:\\test\\ws", WorkspaceOrigin.Server, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, new WorkspaceSettings(), 0)
        };
        var gitMock = NSubstitute.Substitute.For<IGitService>();
        var fail = new GitOperationResult(false, null, "git error");
        _ = NSubstitute.SubstituteExtensions.Returns(gitMock.CreateBranchAsync(Arg.Any<string>(), Arg.Any<string>(), Arg.Any<bool>(), Arg.Any<CancellationToken>()), fail);
        _ = NSubstitute.SubstituteExtensions.Returns(gitMock.CheckoutBranchAsync(Arg.Any<string>(), Arg.Any<string>(), Arg.Any<CancellationToken>()), fail);
        _ = NSubstitute.SubstituteExtensions.Returns(gitMock.StageAsync(Arg.Any<string>(), Arg.Any<IReadOnlyList<string>?>(), Arg.Any<bool>(), Arg.Any<CancellationToken>()), fail);
        _ = NSubstitute.SubstituteExtensions.Returns(gitMock.UnstageAsync(Arg.Any<string>(), Arg.Any<IReadOnlyList<string>?>(), Arg.Any<bool>(), Arg.Any<CancellationToken>()), fail);
        _ = NSubstitute.SubstituteExtensions.Returns(gitMock.CommitAsync(Arg.Any<string>(), Arg.Any<string>(), Arg.Any<bool>(), Arg.Any<CancellationToken>()), fail);
        _ = NSubstitute.SubstituteExtensions.Returns(gitMock.PushAsync(Arg.Any<string>(), Arg.Any<string?>(), Arg.Any<string?>(), Arg.Any<CancellationToken>()), fail);
        _ = NSubstitute.SubstituteExtensions.Returns(gitMock.PullAsync(Arg.Any<string>(), Arg.Any<string?>(), Arg.Any<string?>(), Arg.Any<CancellationToken>()), fail);
        _ = NSubstitute.SubstituteExtensions.Returns(gitMock.FetchAsync(Arg.Any<string>(), Arg.Any<string?>(), Arg.Any<CancellationToken>()), fail);
        _ = NSubstitute.SubstituteExtensions.Returns(gitMock.StashAsync(Arg.Any<string>(), Arg.Any<string>(), Arg.Any<string?>(), Arg.Any<CancellationToken>()), fail);

        var controller = new GitController(gitMock, wsService);
        _ = Assert.IsType<BadRequestObjectResult>(await controller.CreateBranch(new GitController.CreateBranchRequest(wsId, "b"), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.CheckoutBranch(new GitController.CheckoutBranchRequest(wsId, "b"), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.Stage(new GitController.StageRequest(wsId), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.Unstage(new GitController.UnstageRequest(wsId), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.Commit(new GitController.CommitRequest(wsId, "m"), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.Push(new GitController.PushRequest(wsId), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.Pull(new GitController.PullRequest(wsId), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.Fetch(new GitController.FetchRequest(wsId), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.Stash(new GitController.StashRequest(wsId), CancellationToken.None));
    }

    [Fact]
    public async Task FilesystemController_Endpoints_CoverAllBranchesAndValidationPaths()
    {
        var wsId = Guid.NewGuid();
        var missingWsId = Guid.NewGuid();
        var wsRoot = Path.Combine(Path.GetTempPath(), "ah_fsc_" + Guid.NewGuid().ToString("N"));
        var wsService = new FakeWorkspaceService
        {
            DefaultWorkspace = new WorkspaceDto(wsId, "Test WS", wsRoot, WorkspaceOrigin.Server, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, new WorkspaceSettings(), 0)
        };

        var fsMock = Substitute.For<IFilesystemService>();
        var validator = Substitute.For<ISystemPathValidator>();

        _ = validator.ForbiddenFolders.Returns(["C:\\Windows"]);
        _ = validator.IsForbiddenForBrowsing("C:\\Windows", out Arg.Any<string?>())
            .Returns(call =>
            {
                call[1] = "Forbidden system folder";
                return true;
            });

        _ = fsMock.GetDrivesAsync(Arg.Any<CancellationToken>())
            .Returns([new DriveItem("C:\\", "C:\\", 100, 50, "Fixed")]);
        _ = fsMock.BrowseDirectoryAsync("D:\\Code", Arg.Any<CancellationToken>())
            .Returns(new DirectoryBrowseResult("D:\\Code", "D:\\", []));
        _ = fsMock.GetWorkspaceTreeAsync(wsRoot, Arg.Any<IReadOnlyList<string>?>(), Arg.Any<CancellationToken>())
            .Returns(new TreeNodeItem("ws", "", wsRoot, true, null, []));

        var textPath = Path.GetFullPath(Path.Combine(wsRoot, "readme.txt"));
        var binPath = Path.GetFullPath(Path.Combine(wsRoot, "blob.bin"));
        _ = fsMock.FileExists(textPath).Returns(true);
        _ = fsMock.FileExists(binPath).Returns(true);
        _ = fsMock.ReadFileBytesAsync(textPath, Arg.Any<CancellationToken>()).Returns("hello"u8.ToArray());
        _ = fsMock.ReadFileBytesAsync(binPath, Arg.Any<CancellationToken>()).Returns([1, 0, 2]);

        var controller = new FilesystemController(fsMock, wsService, validator);

        _ = Assert.IsType<OkObjectResult>(controller.GetForbiddenPaths());
        _ = Assert.IsType<OkObjectResult>(await controller.GetDrives(CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.Browse("C:\\Windows", CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.Browse("D:\\Code", CancellationToken.None));

        _ = Assert.IsType<NotFoundObjectResult>(await controller.GetTree(missingWsId, CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.GetTree(wsId, CancellationToken.None));

        _ = Assert.IsType<NotFoundObjectResult>(await controller.GetFile(missingWsId, "readme.txt", CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.GetFile(wsId, "../escape.txt", CancellationToken.None));
        _ = Assert.IsType<NotFoundObjectResult>(await controller.GetFile(wsId, "missing.txt", CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.GetFile(wsId, "readme.txt", CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.GetFile(wsId, "blob.bin", CancellationToken.None));

        _ = Assert.IsType<NotFoundObjectResult>(await controller.CreateFile(new FilesystemController.FileContentRequest(missingWsId, "a.txt", "x"), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.CreateFile(new FilesystemController.FileContentRequest(wsId, "../a.txt", "x"), CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.CreateFile(new FilesystemController.FileContentRequest(wsId, "a.txt", "x"), CancellationToken.None));

        _ = Assert.IsType<NotFoundObjectResult>(await controller.SaveFile(new FilesystemController.FileContentRequest(missingWsId, "a.txt", null), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.SaveFile(new FilesystemController.FileContentRequest(wsId, "../a.txt", "x"), CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.SaveFile(new FilesystemController.FileContentRequest(wsId, "a.txt", null), CancellationToken.None));

        _ = Assert.IsType<NotFoundObjectResult>(await controller.RenameItem(new FilesystemController.RenameItemRequest(missingWsId, "a.txt", "b.txt"), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.RenameItem(new FilesystemController.RenameItemRequest(wsId, "../a.txt", "b.txt"), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.RenameItem(new FilesystemController.RenameItemRequest(wsId, "a.txt", "../b.txt"), CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.RenameItem(new FilesystemController.RenameItemRequest(wsId, "a.txt", "b.txt"), CancellationToken.None));

        _ = Assert.IsType<BadRequestObjectResult>(await controller.DeleteItem(null, Guid.Empty, "", CancellationToken.None));
        _ = Assert.IsType<NotFoundObjectResult>(await controller.DeleteItem(new FilesystemController.DeleteItemRequest(missingWsId, "a.txt"), null, null, CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.DeleteItem(new FilesystemController.DeleteItemRequest(wsId, "../a.txt"), null, null, CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.DeleteItem(null, wsId, "", CancellationToken.None));
        // Empty path via body hits cannot_delete_root after IsNullOrWhiteSpace passes only when non-whitespace resolves to root: "."
        _ = Assert.IsType<BadRequestObjectResult>(await controller.DeleteItem(new FilesystemController.DeleteItemRequest(wsId, "."), null, null, CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.DeleteItem(new FilesystemController.DeleteItemRequest(wsId, "a.txt"), null, null, CancellationToken.None));

        _ = Assert.IsType<NotFoundObjectResult>(await controller.MoveItem(new FilesystemController.MoveItemRequest(missingWsId, "a.txt", "sub"), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.MoveItem(new FilesystemController.MoveItemRequest(wsId, "../a.txt", "sub"), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.MoveItem(new FilesystemController.MoveItemRequest(wsId, "a.txt", "../sub"), CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.MoveItem(new FilesystemController.MoveItemRequest(wsId, "a.txt", "sub"), CancellationToken.None));

        _ = Assert.IsType<BadRequestObjectResult>(await controller.CreateDirectory(new FilesystemController.CreateDirectoryRequest(""), CancellationToken.None));
        _ = Assert.IsType<NotFoundObjectResult>(await controller.CreateDirectory(new FilesystemController.CreateDirectoryRequest("sub", missingWsId), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.CreateDirectory(new FilesystemController.CreateDirectoryRequest("../sub", wsId), CancellationToken.None));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.CreateDirectory(new FilesystemController.CreateDirectoryRequest("C:\\Windows"), CancellationToken.None));
        _ = Assert.IsType<OkObjectResult>(await controller.CreateDirectory(new FilesystemController.CreateDirectoryRequest("sub", wsId), CancellationToken.None));

        _ = fsMock.CreateDirectoryAsync(Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns(Task.FromException(new InvalidOperationException("Disk full")));
        _ = Assert.IsType<BadRequestObjectResult>(await controller.CreateDirectory(new FilesystemController.CreateDirectoryRequest("faildir", wsId), CancellationToken.None));
    }
}
