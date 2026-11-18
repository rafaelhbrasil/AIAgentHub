using AIAgentHub.Application.Filesystem;
using AIAgentHub.Application.Workspaces;
using AIAgentHub.Domain.Workspaces;
using AIAgentHub.Web.Controllers;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using NSubstitute;

namespace AgentHub.UnitTests.Controllers;

public sealed class WorkspacesControllerTests
{
    private readonly IWorkspaceService _workspaceService = Substitute.For<IWorkspaceService>();
    private readonly IFilesystemService _filesystemService = Substitute.For<IFilesystemService>();
    private readonly ILogger<WorkspacesController> _logger = Substitute.For<ILogger<WorkspacesController>>();
    private readonly WorkspacesController _controller;

    public WorkspacesControllerTests()
    {
        _controller = new WorkspacesController(_workspaceService, _logger)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };
    }

    private static WorkspaceDto MakeWs(Guid id, string name = "MyProject") =>
        new(id, name, @"D:\Code\MyProject", WorkspaceOrigin.Server, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, new WorkspaceSettings(), 2);

    [Fact]
    public async Task GetAll_And_GetById_ReturnExpectedResponses()
    {
        var id = Guid.NewGuid();
        var ws = MakeWs(id);
        _ = _workspaceService.GetAllAsync(Arg.Any<CancellationToken>()).Returns([ws]);
        _ = _workspaceService.GetByIdAsync(id, Arg.Any<CancellationToken>()).Returns(ws);
        _ = _workspaceService.GetByIdAsync(Arg.Is<Guid>(g => g != id), Arg.Any<CancellationToken>()).Returns((WorkspaceDto?)null);

        var allOk = Assert.IsType<OkObjectResult>(await _controller.GetAll(CancellationToken.None));
        _ = Assert.Single(Assert.IsType<IReadOnlyList<WorkspaceDto>>(allOk.Value, exactMatch: false));

        var byIdOk = Assert.IsType<OkObjectResult>(await _controller.GetById(id, CancellationToken.None));
        Assert.Equal(ws, byIdOk.Value);

        _ = Assert.IsType<NotFoundObjectResult>(await _controller.GetById(Guid.NewGuid(), CancellationToken.None));
    }

    [Fact]
    public async Task DownloadZip_HandlesMissingWs_MissingDir_AndSkippedFilesHeader()
    {
        var id = Guid.NewGuid();
        _ = _workspaceService.GetByIdAsync(id, Arg.Any<CancellationToken>()).Returns((WorkspaceDto?)null);
        _ = Assert.IsType<NotFoundObjectResult>(await _controller.DownloadZip(id, _filesystemService, CancellationToken.None));

        var ws = MakeWs(id, " ");
        _ = _workspaceService.GetByIdAsync(id, Arg.Any<CancellationToken>()).Returns(ws);
        _ = _filesystemService.DirectoryExists(ws.Path).Returns(false);
        _ = Assert.IsType<NotFoundObjectResult>(await _controller.DownloadZip(id, _filesystemService, CancellationToken.None));

        _ = _filesystemService.DirectoryExists(ws.Path).Returns(true);
        _ = _filesystemService.WriteZipArchiveAsync(ws.Path, Arg.Any<Stream>(), Arg.Any<IReadOnlyList<string>?>(), Arg.Any<CancellationToken>())
            .Returns(new ZipArchiveResult(5, ["locked.dat"]));

        var fileResult = Assert.IsType<FileStreamResult>(await _controller.DownloadZip(id, _filesystemService, CancellationToken.None));
        Assert.Equal("application/zip", fileResult.ContentType);
        Assert.Equal("project.zip", fileResult.FileDownloadName);
        Assert.True(_controller.Response.Headers.ContainsKey("X-Skipped-Files"));
    }

    [Fact]
    public async Task Create_Clone_Update_Favorite_Archive_Delete_HandleSuccessAndErrors()
    {
        var id = Guid.NewGuid();
        var ws = MakeWs(id);

        var createReq = new CreateWorkspaceRequest("Repo", @"D:\Code\Repo");
        _ = _workspaceService.CreateAsync(createReq, Arg.Any<CancellationToken>()).Returns(ws);
        _ = Assert.IsType<CreatedAtActionResult>(await _controller.Create(createReq, CancellationToken.None));

        _ = _workspaceService.CreateAsync(createReq, Arg.Any<CancellationToken>())
            .Returns<WorkspaceDto>(_ => throw new InvalidOperationException("bad path"));
        _ = Assert.IsType<BadRequestObjectResult>(await _controller.Create(createReq, CancellationToken.None));

        var cloneReq = new CloneWorkspaceRequest("https://example.com/r.git", @"D:\Code\Repo");
        _ = _workspaceService.CloneAsync(cloneReq, Arg.Any<CancellationToken>()).Returns(ws);
        _ = Assert.IsType<CreatedAtActionResult>(await _controller.Clone(cloneReq, CancellationToken.None));

        _ = _workspaceService.CloneAsync(cloneReq, Arg.Any<CancellationToken>())
            .Returns<WorkspaceDto>(_ => throw new InvalidOperationException("clone error"));
        _ = Assert.IsType<BadRequestObjectResult>(await _controller.Clone(cloneReq, CancellationToken.None));

        var updateReq = new UpdateWorkspaceRequest("Renamed", new WorkspaceSettings());
        _ = _workspaceService.UpdateAsync(id, updateReq, Arg.Any<CancellationToken>()).Returns(ws);
        _ = Assert.IsType<OkObjectResult>(await _controller.Update(id, updateReq, CancellationToken.None));
        _ = _workspaceService.UpdateAsync(id, updateReq, Arg.Any<CancellationToken>())
            .Returns<WorkspaceDto>(_ => throw new KeyNotFoundException());
        _ = Assert.IsType<NotFoundObjectResult>(await _controller.Update(id, updateReq, CancellationToken.None));

        _ = _workspaceService.SetFavoriteAsync(id, true, Arg.Any<CancellationToken>()).Returns(ws);
        _ = Assert.IsType<OkObjectResult>(await _controller.SetFavorite(id, new WorkspacesController.SetWorkspaceFavoriteRequest(true), CancellationToken.None));
        _ = _workspaceService.SetFavoriteAsync(id, false, Arg.Any<CancellationToken>())
            .Returns<WorkspaceDto>(_ => throw new KeyNotFoundException());
        _ = Assert.IsType<NotFoundObjectResult>(await _controller.SetFavorite(id, new WorkspacesController.SetWorkspaceFavoriteRequest(null), CancellationToken.None));

        _ = _workspaceService.SetArchivedAsync(id, true, Arg.Any<CancellationToken>()).Returns(ws);
        _ = Assert.IsType<OkObjectResult>(await _controller.SetArchived(id, new WorkspacesController.SetWorkspaceArchivedRequest(true), CancellationToken.None));
        _ = _workspaceService.SetArchivedAsync(id, false, Arg.Any<CancellationToken>())
            .Returns<WorkspaceDto>(_ => throw new KeyNotFoundException());
        _ = Assert.IsType<NotFoundObjectResult>(await _controller.SetArchived(id, new WorkspacesController.SetWorkspaceArchivedRequest(null), CancellationToken.None));

        _ = Assert.IsType<NoContentResult>(await _controller.Delete(id, CancellationToken.None));
        await _workspaceService.Received(1).DeleteAsync(id, Arg.Any<CancellationToken>());
    }
}
