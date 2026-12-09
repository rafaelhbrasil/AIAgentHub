using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.RegularExpressions;

using AIAgentHub.Application.Providers;
using AIAgentHub.Domain.Configuration;
using AIAgentHub.Infrastructure.Providers;

namespace AIAgentHub.Infrastructure.Executors;

public record ProcessCommandResult(int ExitCode, string Output, string Error);

public interface IProcessExecutor
{
    public Task ExecuteAsync(
        string displayName,
        string executableName,
        string arguments,
        ProviderExecutionContext context,
        IPromptLogger promptLogger,
        CliExecutionOptions options);

    public Task<ProcessCommandResult> RunCommandAsync(
        string executable,
        string arguments,
        string? workingDirectory = null,
        CancellationToken cancellationToken = default,
        string? operationTitle = null);

    public bool AbortProcess(Guid conversationId);
    public bool IsRunning(Guid conversationId);
}

public abstract class ProcessExecutorBase : IProcessExecutor
{
    private readonly ConcurrentDictionary<Guid, Process> _activeProcesses = new();

    public bool IsRunning(Guid conversationId) => _activeProcesses.TryGetValue(conversationId, out var process) && !process.HasExited;

    public abstract Task ExecuteAsync(
        string displayName,
        string executableName,
        string arguments,
        ProviderExecutionContext context,
        IPromptLogger promptLogger,
        CliExecutionOptions options);

    public abstract Task<ProcessCommandResult> RunCommandAsync(
        string executable,
        string arguments,
        string? workingDirectory = null,
        CancellationToken cancellationToken = default,
        string? operationTitle = null);

    protected ProcessRegistrationScope StartProcess(ProcessStartInfo startInfo, Guid conversationId)
    {
        var process = new Process { StartInfo = startInfo };
        _activeProcesses[conversationId] = process;
        _ = process.Start();
        return new ProcessRegistrationScope(_activeProcesses, conversationId, process);
    }

    public bool AbortProcess(Guid conversationId)
    {
        if (_activeProcesses.TryRemove(conversationId, out var process))
        {
            try
            {
                if (!process.HasExited)
                {
                    process.Kill(entireProcessTree: true);
                }
            }
            catch (Exception)
            {
                // Log the exception if needed
            }
            finally
            {
                process.Dispose();
            }
            return true;
        }
        return false;
    }

    [Obsolete("Process execution is now supported cross-platform (Windows, Linux, macOS).")]
    protected virtual void EnsureWindowsPlatform(string executorTypeName)
    {
    }

    protected virtual string ResolveExecutablePath(string executableName) => CliProviderBase.FindExecutable(executableName) ?? executableName;

    public (string FileName, string Arguments) ResolveCommandInvocation(string executableName, string arguments)
    {
        var exePath = ResolveExecutablePath(executableName);
        if (!OperatingSystem.IsWindows())
        {
            return (exePath, arguments);
        }

        if (exePath.EndsWith(".ps1", StringComparison.OrdinalIgnoreCase))
        {
            var shellExe = CliProviderBase.FindExecutable("pwsh") ?? "powershell.exe";
            var psArgs = string.IsNullOrWhiteSpace(arguments)
                ? $"-NoProfile -ExecutionPolicy Bypass -File \"{exePath}\""
                : $"-NoProfile -ExecutionPolicy Bypass -File \"{exePath}\" {arguments}";
            return (shellExe, psArgs);
        }

        if ((exePath.EndsWith(".cmd", StringComparison.OrdinalIgnoreCase) || exePath.EndsWith(".bat", StringComparison.OrdinalIgnoreCase)) &&
            File.Exists(exePath))
        {
            var unwrapped = TryUnwrapWindowsCmdShim(exePath, arguments);
            if (unwrapped.HasValue)
            {
                return unwrapped.Value;
            }
        }

        return (exePath, arguments);
    }

    private static (string FileName, string Arguments)? TryUnwrapWindowsCmdShim(string shimPath, string arguments)
    {
        var shimDir = Path.GetDirectoryName(shimPath);
        if (string.IsNullOrEmpty(shimDir))
        {
            return null;
        }

        string[] lines;
        try
        {
            lines = File.ReadAllLines(shimPath);
        }
        catch (IOException)
        {
            return null;
        }
        catch (UnauthorizedAccessException)
        {
            return null;
        }

        for (var i = lines.Length - 1; i >= 0; i--)
        {
            var line = lines[i].Trim();
            if (string.IsNullOrEmpty(line))
            {
                continue;
            }

            // Pattern 1: npm native binary shim, e.g. "%dp0%\node_modules\@opencode\cli\bin\opencode.exe" %*
            var exeMatch = Regex.Match(
                line,
                @"(?:^|\&\s*)""(?<target>[^""]+\.exe)""\s+%\*\s*$",
                RegexOptions.IgnoreCase,
                TimeSpan.FromSeconds(1));
            if (exeMatch.Success)
            {
                var targetExe = ResolveShimRelativePath(shimDir, exeMatch.Groups["target"].Value);
                if (File.Exists(targetExe))
                {
                    return (targetExe, arguments);
                }
            }

            // Pattern 2: npm Node.js CLI shim, e.g. "%_prog%" "%dp0%\node_modules\@github\copilot\npm-loader.js" %*
            var nodeMatch = Regex.Match(
                line,
                @"""(?<prog>[^""]*(?:_prog|node(?:\.exe)?)[^""]*)""\s+""(?<script>[^""]+\.(?:m?js|cjs))""\s+%\*\s*$",
                RegexOptions.IgnoreCase,
                TimeSpan.FromSeconds(1));
            if (nodeMatch.Success)
            {
                var targetScript = ResolveShimRelativePath(shimDir, nodeMatch.Groups["script"].Value);
                if (File.Exists(targetScript))
                {
                    var localNode = Path.Combine(shimDir, "node.exe");
                    var nodeExe = File.Exists(localNode)
                        ? localNode
                        : (CliProviderBase.FindExecutable("node") ?? "node.exe");
                    var nodeArgs = string.IsNullOrWhiteSpace(arguments)
                        ? $"\"{targetScript}\""
                        : $"\"{targetScript}\" {arguments}";
                    return (nodeExe, nodeArgs);
                }
            }
        }

        return null;
    }

    private static string ResolveShimRelativePath(string shimDir, string rawPath)
    {
        var normalizedDir = shimDir.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        var expanded = rawPath
            .Replace("%~dp0\\", normalizedDir + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)
            .Replace("%~dp0/", normalizedDir + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)
            .Replace("%~dp0", normalizedDir + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)
            .Replace("%dp0%\\", normalizedDir + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)
            .Replace("%dp0%/", normalizedDir + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)
            .Replace("%dp0%", normalizedDir + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);

        return Path.GetFullPath(expanded);
    }

    protected static void LogPrompt(
        IPromptLogger promptLogger,
        string displayName,
        string? modelId,
        string? commandLine,
        int promptLength)
    {
        promptLogger.LogPromptSent(
            displayName,
            CliProviderBase.IsDefaultModel(modelId) ? "default" : modelId!,
            commandLine ?? string.Empty,
            promptLength);
    }

    protected static ProcessStartInfo CreateStartInfo(
        string fileName,
        string arguments,
        string workingDirectory,
        bool useShellExecute,
        bool createNoWindow,
        ProcessWindowStyle windowStyle = ProcessWindowStyle.Hidden)
    {
        var psi = new ProcessStartInfo
        {
            FileName = fileName,
            Arguments = arguments,
            WorkingDirectory = workingDirectory,
            UseShellExecute = useShellExecute,
            CreateNoWindow = createNoWindow,
            WindowStyle = windowStyle
        };

        if (!useShellExecute)
        {
            psi.EnvironmentVariables.Remove("ASPNETCORE_URLS");
            psi.EnvironmentVariables.Remove("ASPNETCORE_HTTPS_PORTS");
            psi.EnvironmentVariables.Remove("DOTNET_LAUNCH_PROFILE");
        }

        return psi;
    }

    protected static void ApplyEnvironmentVariables(
        ProcessStartInfo startInfo,
        IReadOnlyDictionary<string, string>? environmentVariables)
    {
        if (environmentVariables is null || startInfo.UseShellExecute)
        {
            return;
        }

        foreach (var kv in environmentVariables)
        {
            if (!string.IsNullOrWhiteSpace(kv.Key))
            {
                startInfo.EnvironmentVariables[kv.Key] = kv.Value;
            }
        }
    }

    protected static void TryKillQuietly(Process process)
    {
        try
        {
            if (!process.HasExited)
            {
                process.Kill(entireProcessTree: true);
            }
        }
        catch { /* Non-fatal: process already exited or terminated */ }
    }

    protected static void TryDeleteQuietly(string path)
    {
        try
        {
            if (File.Exists(path))
            {
                File.Delete(path);
            }
        }
        catch { /* Non-fatal: file locked or already deleted */ }
    }

    protected static void TryCloseQuietly(StreamWriter writer)
    {
        try
        {
            writer.Close();
        }
        catch { /* Non-fatal: writer already closed or disposed */ }
    }

    protected sealed class ProcessRegistrationScope(ConcurrentDictionary<Guid, Process> allProcesses, Guid conversationId, Process process) : IDisposable
    {
        private readonly ConcurrentDictionary<Guid, Process> _allProcesses = allProcesses;
        private readonly Guid _conversationId = conversationId;

        public Process Process { get; } = process;

        public StreamWriter StandardInput => Process.StandardInput;
        public StreamReader StandardOutput => Process.StandardOutput;
        public StreamReader StandardError => Process.StandardError;
        public bool HasExited => Process.HasExited;

        public Task WaitForExitAsync(CancellationToken cancellationToken = default)
            => Process.WaitForExitAsync(cancellationToken);

        public void Kill(bool entireProcessTree = false)
            => Process.Kill(entireProcessTree);

        public static implicit operator Process(ProcessRegistrationScope scope)
        {
            return scope.Process;
        }

        public void Dispose()
        {
            _ = _allProcesses.TryRemove(_conversationId, out _);
            Process.Dispose();
        }
    }
}
