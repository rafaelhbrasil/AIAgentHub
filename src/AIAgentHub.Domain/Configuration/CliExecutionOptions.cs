namespace AIAgentHub.Domain.Configuration;

public sealed class CliExecutionOptions
{
    public bool Headless { get; set; } = true;
    public string Shell { get; set; } = "PowerShell";
    public int HeadedAutoCloseDelaySeconds { get; set; } = 10;
    public int TimeoutMinutes { get; set; } = 10;
    public int AuthCheckTimeoutSeconds { get; set; }
    public int HeartbeatIntervalSeconds { get; set; } = 60;
    public bool AutoResumeOnTimeout { get; set; } = true;
    public int MaxAutoResumes { get; set; } = 2;
    public List<string> DetachedExecutionTriggerWords { get; set; } = []; //default is never trigger by keyword

    /// <summary>
    /// Validates and returns the configured authentication check timeout.
    /// </summary>
    public TimeSpan GetAuthCheckTimeout()
    {
        if (AuthCheckTimeoutSeconds <= 0)
        {
            throw new InvalidOperationException(
                "AgentHub:CliExecution:AuthCheckTimeoutSeconds must be configured in appsettings.json with a positive value.");
        }

        return TimeSpan.FromSeconds(AuthCheckTimeoutSeconds);
    }
}
