using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text.Json;
using System.Text.Json.Serialization;
using AIAgentHub.Application.Conversations;
using AIAgentHub.Application.Providers;
using AIAgentHub.Application.Workspaces;
using AIAgentHub.Domain.Conversations;
using AIAgentHub.Domain.Providers;
using AIAgentHub.Domain.Workspaces;
using Microsoft.Extensions.DependencyInjection;

namespace AgentHub.IntegrationTests.Web.Chat;

[Trait("Category", "LiveProvider")]
public sealed class LiveProviderChatIntegrationTests : IClassFixture<LiveProviderWebApplicationFactory>
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true,
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly LiveProviderWebApplicationFactory _factory;

    public LiveProviderChatIntegrationTests(LiveProviderWebApplicationFactory factory)
    {
        _factory = factory;
        _factory.InitializeDatabaseAndAdminAsync().GetAwaiter().GetResult();
    }

    [SkippableTheory]
    [InlineData("antigravity")]
    [InlineData("claude")]
    [InlineData("codex")]
    [InlineData("gemini")]
    [InlineData("opencode")]
    [InlineData("copilot")]
    public async Task LiveProvider_TwoTurnMemoryRecall_MaintainsSessionContinuity(string providerId)
    {
        // 1. Verify Provider Availability & Dynamic Skip if not installed or unauthenticated
        var provider = await CheckProviderAvailabilityOrSkipAsync(providerId);

        var client = await SetupAndAuthenticateClientAsync();

        // 2. Setup Workspace
        var tempFolder = Path.Combine(Path.GetTempPath(), $"AgentHubLiveWS_{providerId}_" + Guid.NewGuid().ToString("N"));
        _ = Directory.CreateDirectory(tempFolder);

        var conversationId = Guid.Empty;

        try
        {
            var wsPayload = new CreateWorkspaceRequest(
                Name: $"Live WS {providerId}",
                Path: tempFolder,
                Origin: WorkspaceOrigin.Server,
                DefaultProviderId: providerId,
                DefaultModelId: "default"
            );
            var wsRes = await client.PostAsJsonAsync("/api/v1/workspaces", wsPayload, JsonOpts);
            Assert.Equal(HttpStatusCode.Created, wsRes.StatusCode);
            var workspace = await wsRes.Content.ReadFromJsonAsync<WorkspaceDto>(JsonOpts);
            Assert.NotNull(workspace);

            // 3. Create Conversation
            var convPayload = new CreateConversationRequest(
                WorkspaceId: workspace.Id,
                Title: $"Live Memory Test {providerId}",
                ProviderId: providerId,
                ModelId: "default"
            );
            var convRes = await client.PostAsJsonAsync("/api/v1/conversations", convPayload, JsonOpts);
            Assert.Equal(HttpStatusCode.Created, convRes.StatusCode);
            var conversation = await convRes.Content.ReadFromJsonAsync<ConversationDto>(JsonOpts);
            Assert.NotNull(conversation);
            conversationId = conversation.Id;

            // Generate a random 6-digit secret number
            var secret = Random.Shared.Next(100000, 999999);

            // 4. Turn 1 (Memory Seed Prompt)
            var prompt1 = $"Remember the number {secret}. Reply with just the word 'ACKNOWLEDGED'.";
            var prompt1Res = await client.PostAsJsonAsync($"/api/v1/conversations/{conversation.Id}/prompt", new { prompt = prompt1 });
            Assert.True(prompt1Res.StatusCode is HttpStatusCode.Accepted or HttpStatusCode.OK);

            // Wait for Turn 1 to complete (watchdog timeout: 60s for live LLM)
            var state1 = await WaitForMessagesWithWatchdogAsync(client, provider, conversation.Id, minimumMessageCount: 2, timeout: TimeSpan.FromSeconds(60));
            if (state1 == null || state1.Messages.Count < 2)
            {
                Skip.If(true, $"Provider '{providerId}' did not produce a response within the 60s timeout window (CLI execution timed out or hung).");
                return;
            }

            var turn1AssistantMsg = state1.Messages.FirstOrDefault(m => m.Role == MessageRole.Assistant);
            Assert.NotNull(turn1AssistantMsg);

            // Skip only on explicit billing/quota/unauthenticated responses; real execution errors must fail the test
            if (IsProviderBillingOrQuotaError(turn1AssistantMsg.Content))
            {
                Skip.If(true, $"Provider '{providerId}' returned a billing/quota error: {turn1AssistantMsg.Content}");
                return;
            }

            var session1 = turn1AssistantMsg.Metadata?.ProviderSessionId;

            // 5. Turn 2 (Recall Prompt)
            var prompt2 = "What was the number I asked you to remember in this session? Reply with only the number.";
            var prompt2Res = await client.PostAsJsonAsync($"/api/v1/conversations/{conversation.Id}/prompt", new { prompt = prompt2 });
            Assert.True(prompt2Res.StatusCode is HttpStatusCode.Accepted or HttpStatusCode.OK);

            // Wait for Turn 2 to complete (minimum 4 messages)
            var state2 = await WaitForMessagesWithWatchdogAsync(client, provider, conversation.Id, minimumMessageCount: 4, timeout: TimeSpan.FromSeconds(60));
            if (state2 == null || state2.Messages.Count < 4)
            {
                Skip.If(true, $"Provider '{providerId}' did not complete Turn 2 within the 60s timeout window.");
                return;
            }

            var turn2AssistantMsg = state2.Messages.LastOrDefault(m => m.Role == MessageRole.Assistant);
            Assert.NotNull(turn2AssistantMsg);

            // 6. Assert Session Continuity
            if (!string.IsNullOrEmpty(session1))
            {
                Assert.Equal(session1, turn2AssistantMsg.Metadata?.ProviderSessionId);
            }

            // 7. Assert Memory Retention (LLM recalled the exact number)
            Assert.Contains(secret.ToString(), turn2AssistantMsg.Content);
        }
        finally
        {
            if (conversationId != Guid.Empty)
            {
                try { await provider.AbortAsync(conversationId); } catch { }
            }

            if (Directory.Exists(tempFolder))
            {
                try { Directory.Delete(tempFolder, true); } catch { }
            }
        }
    }

    [SkippableTheory]
    [InlineData("opencode")]
    [InlineData("codex")]
    [InlineData("copilot")]
    [InlineData("claude")]
    public async Task LiveProvider_SwitchFromAntigravityToTargetProvider_RecallsContextAndMaintainsContinuity(string targetProviderId)
    {
        // 1. Verify Antigravity and target provider are available
        var antigravityProvider = await CheckProviderAvailabilityOrSkipAsync("antigravity");
        var targetProvider = await CheckProviderAvailabilityOrSkipAsync(targetProviderId);

        var client = await SetupAndAuthenticateClientAsync();

        var tempFolder = Path.Combine(Path.GetTempPath(), $"AgentHubLiveSwitch_{targetProviderId}_" + Guid.NewGuid().ToString("N"));
        _ = Directory.CreateDirectory(tempFolder);

        var conversationId = Guid.Empty;

        try
        {
            var wsPayload = new CreateWorkspaceRequest(
                Name: $"Live Switch WS {targetProviderId}",
                Path: tempFolder,
                Origin: WorkspaceOrigin.Server,
                DefaultProviderId: "antigravity",
                DefaultModelId: "default"
            );
            var wsRes = await client.PostAsJsonAsync("/api/v1/workspaces", wsPayload, JsonOpts);
            Assert.Equal(HttpStatusCode.Created, wsRes.StatusCode);
            var workspace = await wsRes.Content.ReadFromJsonAsync<WorkspaceDto>(JsonOpts);
            Assert.NotNull(workspace);

            var convPayload = new CreateConversationRequest(
                WorkspaceId: workspace.Id,
                Title: $"Live Switch Antigravity to {targetProviderId}",
                ProviderId: "antigravity",
                ModelId: "default"
            );
            var convRes = await client.PostAsJsonAsync("/api/v1/conversations", convPayload, JsonOpts);
            Assert.Equal(HttpStatusCode.Created, convRes.StatusCode);
            var conversation = await convRes.Content.ReadFromJsonAsync<ConversationDto>(JsonOpts);
            Assert.NotNull(conversation);
            conversationId = conversation.Id;

            var secret = Random.Shared.Next(100000, 999999);

            // Turn 1 (Antigravity)
            var prompt1 = $"Remember the number {secret}. Reply with just the word 'ACKNOWLEDGED'.";
            var prompt1Res = await client.PostAsJsonAsync($"/api/v1/conversations/{conversation.Id}/prompt", new { prompt = prompt1 });
            Assert.True(prompt1Res.StatusCode is HttpStatusCode.Accepted or HttpStatusCode.OK);

            var state1 = await WaitForMessagesWithWatchdogAsync(client, antigravityProvider, conversation.Id, minimumMessageCount: 2, timeout: TimeSpan.FromSeconds(60));
            if (state1 == null || state1.Messages.Count < 2)
            {
                Skip.If(true, "Antigravity did not produce a response within the 60s timeout window.");
                return;
            }

            var turn1AssistantMsg = state1.Messages.FirstOrDefault(m => m.Role == MessageRole.Assistant);
            Assert.NotNull(turn1AssistantMsg);

            if (IsProviderBillingOrQuotaError(turn1AssistantMsg.Content))
            {
                Skip.If(true, $"Antigravity returned a billing/quota error: {turn1AssistantMsg.Content}");
                return;
            }

            // Switch provider to targetProviderId
            var switchPayload = new SwitchProviderRequest(
                TargetProviderId: targetProviderId,
                TargetModelId: "default",
                HistoryScope: "all",
                IncludeFileChanges: true
            );
            var switchRes = await client.PostAsJsonAsync($"/api/v1/conversations/{conversation.Id}/switch-provider", switchPayload, JsonOpts);
            Assert.Equal(HttpStatusCode.OK, switchRes.StatusCode);
            var switchResult = await switchRes.Content.ReadFromJsonAsync<SwitchProviderResult>(JsonOpts);
            Assert.NotNull(switchResult);
            Assert.Equal(targetProviderId, switchResult.ActiveProviderId);

            // Turn 2 (Target Provider): Recall the secret number
            var prompt2 = "Based on the prior conversation history above, what was the number I asked you to remember? Reply with only the number.";
            var prompt2Res = await client.PostAsJsonAsync($"/api/v1/conversations/{conversation.Id}/prompt", new { prompt = prompt2 });
            Assert.True(prompt2Res.StatusCode is HttpStatusCode.Accepted or HttpStatusCode.OK);

            var state2 = await WaitForMessagesWithWatchdogAsync(client, targetProvider, conversation.Id, minimumMessageCount: 4, timeout: TimeSpan.FromSeconds(60));
            if (state2 == null || state2.Messages.Count < 4)
            {
                Skip.If(true, $"Target provider '{targetProviderId}' did not complete Turn 2 within the 60s timeout window.");
                return;
            }

            var turn2AssistantMsg = state2.Messages.LastOrDefault(m => m.Role == MessageRole.Assistant);
            Assert.NotNull(turn2AssistantMsg);

            if (IsProviderBillingOrQuotaError(turn2AssistantMsg.Content))
            {
                Skip.If(true, $"Target provider '{targetProviderId}' returned a billing/quota error: {turn2AssistantMsg.Content}");
                return;
            }

            // Assert target provider recalled secret via context handoff
            Assert.Contains(secret.ToString(), turn2AssistantMsg.Content);
        }
        finally
        {
            if (conversationId != Guid.Empty)
            {
                try { await targetProvider.AbortAsync(conversationId); } catch { }
            }

            if (Directory.Exists(tempFolder))
            {
                try { Directory.Delete(tempFolder, true); } catch { }
            }
        }
    }

    [SkippableTheory]
    [InlineData("antigravity")]
    [InlineData("claude")]
    [InlineData("codex")]
    [InlineData("opencode")]
    [InlineData("copilot")]
    public async Task LiveProvider_DetachedExecution_AppSurvivesTurnCompletion(string providerId)
    {
        var provider = await CheckProviderAvailabilityOrSkipAsync(providerId);
        var client = await SetupAndAuthenticateClientAsync();

        var shortId = Guid.NewGuid().ToString("N")[..10];
        var probeName = $"DetachedProbe_{shortId}";
        var tempFolder = Path.Combine(Path.GetTempPath(), $"AgentHubLiveDetached_{providerId}_{shortId}");
        _ = Directory.CreateDirectory(tempFolder);

        var port = GetFreeLoopbackPort();
        var conversationId = Guid.Empty;

        try
        {
            await CreateAndBuildProbeWebAppAsync(tempFolder, probeName, shortId, port);

            var wsPayload = new CreateWorkspaceRequest(
                Name: $"Live Detached WS {providerId}",
                Path: tempFolder,
                Origin: WorkspaceOrigin.Server,
                DefaultProviderId: providerId,
                DefaultModelId: "default"
            );
            var wsRes = await client.PostAsJsonAsync("/api/v1/workspaces", wsPayload, JsonOpts);
            Assert.Equal(HttpStatusCode.Created, wsRes.StatusCode);
            var workspace = await wsRes.Content.ReadFromJsonAsync<WorkspaceDto>(JsonOpts);
            Assert.NotNull(workspace);

            var convPayload = new CreateConversationRequest(
                WorkspaceId: workspace.Id,
                Title: $"Live Detached Test {providerId}",
                ProviderId: providerId,
                ModelId: "default"
            );
            var convRes = await client.PostAsJsonAsync("/api/v1/conversations", convPayload, JsonOpts);
            Assert.Equal(HttpStatusCode.Created, convRes.StatusCode);
            var conversation = await convRes.Content.ReadFromJsonAsync<ConversationDto>(JsonOpts);
            Assert.NotNull(conversation);
            conversationId = conversation.Id;

            var prompt = $"Run this web app in the background via dotnet run --no-build so it stays listening on http://127.0.0.1:{port} after you finish.";
            var promptRes = await client.PostAsJsonAsync($"/api/v1/conversations/{conversation.Id}/prompt", new { prompt });
            Assert.True(promptRes.StatusCode is HttpStatusCode.Accepted or HttpStatusCode.OK);

            var state = await WaitForMessagesWithWatchdogAsync(
                client,
                provider,
                conversation.Id,
                minimumMessageCount: 2,
                timeout: TimeSpan.FromSeconds(90),
                waitForCompletion: true);

            if (state == null || state.Messages.Count < 2 || state.IsRunning)
            {
                Skip.If(true, $"Provider '{providerId}' did not complete the detached launch prompt within 90s.");
                return;
            }

            var assistantMsg = state.Messages.LastOrDefault(m => m.Role == MessageRole.Assistant);
            Assert.NotNull(assistantMsg);

            if (IsProviderBillingOrQuotaError(assistantMsg.Content))
            {
                Skip.If(true, $"Provider '{providerId}' returned a billing/quota error: {assistantMsg.Content}");
                return;
            }

            // Wait briefly after CLI process exit so any Job Object or daemon-cleanup termination would take effect
            await Task.Delay(2500);

            using var probeClient = new HttpClient { Timeout = TimeSpan.FromSeconds(5) };
            HttpResponseMessage? probeResponse = null;
            string? probeBody = null;
            for (var attempt = 0; attempt < 10; attempt++)
            {
                try
                {
                    probeResponse = await probeClient.GetAsync($"http://127.0.0.1:{port}/");
                    probeBody = await probeResponse.Content.ReadAsStringAsync();
                    if (probeResponse.IsSuccessStatusCode)
                    {
                        break;
                    }
                }
                catch
                {
                    // Kestrel may still be finishing cold startup immediately after detached spawn
                }
                await Task.Delay(500);
            }

            Assert.True(
                probeResponse != null,
                $"Detached probe app on port {port} was not reachable after '{providerId}' turn exited. Assistant response: {assistantMsg.Content}");
            Assert.Equal(HttpStatusCode.OK, probeResponse!.StatusCode);
            Assert.Contains($"detached-ok-{shortId}", probeBody);
        }
        finally
        {
            if (conversationId != Guid.Empty)
            {
                try { await provider.AbortAsync(conversationId); } catch { }
            }

            CleanupDetachedProbeProcesses(probeName, tempFolder);

            if (Directory.Exists(tempFolder))
            {
                try { Directory.Delete(tempFolder, true); } catch { }
            }
        }
    }

    private async Task<IProvider> CheckProviderAvailabilityOrSkipAsync(string providerId)
    {
        using var scope = _factory.Services.CreateScope();
        var providerManager = scope.ServiceProvider.GetRequiredService<IProviderManager>();
        var provider = providerManager.GetProvider(providerId);

        Skip.If(provider == null || !provider.IsInstalledFastCheck(), $"Provider '{providerId}' is not installed on this system.");

        var detection = await provider.DetectDetailedAsync();
        Skip.If(detection.Status != ProviderStatus.Ready, $"Provider '{providerId}' is not ready (Status: {detection.Status}, Message: {detection.Message}).");

        return provider;
    }

    private static bool IsProviderBillingOrQuotaError(string content)
    {
        return content.Contains("402 ", StringComparison.OrdinalIgnoreCase) ||
               content.Contains("usage credits", StringComparison.OrdinalIgnoreCase) ||
               content.Contains("ollama.com/plans", StringComparison.OrdinalIgnoreCase) ||
               content.Contains("quota", StringComparison.OrdinalIgnoreCase) ||
               content.Contains("rate limit", StringComparison.OrdinalIgnoreCase) ||
               content.Contains("not authenticated", StringComparison.OrdinalIgnoreCase);
    }

    private static async Task<ConversationDetailDto?> WaitForMessagesWithWatchdogAsync(
        HttpClient client,
        IProvider provider,
        Guid conversationId,
        int minimumMessageCount,
        TimeSpan timeout,
        bool waitForCompletion = false)
    {
        var sw = Stopwatch.StartNew();
        while (sw.Elapsed < timeout)
        {
            var res = await client.GetAsync($"/api/v1/conversations/{conversationId}");
            if (res.IsSuccessStatusCode)
            {
                var dto = await res.Content.ReadFromJsonAsync<ConversationDetailDto>(JsonOpts);
                if (dto != null && dto.Messages.Count >= minimumMessageCount && (!waitForCompletion || !dto.IsRunning))
                {
                    return dto;
                }
            }
            await Task.Delay(500);
        }

        // Timeout exceeded - trigger watchdog abort on running CLI process
        try
        {
            await provider.AbortAsync(conversationId);
        }
        catch { }

        await Task.Delay(1000);

        // Final attempt
        var finalRes = await client.GetAsync($"/api/v1/conversations/{conversationId}");
        return finalRes.IsSuccessStatusCode ? await finalRes.Content.ReadFromJsonAsync<ConversationDetailDto>(JsonOpts) : null;
    }

    private static int GetFreeLoopbackPort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }

    private static async Task CreateAndBuildProbeWebAppAsync(string workspacePath, string probeName, string shortId, int port)
    {
        var propsDir = Path.Combine(workspacePath, "Properties");
        _ = Directory.CreateDirectory(propsDir);

        var csproj = $"""
            <Project Sdk="Microsoft.NET.Sdk.Web">
              <PropertyGroup>
                <TargetFramework>net10.0</TargetFramework>
                <ImplicitUsings>enable</ImplicitUsings>
                <Nullable>enable</Nullable>
                <AssemblyName>{probeName}</AssemblyName>
              </PropertyGroup>
            </Project>
            """;

        var programCs = $$"""
            var builder = WebApplication.CreateBuilder(args);
            var app = builder.Build();
            app.MapGet("/", () => Results.Text("detached-ok-{{shortId}}"));
            app.Run();
            """;

        var launchSettings = $$"""
            {
              "profiles": {
                "http": {
                  "commandName": "Project",
                  "launchBrowser": false,
                  "applicationUrl": "http://127.0.0.1:{{port}}",
                  "environmentVariables": {
                    "ASPNETCORE_ENVIRONMENT": "Development"
                  }
                }
              }
            }
            """;

        await File.WriteAllTextAsync(Path.Combine(workspacePath, $"{probeName}.csproj"), csproj);
        await File.WriteAllTextAsync(Path.Combine(workspacePath, "Program.cs"), programCs);
        await File.WriteAllTextAsync(Path.Combine(propsDir, "launchSettings.json"), launchSettings);

        using var build = Process.Start(new ProcessStartInfo
        {
            FileName = "dotnet",
            Arguments = "build --nologo",
            WorkingDirectory = workspacePath,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true
        });
        if (build != null)
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(45));
            await build.WaitForExitAsync(cts.Token);
            if (build.ExitCode != 0)
            {
                var err = await build.StandardError.ReadToEndAsync();
                throw new InvalidOperationException($"Failed to build detached probe app: {err}");
            }
        }
    }

    private static void CleanupDetachedProbeProcesses(string probeName, string workspacePath)
    {
        foreach (var proc in Process.GetProcessesByName(probeName))
        {
            try
            {
                proc.Kill(entireProcessTree: true);
            }
            catch { }
            finally
            {
                proc.Dispose();
            }
        }

        try
        {
            if (OperatingSystem.IsWindows())
            {
                var folderName = Path.GetFileName(workspacePath).Replace("'", "''");
                using var ps = Process.Start(new ProcessStartInfo
                {
                    FileName = "powershell",
                    Arguments = $"-NoProfile -Command \"Get-CimInstance Win32_Process | Where-Object {{ $_.CommandLine -like '*{folderName}*' }} | ForEach-Object {{ Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }}\"",
                    UseShellExecute = false,
                    CreateNoWindow = true
                });
                ps?.WaitForExit(5000);
            }
            else
            {
                var folderName = Path.GetFileName(workspacePath);
                using var pkill = Process.Start(new ProcessStartInfo
                {
                    FileName = "pkill",
                    Arguments = $"-f \"{folderName}\"",
                    UseShellExecute = false,
                    CreateNoWindow = true
                });
                pkill?.WaitForExit(5000);
            }
        }
        catch { }
    }

    private async Task<HttpClient> SetupAndAuthenticateClientAsync()
    {
        var client = _factory.CreateClient();
        var loginRes = await client.PostAsJsonAsync("/api/v1/auth/login", new
        {
            username = "admin",
            password = "123456"
        });
        if (!loginRes.IsSuccessStatusCode)
        {
            _ = await client.PostAsJsonAsync("/api/v1/auth/setup/initialize", new
            {
                username = "admin",
                password = "123456",
                confirmPassword = "123456"
            });
            _ = await client.PostAsJsonAsync("/api/v1/auth/login", new
            {
                username = "admin",
                password = "123456"
            });
        }
        return client;
    }
}
