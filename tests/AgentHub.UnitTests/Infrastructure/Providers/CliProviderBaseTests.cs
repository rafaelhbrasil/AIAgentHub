using AIAgentHub.Application.Providers;
using AIAgentHub.Domain.Configuration;
using AIAgentHub.Domain.Providers;
using AIAgentHub.Infrastructure.Executors;
using AIAgentHub.Infrastructure.Providers;
using Microsoft.Extensions.Options;
using NSubstitute;

namespace AgentHub.UnitTests.Infrastructure.Providers;

public sealed class CliProviderBaseTests
{
    private sealed class TestCliProvider(
        IOptions<CliExecutionOptions> options,
        IPromptLogger promptLogger,
        IProcessExecutor processExecutor,
        IOptions<ProvidersOptions>? providersOptions = null) : CliProviderBase(options, promptLogger, processExecutor, providersOptions)
    {
        public override string Id => "test-cli";
        public override string ExecutableName => "nonexistent_cli_binary_xyz";
        public override string? InstallCommand => "npm i -g test-cli";
        public override ProviderCapabilities Capabilities => ProviderCapabilities.None;
        protected override string DefaultDisplayName => "Test CLI";
        protected override string DefaultDescription => "Default Desc";
        protected override string? DefaultInstallInstructions => "Default Install";
        protected override string? DefaultAuthCommand => "auth";
        protected override string? DefaultDocumentationUrl => "https://example.com";

        public Task<string> InvokeRunVersionCheckAsync(string exe, CancellationToken ct) => RunVersionCheckAsync(exe, ct);
        public static string InvokeFormatFlag(string flag, string? val, bool skipDefault = false) => FormatFlag(flag, val, skipDefault);
        public bool InvokeIsQuotaError(string? err) => IsQuotaError(err);
        public bool InvokeIsAuthError(string? err) => IsAuthError(err);
        public DateTimeOffset? InvokeParseQuotaResetTime(string err) => ParseQuotaResetTime(err);
        public Task<IReadOnlyList<ModelInfo>> InvokeTryFetchDynamicModelsAsync(string args, CancellationToken ct) => TryFetchDynamicModelsAsync(args, ct);
    }

    [Fact]
    public async Task CliProviderBase_Helpers_ConfigOverrides_And_SessionMethods_Work()
    {
        var cliOpts = Options.Create(new CliExecutionOptions
        {
            DetachedExecutionTriggerWords = ["dotnet run", "server"]
        });
        var provOpts = Options.Create(new ProvidersOptions
        {
            ["test-cli"] = new ProviderSettingsOptions
            {
                DisplayName = "Custom Display",
                Description = "Custom Desc",
                InstallInstructions = "Custom Install",
                AuthCommand = "login",
                DocumentationUrl = "  https://docs.example.com  ",
                DetachedExecutionTriggerWords = ["vite", "server"]
            }
        });

        var logger = Substitute.For<IPromptLogger>();
        var executor = Substitute.For<IProcessExecutor>();
        _ = executor.RunCommandAsync(Arg.Any<string>(), "--version", Arg.Is<string?>(w => w == null), Arg.Any<string?>(), Arg.Any<CancellationToken>())
            .Returns(new ProcessCommandResult(0, "1.2.3", ""));
        _ = executor.AbortProcess(Arg.Any<Guid>()).Returns(true);

        var provider = new TestCliProvider(cliOpts, logger, executor, provOpts);

        Assert.Equal("Custom Display", provider.DisplayName);
        Assert.Equal("Custom Desc", provider.Description);
        Assert.Equal("Custom Install", provider.InstallInstructions);
        Assert.Equal("login", provider.AuthCommand);
        Assert.Equal("https://docs.example.com", provider.DocumentationUrl);

        var triggers = provider.GetDetachedExecutionTriggerWords();
        Assert.Equal(3, triggers.Count);
        Assert.True(CliProviderBase.ShouldInjectDetachedExecutionInstruction("Please start the server", triggers));
        Assert.False(CliProviderBase.ShouldInjectDetachedExecutionInstruction("", triggers));
        Assert.False(CliProviderBase.ShouldInjectDetachedExecutionInstruction("already detached background process", triggers));
        Assert.False(CliProviderBase.ShouldInjectDetachedExecutionInstruction("hello world", triggers));
        Assert.False(CliProviderBase.ShouldInjectDetachedExecutionInstruction("hello", []));

        Assert.True(CliProviderBase.IsDefaultModel(null));
        Assert.True(CliProviderBase.IsDefaultModel("default"));
        Assert.False(CliProviderBase.IsDefaultModel("gpt-5"));
        Assert.Equal(string.Empty, TestCliProvider.InvokeFormatFlag("--model", "default", skipDefault: true));
        Assert.Equal(" --model \"gpt-5\"", TestCliProvider.InvokeFormatFlag("--model", "gpt-5", skipDefault: true));

        var ctx = new ProviderExecutionContext(Guid.NewGuid(), Guid.NewGuid(), "D:\\ws", "Say \"hi\"", "gpt-5", "sess-1", [], _ => Task.CompletedTask, (_, _) => Task.FromResult(true), CancellationToken.None);
        var args = provider.BuildArguments(ctx);
        Assert.Contains("--prompt \"Say \\\"hi\\\"\"", args);
        Assert.Contains("--model \"gpt-5\"", args);
        Assert.Contains("--session \"sess-1\"", args);

        Assert.Equal("1.2.3", await provider.InvokeRunVersionCheckAsync("test.exe", CancellationToken.None));
        await provider.EndSessionAsync(ctx.ConversationId);
        _ = executor.Received(1).AbortProcess(ctx.ConversationId);

        Assert.False(provider.IsInstalledFastCheck());
        Assert.Null(CliProviderBase.FindExecutable("definitely_missing_executable_99999"));

        var notInstalledInfo = await provider.DetectAsync();
        Assert.Equal(ProviderStatus.NotInstalled, notInstalledInfo.Status);
        var notInstalledDetailed = await provider.DetectDetailedAsync();
        Assert.Equal(ProviderStatus.NotInstalled, notInstalledDetailed.Status);
        Assert.Contains("not installed", await provider.LaunchAuthenticationAsync());

        var streamed = new List<string>();
        var execCtx = new ProviderExecutionContext(Guid.NewGuid(), Guid.NewGuid(), "D:\\ws", "hi", null, null, [], s => { streamed.Add(s); return Task.CompletedTask; }, (_, _) => Task.FromResult(true), CancellationToken.None);
        await provider.ExecuteAsync(execCtx);
        Assert.Contains(streamed, s => s.Contains("not found in system PATH"));

        Assert.True(provider.InvokeIsQuotaError("Rate limit 429 exceeded"));
        Assert.False(provider.InvokeIsQuotaError(null));
        Assert.True(provider.InvokeIsAuthError("401 Unauthorized login required"));
        Assert.False(provider.InvokeIsAuthError(null));
        _ = Assert.NotNull(provider.InvokeParseQuotaResetTime("Resets in 2 hours"));
        _ = Assert.NotNull(provider.InvokeParseQuotaResetTime("Resets in 15 minutes"));
        _ = Assert.NotNull(provider.InvokeParseQuotaResetTime("Resets in 1 day"));
        _ = Assert.NotNull(provider.InvokeParseQuotaResetTime("Try again after 2026-01-01T12:00:00Z"));
        Assert.Null(provider.InvokeParseQuotaResetTime("unknown"));

        var defaultModels = await provider.InvokeTryFetchDynamicModelsAsync("models", CancellationToken.None);
        _ = Assert.Single(defaultModels);
    }
}
