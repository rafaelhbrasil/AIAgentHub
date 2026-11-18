using AIAgentHub.Domain.Providers;

namespace AIAgentHub.Application.Providers;

public interface IPromptLogger
{
    bool IsEnabled { get; }
    void LogPromptExecution(Guid conversationId, string providerId, string? modelId, string prompt, bool hasHandoffPreamble, int unsharedMessageCount);
    void LogPromptSent(string providerName, string modelName, string commandLine, int promptLength);
    void LogCommandResult(string providerName, string operation, string commandLine, int exitCode, string? output, string? error);
    void LogProviderStatus(string providerName, ProviderStatus status, string? message);
}
