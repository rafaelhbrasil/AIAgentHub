using System.Security.Cryptography;
using System.Text;

using AIAgentHub.Application.Skills;
using AIAgentHub.Domain.Skills;

namespace AIAgentHub.Infrastructure.Skills;

/// <summary>
/// Discovers <c>SKILL.md</c> skills installed in workspace-local and user-global agent skill directories.
/// </summary>
public sealed class LocalSkillDiscoveryService(string? userProfilePath = null) : ISkillDiscoveryService
{
    private readonly string _userProfilePath = userProfilePath ?? Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

    public Task<IReadOnlyList<Skill>> DiscoverSkillsAsync(string? workspacePath = null, CancellationToken cancellationToken = default)
    {
        var discovered = new Dictionary<string, Skill>(StringComparer.OrdinalIgnoreCase);

        foreach (var root in GetSearchRoots(workspacePath))
        {
            cancellationToken.ThrowIfCancellationRequested();
            ScanRootDirectory(root, discovered, cancellationToken);
        }

        var ordered = discovered.Values
            .OrderBy(s => s.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();

        return Task.FromResult<IReadOnlyList<Skill>>(ordered);
    }

    private List<string> GetSearchRoots(string? workspacePath)
    {
        var roots = new List<string>();

        if (!string.IsNullOrWhiteSpace(workspacePath) && Directory.Exists(workspacePath))
        {
            roots.Add(Path.Combine(workspacePath, ".agents", "skills"));
            roots.Add(Path.Combine(workspacePath, ".claude", "skills"));
            roots.Add(Path.Combine(workspacePath, ".gemini", "skills"));
            roots.Add(Path.Combine(workspacePath, ".github", "skills"));
        }

        if (!string.IsNullOrWhiteSpace(_userProfilePath))
        {
            roots.Add(Path.Combine(_userProfilePath, ".agents", "skills"));
            roots.Add(Path.Combine(_userProfilePath, ".gemini", "skills"));
            roots.Add(Path.Combine(_userProfilePath, ".gemini", "config", "skills"));
            roots.Add(Path.Combine(_userProfilePath, ".claude", "skills"));
            roots.Add(Path.Combine(_userProfilePath, ".codex", "skills"));
            roots.Add(Path.Combine(_userProfilePath, ".copilot", "skills"));
            roots.Add(Path.Combine(_userProfilePath, ".config", "opencode", "skills"));
        }

        return roots;
    }

    private static void ScanRootDirectory(string rootDir, Dictionary<string, Skill> discovered, CancellationToken cancellationToken)
    {
        if (!Directory.Exists(rootDir))
        {
            return;
        }

        string[] subDirectories;
        try
        {
            subDirectories = Directory.GetDirectories(rootDir);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return;
        }

        foreach (var skillDir in subDirectories)
        {
            cancellationToken.ThrowIfCancellationRequested();

            var skillFilePath = Path.Combine(skillDir, "SKILL.md");
            if (!File.Exists(skillFilePath))
            {
                continue;
            }

            var skill = TryParseSkillFile(skillDir, skillFilePath);
            if (skill is not null && !discovered.ContainsKey(skill.Name))
            {
                discovered[skill.Name] = skill;
            }
        }
    }

    private static Skill? TryParseSkillFile(string skillDir, string skillFilePath)
    {
        string rawContent;
        try
        {
            rawContent = File.ReadAllText(skillFilePath, Encoding.UTF8);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return null;
        }

        var (name, description, author) = ParseFrontmatterAndSummary(rawContent, Path.GetFileName(skillDir));
        if (string.IsNullOrWhiteSpace(name))
        {
            return null;
        }

        return new Skill
        {
            Id = CreateDeterministicId(name),
            Name = name,
            Description = description,
            Author = author,
            IsEnabled = true,
            FilePath = skillFilePath,
            Content = rawContent,
        };
    }

    private static (string Name, string Description, string? Author) ParseFrontmatterAndSummary(string content, string fallbackName)
    {
        var name = fallbackName.Trim();
        var description = string.Empty;
        string? author = null;

        var lines = content.Replace("\r\n", "\n", StringComparison.Ordinal).Split('\n');
        var bodyStartIndex = 0;

        if (lines.Length > 0 && lines[0].Trim() == "---")
        {
            for (var i = 1; i < lines.Length; i++)
            {
                var line = lines[i].Trim();
                if (line == "---")
                {
                    bodyStartIndex = i + 1;
                    break;
                }

                var colonIdx = line.IndexOf(':');
                if (colonIdx <= 0)
                {
                    continue;
                }

                var key = line[..colonIdx].Trim();
                var value = Unquote(line[(colonIdx + 1)..].Trim());
                if (string.Equals(key, "name", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(value))
                {
                    name = value;
                }
                else if (string.Equals(key, "description", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(value))
                {
                    description = value;
                }
                else if (string.Equals(key, "author", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(value))
                {
                    author = value;
                }
            }
        }

        if (string.IsNullOrWhiteSpace(description))
        {
            for (var i = bodyStartIndex; i < lines.Length; i++)
            {
                var trimmed = lines[i].Trim();
                if (!string.IsNullOrEmpty(trimmed) && !trimmed.StartsWith('#'))
                {
                    description = trimmed;
                    break;
                }
            }
        }

        return (name, description, author);
    }

    private static string Unquote(string value)
    {
        if (value.Length >= 2 &&
            ((value.StartsWith('"') && value.EndsWith('"')) || (value.StartsWith('\'') && value.EndsWith('\''))))
        {
            return value[1..^1].Replace("\\\"", "\"", StringComparison.Ordinal).Trim();
        }

        return value;
    }

    private static Guid CreateDeterministicId(string name)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes($"skill:{name.Trim().ToLowerInvariant()}"));
        return new Guid(hash.AsSpan(0, 16));
    }
}
