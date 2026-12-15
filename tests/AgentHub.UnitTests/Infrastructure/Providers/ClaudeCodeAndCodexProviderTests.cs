using System.Text;
using AIAgentHub.Application.Providers;
using AIAgentHub.Domain.Configuration;
using AIAgentHub.Domain.Providers;
using AIAgentHub.Infrastructure.Executors;
using AIAgentHub.Infrastructure.Providers;

using Microsoft.Extensions.Options;

using NSubstitute;

namespace AgentHub.UnitTests.Infrastructure.Providers;

public sealed class ClaudeCodeAndCodexProviderTests
{
    private readonly IOptions<CliExecutionOptions> _options = Options.Create(new CliExecutionOptions { Headless = true });
    private readonly IPromptLogger _promptLogger = Substitute.For<IPromptLogger>();
    private readonly IProcessExecutor _executor = Substitute.For<IProcessExecutor>();

    private static async Task<(bool Success, string? ErrorMessage)> InvokeRunTestCommandAsync(ClaudeCodeProvider provider, string exePath)
    {
        var method = typeof(ClaudeCodeProvider).GetMethod(
            "RunTestCommandAsync",
            System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance);
        Assert.NotNull(method);
        var task = (Task)method.Invoke(provider, [exePath, CancellationToken.None])!;
        await task;
        var resultProp = task.GetType().GetProperty("Result");
        var result = resultProp?.GetValue(task);
        var successProp = result?.GetType().GetProperty("IsSuccess");
        var errorProp = result?.GetType().GetProperty("Error");
        var success = (bool)(successProp?.GetValue(result) ?? false);
        var error = (string?)errorProp?.GetValue(result);
        return (success, error);
    }

    private ProviderExecutionContext CreateContext(
        string? modelId,
        string prompt = "Implement feature X",
        string? sessionId = null,
        string? effort = null)
    {
        return new ProviderExecutionContext(
            Guid.NewGuid(),
            Guid.NewGuid(),
            "C:\\test\\workspace",
            prompt,
            modelId,
            sessionId,
            [],
            _ => Task.CompletedTask,
            (_, _) => Task.FromResult(true),
            CancellationToken.None,
            null,
            effort
        );
    }

    [Fact]
    public async Task ClaudeCodeProvider_GetModelsAsync_ReturnsDefaultModel()
    {
        var provider = new ClaudeCodeProvider(_options, _promptLogger, _executor);

        var models = await provider.GetModelsAsync();

        Assert.NotEmpty(models);
        Assert.Contains(models, m => m.Id == "default" && m.IsDefault);
        _ = Assert.Single(models);
        Assert.Null(models[0].ContextWindow);
    }

    [Fact]
    public void ClaudeCodeProvider_BuildArguments_IncludesExpectedFlags_WithResumeWhenSessionIdProvided()
    {
        var provider = new ClaudeCodeProvider(_options, _promptLogger, _executor);
        var sessionId = Guid.NewGuid().ToString();
        var context = CreateContext("claude-3-7-sonnet", "Fix bug in parser", sessionId, "high");

        var args = provider.BuildArguments(context);

        Assert.Contains("-p \"Fix bug in parser\"", args);
        Assert.Contains("--output-format text", args);
        Assert.Contains("--permission-mode bypassPermissions", args);
        Assert.Contains("--model \"claude-3-7-sonnet\"", args);
        Assert.Contains("--effort \"high\"", args);
        Assert.Contains($"--resume \"{sessionId}\"", args);
    }

    [Fact]
    public void ClaudeCodeProvider_BuildArguments_IncludesSessionIdFlag_WhenInitialSession()
    {
        var provider = new ClaudeCodeProvider(_options, _promptLogger, _executor);
        var context = CreateContext(null, "Fix bug in parser", sessionId: null);

        var args = provider.BuildArguments(context);

        Assert.Contains("-p \"Fix bug in parser\"", args);
        Assert.Contains($"--session-id \"{context.ConversationId}\"", args);
        Assert.DoesNotContain("--resume", args);
    }

    [Fact]
    public void ClaudeCodeProvider_BuildArguments_OmitsModel_WhenDefaultModelSpecified()
    {
        var provider = new ClaudeCodeProvider(_options, _promptLogger, _executor);
        var context = CreateContext("default", "Fix bug in parser");

        var args = provider.BuildArguments(context);

        Assert.DoesNotContain("--model", args);
        Assert.Contains("-p \"Fix bug in parser\"", args);
    }

    [Fact]
    public void ClaudeCodeProvider_ParseModelsOutput_ParsesAvailableAndCurrentModelCorrectly()
    {
        var sampleOutput = """
        "minimax-m3:cloud" is not a model this version of Claude Code recognizes, so auto-compact will keep this session within 200k tokens (the context window it assumes). If the model accepts more, append [1m] to the model name for 1M, or set CLAUDE_CODE_MAX_CONTEXT_TOKENS to its real window; to make it recognized, map it in the modelOverrides setting or update Claude Code; CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT=1 restores the previous wait-for-the-API behavior.
        Current model: minimax-m3:cloud
        Usage: /model <name>. Available: sonnet, opus, haiku, fable, best, sonnet[1m], opus[1m], fable[1m], opusplan, default, or a full model ID.
        """;

        var models = ClaudeCodeProvider.ParseModelsOutput(sampleOutput);

        Assert.NotEmpty(models);
        Assert.Contains(models, m => m.Id == "minimax-m3:cloud" && m.IsDefault);
        Assert.Contains(models, m => m.Id == "sonnet");
        Assert.Contains(models, m => m.Id == "opus");
        Assert.Contains(models, m => m.Id == "haiku");
        Assert.Contains(models, m => m.Id == "fable");
        Assert.Contains(models, m => m.Id == "best");
        Assert.Contains(models, m => m.Id == "sonnet[1m]" && m.DisplayName == "Sonnet [1M]");
        Assert.Contains(models, m => m.Id == "opus[1m]" && m.DisplayName == "Opus [1M]");
        Assert.Contains(models, m => m.Id == "fable[1m]" && m.DisplayName == "Fable [1M]");
        Assert.Contains(models, m => m.Id == "opusplan");
        Assert.Contains(models, m => m.Id == "default");
        Assert.DoesNotContain(models, m => m.Id.Contains("full model ID", StringComparison.OrdinalIgnoreCase));
        Assert.All(models, m => Assert.Null(m.ContextWindow));
    }

    [Fact]
    public void ClaudeCodeProvider_ParseModelsOutput_EmptyOrInvalid_ReturnsEmpty()
    {
        Assert.Empty(ClaudeCodeProvider.ParseModelsOutput(""));
        Assert.Empty(ClaudeCodeProvider.ParseModelsOutput("Random warning without pattern"));
    }

    [Fact]
    public void ClaudeCodeProvider_ParseEffortOutput_ParsesEffortsCorrectly_FilteringUltracode()
    {
        var sampleOutput = """
        "minimax-m3:cloud" is not a model this version of Claude Code recognizes...
        Usage: /effort <low|medium|high|xhigh|max|ultracode|auto>
        """;

        var efforts = ClaudeCodeProvider.ParseEffortOutput(sampleOutput);

        Assert.Equal(6, efforts.Count);
        Assert.Contains("low", efforts);
        Assert.Contains("medium", efforts);
        Assert.Contains("high", efforts);
        Assert.Contains("xhigh", efforts);
        Assert.Contains("max", efforts);
        Assert.Contains("auto", efforts);
        Assert.DoesNotContain("ultracode", efforts);
        Assert.DoesNotContain("ultrathink", efforts);
    }

    [Fact]
    public void ClaudeCodeProvider_ParseEffortOutput_EmptyOrInvalid_ReturnsEmpty()
    {
        Assert.Empty(ClaudeCodeProvider.ParseEffortOutput(""));
        Assert.Empty(ClaudeCodeProvider.ParseEffortOutput("Usage: /effort without braces"));
    }

    [Fact]
    public async Task CodexCliProvider_GetModelsAsync_ReturnsDefaultModel()
    {
        var provider = new CodexCliProvider(_options, _promptLogger, _executor);

        var models = await provider.GetModelsAsync();

        Assert.NotEmpty(models);
        Assert.Contains(models, m => m.Id == "default" && m.IsDefault);
        _ = Assert.Single(models);
        Assert.Null(models[0].ContextWindow);
    }

    [Fact]
    public void CodexCliProvider_BuildArguments_IncludesExpectedFlags_WithResumeWhenSessionIdProvided()
    {
        var provider = new CodexCliProvider(_options, _promptLogger, _executor);
        var sessionId = Guid.NewGuid().ToString();
        var context = CreateContext("o3-mini", "Optimize DB query", sessionId, "high");

        var args = provider.BuildArguments(context);

        Assert.StartsWith("exec resume", args);
        Assert.Contains("--dangerously-bypass-approvals-and-sandbox", args);
        Assert.Contains("--skip-git-repo-check", args);
        Assert.Contains("--model \"o3-mini\"", args);
        Assert.Contains("-c model_reasoning_effort=high", args);
        Assert.Contains(sessionId, args);
        Assert.Contains("\"Optimize DB query\"", args);
    }

    [Fact]
    public void CodexCliProvider_BuildArguments_InitialSession_UsesExecWithoutResume()
    {
        var provider = new CodexCliProvider(_options, _promptLogger, _executor);
        var context = CreateContext("o3-mini", "Optimize DB query", sessionId: null);

        var args = provider.BuildArguments(context);

        Assert.StartsWith("exec --dangerously-bypass-approvals-and-sandbox", args);
        Assert.DoesNotContain("resume", args);
        Assert.Contains("--model \"o3-mini\"", args);
        Assert.Contains("\"Optimize DB query\"", args);
    }

    [Fact]
    public void CodexCliProvider_ParseModelsJson_ParsesModelsCorrectly()
    {
        var sampleJson = /*lang=json,strict*/ """
        {
          "models": [
            {
              "slug": "gpt-5.6-terra",
              "display_name": "GPT-5.6-Terra",
              "description": "Balanced agentic coding model for everyday work.",
              "visibility": "list",
              "context_window": 272000
            },
            {
              "slug": "o3-mini",
              "display_name": "o3-mini",
              "description": "Fast reasoning model.",
              "visibility": "list",
              "context_window": 200000
            },
            {
              "slug": "internal-model",
              "display_name": "Internal Test",
              "description": "Hidden test model.",
              "visibility": "hidden",
              "context_window": 128000
            }
          ]
        }
        """;

        var models = CodexCliProvider.ParseModelsJson(sampleJson);

        Assert.Equal(3, models.Count);

        var first = models[0];
        Assert.Equal("gpt-5.6-terra", first.Id);
        Assert.Equal("GPT-5.6-Terra", first.DisplayName);
        Assert.Equal("Balanced agentic coding model for everyday work.", first.Description);
        Assert.Equal(272000, first.ContextWindow);
        Assert.True(first.IsDefault);
        Assert.True(first.IsDisplayed);

        var second = models[1];
        Assert.Equal("o3-mini", second.Id);
        Assert.False(second.IsDefault);
        Assert.True(second.IsDisplayed);

        var third = models[2];
        Assert.Equal("internal-model", third.Id);
        Assert.False(third.IsDefault);
        Assert.False(third.IsDisplayed);
    }

    [Fact]
    public void CodexCliProvider_BuildArguments_OmitsModel_WhenDefaultModelSpecified()
    {
        var provider = new CodexCliProvider(_options, _promptLogger, _executor);
        var context = CreateContext("default", "Optimize DB query");

        var args = provider.BuildArguments(context);

        Assert.DoesNotContain("--model", args);
        Assert.Contains("\"Optimize DB query\"", args);
    }

    [Fact]
    public void CodexCliProvider_ParseModelsJson_InvalidOrEmptyOutput_ReturnsEmpty()
    {
        Assert.Empty(CodexCliProvider.ParseModelsJson(""));
        Assert.Empty(CodexCliProvider.ParseModelsJson("Not a json"));
        Assert.Empty(CodexCliProvider.ParseModelsJson("{}"));
    }

    [Fact]
    public async Task CodexCliProvider_ProcessBufferAsync_ExtractsSessionIdAndStreamsMessage()
    {
        var streamedTokens = new List<string>();
        string? capturedSessionId = null;

        var context = new ProviderExecutionContext(
            Guid.NewGuid(),
            Guid.NewGuid(),
            "C:\\test\\ws",
            "hello",
            null,
            null,
            [],
            token =>
            {
                streamedTokens.Add(token);
                return Task.CompletedTask;
            },
            (_, _) => Task.FromResult(true),
            CancellationToken.None,
            sessionId =>
            {
                capturedSessionId = sessionId;
                return Task.CompletedTask;
            }
        );

        var buffer = new StringBuilder();
        var isFirstMessage = true;

        // Chunk 1: thread.started and turn.started
        _ = buffer.Append("Reading prompt from stdin...\n{\"type\":\"thread.started\",\"thread_id\":\"01a01ab1-test-session-id\"}\n{\"type\":\"turn.started\"}\n");
        await CodexCliProvider.ProcessBufferAsync(buffer, context, isFirst => isFirstMessage = isFirst, isFirstMessage, isFinal: false);

        Assert.Equal("01a01ab1-test-session-id", capturedSessionId);
        Assert.Empty(streamedTokens);

        // Chunk 2: item.completed with agent message and turn.completed
        _ = buffer.Append("{\"type\":\"item.completed\",\"item\":{\"id\":\"item_0\",\"type\":\"agent_message\",\"text\":\"Hello! How can I help?\"}}\n{\"type\":\"turn.completed\",\"usage\":{\"input_tokens\":100,\"output_tokens\":10}}\n");
        await CodexCliProvider.ProcessBufferAsync(buffer, context, isFirst => isFirstMessage = isFirst, isFirstMessage, isFinal: false);

        _ = Assert.Single(streamedTokens);
        Assert.Equal("Hello! How can I help?", streamedTokens[0]);
    }

    [Fact]
    public async Task CodexCliProvider_ProcessBufferAsync_HandlesErrorEvent()
    {
        var streamedTokens = new List<string>();

        var context = new ProviderExecutionContext(
            Guid.NewGuid(),
            Guid.NewGuid(),
            "C:\\test\\ws",
            "hello",
            null,
            null,
            [],
            token =>
            {
                streamedTokens.Add(token);
                return Task.CompletedTask;
            },
            (_, _) => Task.FromResult(true),
            CancellationToken.None
        );

        var buffer = new StringBuilder();
        var isFirstMessage = true;

        _ = buffer.Append(/*lang=json,strict*/ "{\"type\":\"error\",\"message\":\"{\\\"error\\\":{\\\"message\\\":\\\"Model not supported.\\\"}}\"}\n");
        await CodexCliProvider.ProcessBufferAsync(buffer, context, isFirst => isFirstMessage = isFirst, isFirstMessage, isFinal: false);

        _ = Assert.Single(streamedTokens);
        Assert.Contains("Model not supported.", streamedTokens[0]);
    }

    [Fact]
    public async Task CodexCliProvider_ProcessBufferAsync_StreamsCommandExecutionProgress()
    {
        var streamedTokens = new List<string>();

        var context = new ProviderExecutionContext(
            Guid.NewGuid(),
            Guid.NewGuid(),
            "C:\\test\\ws",
            "hello",
            null,
            null,
            [],
            token =>
            {
                streamedTokens.Add(token);
                return Task.CompletedTask;
            },
            (_, _) => Task.FromResult(true),
            CancellationToken.None
        );

        var buffer = new StringBuilder();
        var isFirstMessage = true;

        // Command started
        _ = buffer.Append(/*lang=json,strict*/ "{\"type\":\"item.started\",\"item\":{\"id\":\"item_1\",\"type\":\"command_execution\",\"command\":\"dotnet build\"}}\n");
        await CodexCliProvider.ProcessBufferAsync(buffer, context, isFirst => isFirstMessage = isFirst, isFirstMessage, isFinal: false);

        _ = Assert.Single(streamedTokens);
        Assert.Contains("Running command:", streamedTokens[0]);
        Assert.Contains("dotnet build", streamedTokens[0]);

        // Command completed
        _ = buffer.Append(/*lang=json,strict*/ "{\"type\":\"item.completed\",\"item\":{\"id\":\"item_1\",\"type\":\"command_execution\",\"command\":\"dotnet build\",\"aggregated_output\":\"Build succeeded.\"}}\n");
        await CodexCliProvider.ProcessBufferAsync(buffer, context, isFirst => isFirstMessage = isFirst, isFirstMessage, isFinal: false);

        Assert.Equal(2, streamedTokens.Count);
        Assert.Contains("Build succeeded.", streamedTokens[1]);
    }

    [Fact]
    public void CodexCliProvider_BuildArguments_WithTriggerWord_InjectsDetachedExecutionInstruction()
    {
        var options = Options.Create(new CliExecutionOptions
        {
            Headless = true,
            DetachedExecutionTriggerWords = ["run", "start"]
        });
        var provider = new CodexCliProvider(options, _promptLogger, _executor);
        var context = CreateContext(null, "Please run the calculator service");

        var args = provider.BuildArguments(context);

        Assert.Contains(CliProviderBase.DetachedExecutionInstruction, args);
        Assert.Contains("Please run the calculator service", args);
    }

    [Fact]
    public void CodexCliProvider_BuildArguments_WithoutTriggerWord_DoesNotInjectInstruction()
    {
        var options = Options.Create(new CliExecutionOptions
        {
            Headless = true,
            DetachedExecutionTriggerWords = ["run", "start"]
        });
        var provider = new CodexCliProvider(options, _promptLogger, _executor);
        var context = CreateContext(null, "Explain the architecture of this solution");

        var args = provider.BuildArguments(context);

        Assert.DoesNotContain(CliProviderBase.DetachedExecutionInstruction, args);
        Assert.Contains("\"Explain the architecture of this solution\"", args);
    }

    [Fact]
    public void CodexCliProvider_BuildArguments_DoesNotDuplicateIfAlreadyPresent()
    {
        var options = Options.Create(new CliExecutionOptions
        {
            Headless = true,
            DetachedExecutionTriggerWords = ["run", "start"]
        });
        var provider = new CodexCliProvider(options, _promptLogger, _executor);
        var promptWithInstruction = $"{CliProviderBase.DetachedExecutionInstruction} run the app";
        var context = CreateContext(null, promptWithInstruction);

        var args = provider.BuildArguments(context);

        var firstIndex = args.IndexOf(CliProviderBase.DetachedExecutionInstruction, StringComparison.Ordinal);
        var lastIndex = args.LastIndexOf(CliProviderBase.DetachedExecutionInstruction, StringComparison.Ordinal);
        Assert.NotEqual(-1, firstIndex);
        Assert.Equal(firstIndex, lastIndex);
    }

    [Theory]
    [InlineData("logged in as user@example.com", 0, true)]
    [InlineData("authenticated with Claude Code", 0, true)]
    [InlineData("not logged in. Please run claude login", 1, false)]
    [InlineData("error: unauthenticated", 1, false)]
    public async Task ClaudeCodeProvider_TestAsync_ReturnsExpectedResult(string output, int exitCode, bool expectedSuccess)
    {
        var originalKey = Environment.GetEnvironmentVariable("ANTHROPIC_API_KEY");
        try
        {
            Environment.SetEnvironmentVariable("ANTHROPIC_API_KEY", null);

            var executor = Substitute.For<IProcessExecutor>();
            executor.RunCommandAsync(
                Arg.Any<string>(),
                Arg.Any<string>(),
                Arg.Any<string?>(),
                Arg.Any<string?>(),
                Arg.Any<CancellationToken>()
            ).Returns(Task.FromResult(new ProcessCommandResult(exitCode, output, "")));

            var provider = new ClaudeCodeProvider(_options, _promptLogger, executor);
            var (success, _) = await InvokeRunTestCommandAsync(provider, "claude");

            Assert.Equal(expectedSuccess, success);
        }
        finally
        {
            Environment.SetEnvironmentVariable("ANTHROPIC_API_KEY", originalKey);
        }
    }

    [Fact]
    public async Task ClaudeCodeProvider_TestAsync_WhenApiKeySet_ReturnsSuccessWithoutRunningCli()
    {
        var originalKey = Environment.GetEnvironmentVariable("ANTHROPIC_API_KEY");
        try
        {
            Environment.SetEnvironmentVariable("ANTHROPIC_API_KEY", "sk-ant-test-key-123");

            var executor = Substitute.For<IProcessExecutor>();
            var provider = new ClaudeCodeProvider(_options, _promptLogger, executor);
            var (success, errorMessage) = await InvokeRunTestCommandAsync(provider, "claude");

            Assert.True(success);
            Assert.Null(errorMessage);
            _ = executor.DidNotReceiveWithAnyArgs().RunCommandAsync(default!, default!, default!, default!, default!);
        }
        finally
        {
            Environment.SetEnvironmentVariable("ANTHROPIC_API_KEY", originalKey);
        }
    }

    [Fact]
    public async Task ClaudeCodeProvider_TestAsync_WhenThrows_ReturnsFailure()
    {
        var originalKey = Environment.GetEnvironmentVariable("ANTHROPIC_API_KEY");
        try
        {
            Environment.SetEnvironmentVariable("ANTHROPIC_API_KEY", null);

            var executor = Substitute.For<IProcessExecutor>();
            executor.RunCommandAsync(
                Arg.Any<string>(),
                Arg.Any<string>(),
                Arg.Any<string?>(),
                Arg.Any<string?>(),
                Arg.Any<CancellationToken>()
            ).Returns<Task<ProcessCommandResult>>(_ => throw new InvalidOperationException("Executable missing"));

            var provider = new ClaudeCodeProvider(_options, _promptLogger, executor);
            var (success, errorMessage) = await InvokeRunTestCommandAsync(provider, "claude");

            Assert.False(success);
            Assert.Contains("Executable missing", errorMessage);
        }
        finally
        {
            Environment.SetEnvironmentVariable("ANTHROPIC_API_KEY", originalKey);
        }
    }

    [Fact]
    public async Task ClaudeCodeProvider_Capabilities_And_SupportedEfforts_ReturnsExpectedDefaults()
    {
        var executor = Substitute.For<IProcessExecutor>();
        var provider = new ClaudeCodeProvider(_options, _promptLogger, executor);

        Assert.True(provider.Capabilities.HasFlag(ProviderCapabilities.ModelSelection));
        Assert.True(provider.Capabilities.HasFlag(ProviderCapabilities.Skills));

        // When executor returns empty/error, GetSupportedEffortsAsync returns DefaultEfforts
        executor.RunCommandAsync(
            Arg.Any<string>(),
            Arg.Is<string>(s => s.Contains("config get effort")),
            Arg.Any<string?>(),
            Arg.Any<string?>(),
            Arg.Any<CancellationToken>()
        ).Returns(Task.FromResult(new ProcessCommandResult(1, "", "unknown command")));

        var efforts = await provider.GetSupportedEffortsAsync();
        Assert.Contains("low", efforts);
        Assert.Contains("medium", efforts);
        Assert.Contains("high", efforts);
        Assert.Contains("max", efforts);
    }

    [Fact]
    public void ClaudeCodeProvider_ParseEffortOutput_HandlesInvalidInputGracefully()
    {
        var empty = ClaudeCodeProvider.ParseEffortOutput("");
        Assert.Empty(empty);

        var nonMatching = ClaudeCodeProvider.ParseEffortOutput("Available efforts: [low, medium, high, max]");
        Assert.Empty(nonMatching);

        var valid = ClaudeCodeProvider.ParseEffortOutput("Usage: /effort <low|medium|high|max>");
        Assert.Equal(4, valid.Count);
        Assert.Contains("low", valid);
        Assert.Contains("max", valid);
    }

    [Fact]
    public async Task CodexCliProvider_ProcessBufferAsync_And_BuildArguments_HandleAllEventTypes()
    {
        var provider = new CodexCliProvider(_options, _promptLogger, _executor);
        var chunks = new List<string>();
        string? capturedSession = null;

        var ctx = new ProviderExecutionContext(
            Guid.NewGuid(),
            Guid.NewGuid(),
            "C:\\test\\ws",
            "Run server",
            "o4-mini",
            "thread-1",
            [],
            c => { chunks.Add(c); return Task.CompletedTask; },
            (_, _) => Task.FromResult(true),
            CancellationToken.None,
            s => { capturedSession = s; return Task.CompletedTask; },
            "high");

        var resumeArgs = provider.BuildArguments(ctx);
        Assert.Contains("exec resume thread-1", resumeArgs);
        Assert.Contains("-c model_reasoning_effort=high", resumeArgs);

        var longOutput = new string('x', 3100);
        var sb = new StringBuilder();
        _ = sb.AppendLine("not json");
        _ = sb.AppendLine("{\"no_type\":1}");
        _ = sb.AppendLine("{\"type\":\"thread.started\",\"thread_id\":\"tid-42\"}");
        _ = sb.AppendLine("{\"type\":\"item.started\",\"item\":{\"type\":\"command_execution\",\"command\":\"dir\"}}");
        _ = sb.AppendLine("{\"type\":\"item.completed\",\"item\":{\"type\":\"agent_message\",\"text\":\"Hello\"}}");
        _ = sb.AppendLine("{\"type\":\"item.completed\",\"item\":{\"type\":\"command_execution\",\"aggregated_output\":\"" + longOutput + "\"}}");
        _ = sb.AppendLine("{\"type\":\"turn.failed\",\"error\":{\"message\":\"{\\\"error\\\":{\\\"message\\\":\\\"Quota limit\\\"}}\"}}");
        _ = sb.Append("{\"type\":\"error\",\"message\":\"Fatal failure\"}");

        var isFirst = true;
        await CodexCliProvider.ProcessBufferAsync(sb, ctx, v => isFirst = v, isFirst, isFinal: false);
        Assert.NotEmpty(sb.ToString());

        await CodexCliProvider.ProcessBufferAsync(sb, ctx, v => isFirst = v, isFirst, isFinal: true);
        Assert.Equal(0, sb.Length);
        Assert.Equal("tid-42", capturedSession);
        Assert.Contains(chunks, c => c.Contains("Running command:"));
        Assert.Contains(chunks, c => c.Contains("Hello"));
        Assert.Contains(chunks, c => c.Contains("...(truncated)"));
        Assert.Contains(chunks, c => c.Contains("Quota limit"));
        Assert.Contains(chunks, c => c.Contains("Fatal failure"));

        Assert.Null(await provider.StartSessionAsync(Guid.NewGuid(), "C:\\ws", null));

        Assert.Empty(CodexCliProvider.ParseModelsJson(""));
        Assert.Empty(CodexCliProvider.ParseModelsJson("not-json"));
        Assert.Empty(CodexCliProvider.ParseModelsJson("{}"));

        var parsedModels = CodexCliProvider.ParseModelsJson("""
            prefix noise
            {
              "models": [
                {"slug": ""},
                {"slug": "gpt-5", "display_name": "GPT-5", "description": "Flagship", "context_window": 200000, "visibility": "public"},
                {"slug": "hidden-m", "visibility": "hidden"}
              ]
            }
            """);
        Assert.Equal(2, parsedModels.Count);
        Assert.True(parsedModels[0].IsDefault);
        Assert.True(parsedModels[0].IsDisplayed);
        Assert.Equal(200000, parsedModels[0].ContextWindow);
        Assert.False(parsedModels[1].IsDisplayed);
    }

    [Theory]
    [InlineData("antigravity")]
    [InlineData("claude-code")]
    public void AntigravityAndClaudeCodeProviders_BuildArguments_WithTriggerWord_InjectsDetachedExecutionInstruction(string providerId)
    {
        var options = Options.Create(new CliExecutionOptions
        {
            Headless = true,
            DetachedExecutionTriggerWords = ["run", "start"]
        });
        CliProviderBase provider = providerId == "antigravity"
            ? new AntigravityProvider(options, _promptLogger, _executor)
            : new ClaudeCodeProvider(options, _promptLogger, _executor);
        var context = CreateContext(null, "Please run the calculator service");

        var args = provider.BuildArguments(context);

        Assert.Contains(CliProviderBase.DetachedExecutionInstruction, args);
        Assert.Contains("Win32_Process", args);
        Assert.Contains("Please run the calculator service", args);
    }

    [Theory]
    [InlineData("antigravity")]
    [InlineData("claude-code")]
    public void AntigravityAndClaudeCodeProviders_BuildArguments_WithoutTriggerWord_DoesNotInjectInstruction(string providerId)
    {
        var options = Options.Create(new CliExecutionOptions
        {
            Headless = true,
            DetachedExecutionTriggerWords = ["run", "start"]
        });
        CliProviderBase provider = providerId == "antigravity"
            ? new AntigravityProvider(options, _promptLogger, _executor)
            : new ClaudeCodeProvider(options, _promptLogger, _executor);
        var context = CreateContext(null, "Explain the architecture of this solution");

        var args = provider.BuildArguments(context);

        Assert.DoesNotContain(CliProviderBase.DetachedExecutionInstruction, args);
        Assert.Contains("-p \"Explain the architecture of this solution\"", args);
    }

    [Theory]
    [InlineData("antigravity")]
    [InlineData("claude-code")]
    public void AntigravityAndClaudeCodeProviders_BuildArguments_DoesNotDuplicateIfAlreadyPresent(string providerId)
    {
        var options = Options.Create(new CliExecutionOptions
        {
            Headless = true,
            DetachedExecutionTriggerWords = ["run", "start"]
        });
        CliProviderBase provider = providerId == "antigravity"
            ? new AntigravityProvider(options, _promptLogger, _executor)
            : new ClaudeCodeProvider(options, _promptLogger, _executor);
        var context = CreateContext(null, $"{CliProviderBase.DetachedExecutionInstruction} run the app");

        var args = provider.BuildArguments(context);

        var firstIndex = args.IndexOf(CliProviderBase.DetachedExecutionInstruction, StringComparison.Ordinal);
        var lastIndex = args.LastIndexOf(CliProviderBase.DetachedExecutionInstruction, StringComparison.Ordinal);
        Assert.NotEqual(-1, firstIndex);
        Assert.Equal(firstIndex, lastIndex);
    }

    [Fact]
    public void AntigravityProvider_BuildArguments_UsesProviderSpecificTriggerWordOverride()
    {
        var globalOpts = Options.Create(new CliExecutionOptions { DetachedExecutionTriggerWords = ["run"] });
        var providerOpts = Options.Create(new ProvidersOptions
        {
            ["antigravity"] = new ProviderSettingsOptions { DetachedExecutionTriggerWords = ["boot"] }
        });
        var provider = new AntigravityProvider(globalOpts, _promptLogger, _executor, providerOpts);
        var context = CreateContext(null, "Please boot the backend API");

        var args = provider.BuildArguments(context);

        Assert.Contains(CliProviderBase.DetachedExecutionInstruction, args);
    }

    [Fact]
    public void ClaudeCodeProvider_BuildArguments_WithTriggerWord_UsesAppendSystemPromptAndPreservesUserPrompt()
    {
        // Arrange
        var options = Options.Create(new CliExecutionOptions
        {
            Headless = true,
            DetachedExecutionTriggerWords = ["run", "start"]
        });
        var provider = new ClaudeCodeProvider(options, _promptLogger, _executor);
        var context = CreateContext(null, "Please run the calculator service");

        // Act
        var args = provider.BuildArguments(context);

        // Assert
        Assert.Contains($"--append-system-prompt \"{CliProviderBase.DetachedExecutionInstruction}\"", args);
        Assert.Contains("-p \"Please run the calculator service\"", args);
    }

    [Fact]
    public void ClaudeCodeProvider_BuildArguments_WithoutTriggerWord_OmitsAppendSystemPrompt()
    {
        // Arrange
        var options = Options.Create(new CliExecutionOptions
        {
            Headless = true,
            DetachedExecutionTriggerWords = ["run", "start"]
        });
        var provider = new ClaudeCodeProvider(options, _promptLogger, _executor);
        var context = CreateContext(null, "Explain the architecture of this solution");

        // Act
        var args = provider.BuildArguments(context);

        // Assert
        Assert.DoesNotContain("--append-system-prompt", args);
        Assert.Contains("-p \"Explain the architecture of this solution\"", args);
    }

    [Fact]
    public void ClaudeCodeProvider_BuildArguments_UsesProviderSpecificTriggerWordOverride()
    {
        // Arrange
        var globalOpts = Options.Create(new CliExecutionOptions { DetachedExecutionTriggerWords = ["run"] });
        var providerOpts = Options.Create(new ProvidersOptions
        {
            ["claude"] = new ProviderSettingsOptions { DetachedExecutionTriggerWords = ["boot"] }
        });
        var provider = new ClaudeCodeProvider(globalOpts, _promptLogger, _executor, providerOpts);
        var context = CreateContext(null, "Please boot the backend API");

        // Act
        var args = provider.BuildArguments(context);

        // Assert
        Assert.Contains($"--append-system-prompt \"{CliProviderBase.DetachedExecutionInstruction}\"", args);
        Assert.Contains("-p \"Please boot the backend API\"", args);
    }

    [Fact]
    public void ClaudeCodeProvider_BuildExecutionContext_WithTriggerWord_AddsDisableBackgroundTasksEnvVar()
    {
        // Arrange
        var options = Options.Create(new CliExecutionOptions
        {
            Headless = true,
            DetachedExecutionTriggerWords = ["run", "start"]
        });
        var provider = new ClaudeCodeProvider(options, _promptLogger, _executor);
        var context = CreateContext(null, "Please run the calculator service");

        // Act
        var enriched = provider.BuildExecutionContext(context);

        // Assert
        Assert.NotNull(enriched.EnvironmentVariables);
        Assert.Equal("1", enriched.EnvironmentVariables!["CLAUDE_CODE_DISABLE_BACKGROUND_TASKS"]);
    }

    [Fact]
    public void ClaudeCodeProvider_BuildExecutionContext_WithoutTriggerWord_DoesNotInjectDisableBackgroundTasksEnvVar()
    {
        // Arrange
        var options = Options.Create(new CliExecutionOptions
        {
            Headless = true,
            DetachedExecutionTriggerWords = ["run", "start"]
        });
        var provider = new ClaudeCodeProvider(options, _promptLogger, _executor);
        var context = CreateContext(null, "Explain the architecture of this solution");

        // Act
        var enriched = provider.BuildExecutionContext(context);

        // Assert
        Assert.Null(enriched.EnvironmentVariables);
    }

    [Fact]
    public void ClaudeCodeProvider_BuildExecutionContext_MergesWithExistingContextEnvironmentVariables()
    {
        // Arrange
        var options = Options.Create(new CliExecutionOptions
        {
            Headless = true,
            DetachedExecutionTriggerWords = ["run"]
        });
        var provider = new ClaudeCodeProvider(options, _promptLogger, _executor);
        var existingEnv = new Dictionary<string, string>
        {
            ["CUSTOM_FLAG"] = "true",
            ["CLAUDE_CODE_DISABLE_BACKGROUND_TASKS"] = "0"
        };
        var context = CreateContext(null, "Run the service") with { EnvironmentVariables = existingEnv };

        // Act
        var enriched = provider.BuildExecutionContext(context);

        // Assert
        Assert.NotNull(enriched.EnvironmentVariables);
        Assert.Equal("true", enriched.EnvironmentVariables!["CUSTOM_FLAG"]);
        Assert.Equal("0", enriched.EnvironmentVariables["CLAUDE_CODE_DISABLE_BACKGROUND_TASKS"]);
    }
}

