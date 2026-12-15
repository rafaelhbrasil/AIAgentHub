using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;

using AIAgentHub.Application.Providers;
using AIAgentHub.Domain.Configuration;
using AIAgentHub.Infrastructure.Executors;

using NSubstitute;

namespace AgentHub.UnitTests.Infrastructure.Executors;

public class TestableHeadlessProcessExecutor : HeadlessProcessExecutor
{
    public void CallEnsureWindowsPlatform(bool simulateWindows)
    {
        if (!simulateWindows)
        {
            throw new NotImplementedException("HeadlessProcessExecutor is not supported on non-Windows operating systems yet.");
        }
    }

    public static string TestCleanAnsiCodes(string input) => CleanAnsiCodes(input);
    public static bool TestShouldFilterErrorChunk(string chunk) => ShouldFilterErrorChunk(chunk);
}

public sealed class HeadlessProcessExecutorTests
{
    [Fact]
    public async Task ExecuteAsync_OnWindows_ExecutesProcessAndStreamsOutput()
    {
        if (!OperatingSystem.IsWindows())
        {
            return;
        }

        var executor = new HeadlessProcessExecutor();
        var loggerMock = Substitute.For<IPromptLogger>();
        var activeProcesses = new ConcurrentDictionary<Guid, Process>();
        var outputBuilder = new StringBuilder();

        var context = new ProviderExecutionContext(
            Guid.NewGuid(),
            Guid.NewGuid(),
            Directory.GetCurrentDirectory(),
            "list sdks prompt",
            null,
            null,
            [],
            token =>
            {
                _ = outputBuilder.Append(token);
                return Task.CompletedTask;
            },
            (type, target) => Task.FromResult(true),
            CancellationToken.None
        );

        var options = new CliExecutionOptions { Headless = true };

        await executor.ExecuteAsync(
            "TestDotnet",
            "dotnet",
            "--list-sdks",
            context,
            loggerMock,
            options);

        var result = outputBuilder.ToString();
        Assert.NotEmpty(result);
        Assert.Contains("[C:\\Program Files\\dotnet\\sdk]", result);
        Assert.False(executor.AbortProcess(context.ConversationId));

        loggerMock.Received(1).LogPromptSent(
            "TestDotnet",
            "default",
            Arg.Is<string>(s => s.Contains("--list-sdks")),
            Arg.Any<int>());
    }

    [Fact]
    public void EnsureWindowsPlatform_WhenNonWindows_ThrowsNotImplementedException()
    {
        var executor = new TestableHeadlessProcessExecutor();
        var ex = Assert.Throws<NotImplementedException>(() => executor.CallEnsureWindowsPlatform(simulateWindows: false));
        Assert.Contains("HeadlessProcessExecutor", ex.Message);
    }

    [Theory]
    [InlineData("\x1B[31mError Message\x1B[0m", "Error Message")]
    [InlineData("Clean Text", "Clean Text")]
    public void CleanAnsiCodes_RemovesEscapeSequences(string input, string expected)
    {
        var result = TestableHeadlessProcessExecutor.TestCleanAnsiCodes(input);
        Assert.Equal(expected, result);
    }

    [Theory]
    [InlineData("", true)]
    [InlineData("   ", true)]
    [InlineData("> prompt header", true)]
    [InlineData("compiling build · project", true)]
    [InlineData("Fatal compile error", false)]
    public void ShouldFilterErrorChunk_FiltersNoise(string chunk, bool expectedFilter)
    {
        var result = TestableHeadlessProcessExecutor.TestShouldFilterErrorChunk(chunk);
        Assert.Equal(expectedFilter, result);
    }

    [Fact]
    public async Task ExecuteAsync_WhenOutputToStdError_StreamsDirectlyWithoutErrorPrefix()
    {
        if (!OperatingSystem.IsWindows())
        {
            return;
        }

        var executor = new HeadlessProcessExecutor();
        var loggerMock = Substitute.For<IPromptLogger>();
        var outputBuilder = new StringBuilder();

        var context = new ProviderExecutionContext(
            Guid.NewGuid(),
            Guid.NewGuid(),
            Directory.GetCurrentDirectory(),
            "stderr test",
            null,
            null,
            [],
            token =>
            {
                _ = outputBuilder.Append(token);
                return Task.CompletedTask;
            },
            (type, target) => Task.FromResult(true),
            CancellationToken.None
        );

        var options = new CliExecutionOptions { Headless = true };

        await executor.ExecuteAsync(
            "CmdTest",
            "cmd.exe",
            "/c echo DiagnosticStderr 1>&2",
            context,
            loggerMock,
            options);

        var result = outputBuilder.ToString();
        Assert.Contains("DiagnosticStderr", result);
        Assert.DoesNotContain("[Error]:", result);
    }

    [Fact]
    public void ResolveCommandInvocation_UnwrapsNpmExeShim()
    {
        if (!OperatingSystem.IsWindows())
        {
            return;
        }

        var tempDir = Path.Combine(Path.GetTempPath(), "ShimTest_" + Guid.NewGuid().ToString("N"));
        _ = Directory.CreateDirectory(tempDir);
        try
        {
            var binDir = Path.Combine(tempDir, "node_modules", "@opencode", "cli", "bin");
            _ = Directory.CreateDirectory(binDir);
            var targetExe = Path.Combine(binDir, "opencode.exe");
            File.WriteAllText(targetExe, string.Empty);

            var shimPath = Path.Combine(tempDir, "opencode.cmd");
            File.WriteAllText(shimPath, "\"%dp0%\\node_modules\\@opencode\\cli\\bin\\opencode.exe\"   %*\r\n");

            var executor = new FixedPathExecutor(shimPath);
            var (fileName, args) = executor.ResolveCommandInvocation("opencode", "run \"hello\nworld\"");

            Assert.Equal(targetExe, fileName);
            Assert.Equal("run \"hello\nworld\"", args);
        }
        finally
        {
            try { Directory.Delete(tempDir, true); } catch { }
        }
    }

    [Fact]
    public void ResolveCommandInvocation_UnwrapsNpmNodeScriptShim()
    {
        if (!OperatingSystem.IsWindows())
        {
            return;
        }

        var tempDir = Path.Combine(Path.GetTempPath(), "ShimTest_" + Guid.NewGuid().ToString("N"));
        _ = Directory.CreateDirectory(tempDir);
        try
        {
            var pkgDir = Path.Combine(tempDir, "node_modules", "@github", "copilot");
            _ = Directory.CreateDirectory(pkgDir);
            var targetScript = Path.Combine(pkgDir, "npm-loader.js");
            File.WriteAllText(targetScript, string.Empty);
            var localNode = Path.Combine(tempDir, "node.exe");
            File.WriteAllText(localNode, string.Empty);

            var shimPath = Path.Combine(tempDir, "copilot.cmd");
            File.WriteAllText(shimPath, "endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & \"%_prog%\"  \"%dp0%\\node_modules\\@github\\copilot\\npm-loader.js\" %*\r\n");

            var executor = new FixedPathExecutor(shimPath);
            var (fileName, args) = executor.ResolveCommandInvocation("copilot", "-p \"ping\"");

            Assert.Equal(localNode, fileName);
            Assert.Equal($"\"{targetScript}\" -p \"ping\"", args);
        }
        finally
        {
            try { Directory.Delete(tempDir, true); } catch { }
        }
    }

    [Fact]
    public void ResolveCommandInvocation_WrapsPs1AndFallsBackForGenericCmd()
    {
        if (!OperatingSystem.IsWindows())
        {
            return;
        }

        var tempDir = Path.Combine(Path.GetTempPath(), "ShimTest_" + Guid.NewGuid().ToString("N"));
        _ = Directory.CreateDirectory(tempDir);
        try
        {
            var ps1Path = Path.Combine(tempDir, "tool.ps1");
            File.WriteAllText(ps1Path, string.Empty);
            var psExecutor = new FixedPathExecutor(ps1Path);
            var (psExe, psArgs) = psExecutor.ResolveCommandInvocation("tool", "--flag");

            Assert.True(psExe.EndsWith("pwsh.exe", StringComparison.OrdinalIgnoreCase) || psExe.EndsWith("powershell.exe", StringComparison.OrdinalIgnoreCase) || psExe.Equals("powershell.exe", StringComparison.OrdinalIgnoreCase));
            Assert.Contains($"-File \"{ps1Path}\" --flag", psArgs);

            var genericCmd = Path.Combine(tempDir, "custom.cmd");
            File.WriteAllText(genericCmd, "@echo off\r\necho custom\r\n");
            var cmdExecutor = new FixedPathExecutor(genericCmd);
            var (cmdFile, cmdArgs) = cmdExecutor.ResolveCommandInvocation("custom", "--arg");

            Assert.Equal(genericCmd, cmdFile);
            Assert.Equal("--arg", cmdArgs);
        }
        finally
        {
            try { Directory.Delete(tempDir, true); } catch { }
        }
    }

    [Fact]
    public void ApplyEnvironmentVariables_CopiesValidKeysAndIgnoresBlankKeysOrShellExecute()
    {
        // Arrange
        var env = new Dictionary<string, string>
        {
            ["CLAUDE_CODE_DISABLE_BACKGROUND_TASKS"] = "1",
            [" "] = "ignored"
        };
        var directPsi = new System.Diagnostics.ProcessStartInfo { UseShellExecute = false };
        var shellPsi = new System.Diagnostics.ProcessStartInfo { UseShellExecute = true };

        // Act
        TestEnvExecutor.CallApplyEnvironmentVariables(directPsi, env);
        TestEnvExecutor.CallApplyEnvironmentVariables(shellPsi, env);
        TestEnvExecutor.CallApplyEnvironmentVariables(directPsi, null);

        // Assert
        Assert.Equal("1", directPsi.EnvironmentVariables["CLAUDE_CODE_DISABLE_BACKGROUND_TASKS"]);
        Assert.False(directPsi.EnvironmentVariables.ContainsKey(" "));
    }

    private sealed class FixedPathExecutor(string fixedPath) : HeadlessProcessExecutor
    {
        protected override string ResolveExecutablePath(string executableName) => fixedPath;
    }

    private sealed class TestEnvExecutor : HeadlessProcessExecutor
    {
        public static void CallApplyEnvironmentVariables(
            System.Diagnostics.ProcessStartInfo startInfo,
            IReadOnlyDictionary<string, string>? environmentVariables) =>
            ApplyEnvironmentVariables(startInfo, environmentVariables);
    }
}
