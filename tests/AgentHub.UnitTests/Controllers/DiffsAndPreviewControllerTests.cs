using AIAgentHub.Application.FileChanges;
using AIAgentHub.Application.Rendering;
using AIAgentHub.Application.Workspaces;
using AIAgentHub.Domain.FileChanges;
using AIAgentHub.Domain.Workspaces;
using AIAgentHub.Web.Controllers;
using Microsoft.AspNetCore.Mvc;
using NSubstitute;

namespace AgentHub.UnitTests.Controllers;

public sealed class DiffsAndPreviewControllerTests : IDisposable
{
    private readonly IFileChangeService _fileChangeService = Substitute.For<IFileChangeService>();
    private readonly IWorkspaceService _workspaceService = Substitute.For<IWorkspaceService>();
    private readonly IContentRenderingManager _renderingManager = Substitute.For<IContentRenderingManager>();
    private readonly DiffsController _diffsController;
    private readonly PreviewController _previewController;
    private readonly string _tempRoot;

    public DiffsAndPreviewControllerTests()
    {
        _diffsController = new DiffsController(_fileChangeService, _workspaceService);
        _previewController = new PreviewController(_workspaceService, _renderingManager);
        _tempRoot = Path.Combine(Path.GetTempPath(), $"agenthub_ctrl_test_{Guid.NewGuid():N}");
        _ = Directory.CreateDirectory(_tempRoot);
    }

    public void Dispose()
    {
        if (Directory.Exists(_tempRoot))
        {
            Directory.Delete(_tempRoot, true);
        }
    }

    private WorkspaceDto MakeWorkspace(Guid id) =>
        new(id, "TestWs", _tempRoot, WorkspaceOrigin.Server, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, new WorkspaceSettings(), 0);

    [Fact]
    public async Task GetByConversation_DeduplicatesByPath_AndFiltersPendingOnly()
    {
        var convId = Guid.NewGuid();
        var pending = FileChange.Create(convId, "src/app.ts", FileChangeType.Modified);
        var accepted = FileChange.Create(convId, "README.md", FileChangeType.Modified);
        accepted.Accept();

        _ = _fileChangeService.GetChangesAsync(convId, Arg.Any<CancellationToken>())
            .Returns([pending, accepted]);

        var pendingResult = await _diffsController.GetByConversation(convId, pendingOnly: true, CancellationToken.None);
        var okPending = Assert.IsType<OkObjectResult>(pendingResult);
        var pendingList = Assert.IsType<IReadOnlyList<FileChange>>(okPending.Value, exactMatch: false);
        _ = Assert.Single(pendingList);
        Assert.Equal("src/app.ts", pendingList[0].RelativePath);

        var allResult = await _diffsController.GetByConversation(convId, pendingOnly: false, CancellationToken.None);
        var okAll = Assert.IsType<OkObjectResult>(allResult);
        var allList = Assert.IsType<IReadOnlyList<FileChange>>(okAll.Value, exactMatch: false);
        Assert.Equal(2, allList.Count);
    }

    [Fact]
    public async Task GetDiff_ReturnsNotFoundForMissingWorkspaceOrChange_AndOkWhenFound()
    {
        var wsId = Guid.NewGuid();
        var changeId = Guid.NewGuid();

        _ = _workspaceService.GetByIdAsync(wsId, Arg.Any<CancellationToken>()).Returns((WorkspaceDto?)null);
        var wsMissing = await _diffsController.GetDiff(changeId, wsId, CancellationToken.None);
        _ = Assert.IsType<NotFoundObjectResult>(wsMissing);

        var ws = MakeWorkspace(wsId);
        _ = _workspaceService.GetByIdAsync(wsId, Arg.Any<CancellationToken>()).Returns(ws);
        _ = _fileChangeService.GetByIdAsync(changeId, Arg.Any<CancellationToken>()).Returns((FileChange?)null);
        var changeMissing = await _diffsController.GetDiff(changeId, wsId, CancellationToken.None);
        _ = Assert.IsType<NotFoundObjectResult>(changeMissing);

        var change = FileChange.Create(Guid.NewGuid(), "file.txt", FileChangeType.Modified);
        _ = _fileChangeService.GetByIdAsync(change.Id, Arg.Any<CancellationToken>()).Returns(change);
        var diff = new DiffResult("file.txt", false, true, 1, 0, [], [], "old", "new");
        _ = _fileChangeService.GetDiffAsync(change.Id, ws.Path, Arg.Any<CancellationToken>()).Returns(diff);

        var ok = await _diffsController.GetDiff(change.Id, wsId, CancellationToken.None);
        _ = Assert.IsType<OkObjectResult>(ok);

        _ = _fileChangeService.GetDiffAsync(change.Id, ws.Path, Arg.Any<CancellationToken>())
            .Returns<DiffResult>(_ => throw new KeyNotFoundException());
        var threwNotFound = await _diffsController.GetDiff(change.Id, wsId, CancellationToken.None);
        _ = Assert.IsType<NotFoundObjectResult>(threwNotFound);
    }

    [Fact]
    public async Task Accept_WritesContentWithinWorkspace_BlocksTraversal_AndHandlesMissingChange()
    {
        var wsId = Guid.NewGuid();
        var ws = MakeWorkspace(wsId);
        var convId = Guid.NewGuid();
        var change = FileChange.Create(convId, "sub/hello.txt", FileChangeType.Created);

        _ = _workspaceService.GetByIdAsync(wsId, Arg.Any<CancellationToken>()).Returns(ws);
        _ = _fileChangeService.GetByIdAsync(change.Id, Arg.Any<CancellationToken>()).Returns(change);

        var okResult = await _diffsController.Accept(change.Id, wsId, new DiffsController.AcceptDiffRequest("updated text"), CancellationToken.None);
        _ = Assert.IsType<OkObjectResult>(okResult);
        Assert.Equal("updated text", await File.ReadAllTextAsync(Path.Combine(_tempRoot, "sub", "hello.txt")));
        await _fileChangeService.Received(1).AcceptAsync(change.Id, Arg.Any<CancellationToken>());

        // Traversal attempt
        var traversalChange = FileChange.Create(convId, "../outside.txt", FileChangeType.Modified);
        _ = _fileChangeService.GetByIdAsync(traversalChange.Id, Arg.Any<CancellationToken>()).Returns(traversalChange);
        var badResult = await _diffsController.Accept(traversalChange.Id, wsId, new DiffsController.AcceptDiffRequest("evil"), CancellationToken.None);
        _ = Assert.IsType<BadRequestObjectResult>(badResult);

        // Missing change throws KeyNotFoundException
        var missingId = Guid.NewGuid();
        _ = _fileChangeService.AcceptAsync(missingId, Arg.Any<CancellationToken>())
            .Returns(_ => Task.FromException(new KeyNotFoundException()));
        var notFoundResult = await _diffsController.Accept(missingId, null, null, CancellationToken.None);
        _ = Assert.IsType<NotFoundObjectResult>(notFoundResult);
    }

    [Fact]
    public async Task Reject_And_AcceptAll_And_RejectAll_HandleValidAndMissingEntities()
    {
        var wsId = Guid.NewGuid();
        var convId = Guid.NewGuid();
        var change = FileChange.Create(convId, "a.cs", FileChangeType.Modified);

        _ = _workspaceService.GetByIdAsync(wsId, Arg.Any<CancellationToken>()).Returns((WorkspaceDto?)null);
        _ = Assert.IsType<NotFoundObjectResult>(await _diffsController.Reject(change.Id, wsId, CancellationToken.None));
        _ = Assert.IsType<NotFoundObjectResult>(await _diffsController.RejectAll(convId, wsId, CancellationToken.None));

        var ws = MakeWorkspace(wsId);
        _ = _workspaceService.GetByIdAsync(wsId, Arg.Any<CancellationToken>()).Returns(ws);
        _ = Assert.IsType<OkObjectResult>(await _diffsController.Reject(change.Id, wsId, CancellationToken.None));
        await _fileChangeService.Received(1).RejectAsync(change.Id, ws.Path, Arg.Any<CancellationToken>());

        _ = _fileChangeService.RejectAsync(change.Id, ws.Path, Arg.Any<CancellationToken>())
            .Returns(_ => Task.FromException(new KeyNotFoundException()));
        _ = Assert.IsType<NotFoundObjectResult>(await _diffsController.Reject(change.Id, wsId, CancellationToken.None));

        _fileChangeService.ClearReceivedCalls();
        _ = _fileChangeService.RejectAsync(change.Id, ws.Path, Arg.Any<CancellationToken>()).Returns(Task.CompletedTask);
        _ = _fileChangeService.GetChangesAsync(convId, Arg.Any<CancellationToken>()).Returns([change]);

        _ = Assert.IsType<OkObjectResult>(await _diffsController.AcceptAll(convId, CancellationToken.None));
        await _fileChangeService.Received(1).AcceptAsync(change.Id, Arg.Any<CancellationToken>());

        _ = Assert.IsType<OkObjectResult>(await _diffsController.RejectAll(convId, wsId, CancellationToken.None));
        await _fileChangeService.Received(1).RejectAsync(change.Id, ws.Path, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Preview_ValidatesPath_Traversal_Existence_AndRendersFile()
    {
        var wsId = Guid.NewGuid();
        var ws = MakeWorkspace(wsId);

        _ = Assert.IsType<BadRequestObjectResult>(await _previewController.GetPreview(wsId, "", CancellationToken.None));

        _ = _workspaceService.GetByIdAsync(wsId, Arg.Any<CancellationToken>()).Returns((WorkspaceDto?)null);
        _ = Assert.IsType<NotFoundObjectResult>(await _previewController.GetPreview(wsId, "a.txt", CancellationToken.None));

        _ = _workspaceService.GetByIdAsync(wsId, Arg.Any<CancellationToken>()).Returns(ws);
        _ = Assert.IsType<BadRequestObjectResult>(await _previewController.GetPreview(wsId, "../../secret.txt", CancellationToken.None));
        _ = Assert.IsType<NotFoundObjectResult>(await _previewController.GetPreview(wsId, "missing.txt", CancellationToken.None));

        var filePath = Path.Combine(_tempRoot, "doc.md");
        await File.WriteAllTextAsync(filePath, "# Title");
        var rendered = new RenderedContentResult(filePath, "Markdown", "text/markdown", "<h1>Title</h1>", "# Title");
        _ = _renderingManager.RenderFileAsync(filePath, Arg.Any<byte[]>(), null, Arg.Any<CancellationToken>())
            .Returns(rendered);

        var ok = Assert.IsType<OkObjectResult>(await _previewController.GetPreview(wsId, "doc.md", CancellationToken.None));
        Assert.Equal(rendered, ok.Value);
    }
}
