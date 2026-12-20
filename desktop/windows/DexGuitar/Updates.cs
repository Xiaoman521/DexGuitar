using System.Diagnostics;
using System.Net.Http;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace DexGuitar;

internal sealed class WinRelease
{
    private const string InstallerName = "DexGuitar-Windows-x64-Setup.exe";
    private static readonly Uri Endpoint = new("https://api.github.com/repos/Xiaoman521/DexGuitar/releases/latest");
    private static readonly HttpClient Http = CreateClient();

    [JsonPropertyName("tag_name")] public string TagName { get; init; } = string.Empty;
    [JsonPropertyName("draft")] public bool Draft { get; init; }
    [JsonPropertyName("prerelease")] public bool Prerelease { get; init; }
    [JsonPropertyName("body")] public string? Body { get; init; }
    [JsonPropertyName("assets")] public List<Asset> Assets { get; init; } = new();

    internal sealed class Asset
    {
        [JsonPropertyName("name")] public string Name { get; init; } = string.Empty;
        [JsonPropertyName("state")] public string State { get; init; } = string.Empty;
        [JsonPropertyName("browser_download_url")] public string BrowserDownloadUrl { get; init; } = string.Empty;
        [JsonPropertyName("size")] public long Size { get; init; }
    }

    internal sealed record UpdateInfo(string Version, Uri DownloadUrl, string Notes);

    private static HttpClient CreateClient()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd("DexGuitar-Win");
        client.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
        return client;
    }

    public static string InstalledVersion()
    {
        var info = typeof(WinRelease).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;
        if (!string.IsNullOrWhiteSpace(info))
        {
            var plus = info.IndexOf('+');
            return plus > 0 ? info[..plus] : info;
        }
        var v = typeof(WinRelease).Assembly.GetName().Version;
        return v is null ? "0.0.0" : $"{v.Major}.{v.Minor}.{Math.Max(0, v.Build)}";
    }

    public static async Task<WinRelease> FetchLatestAsync(CancellationToken ct = default)
    {
        using var resp = await Http.GetAsync(Endpoint, ct).ConfigureAwait(false);
        resp.EnsureSuccessStatusCode();
        var json = await resp.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
        return JsonSerializer.Deserialize<WinRelease>(json)
            ?? throw new InvalidOperationException("Empty release response");
    }

    private static int[] ParseComponents(string version)
    {
        var parts = version.Split('.');
        if (parts.Length != 3) throw new FormatException("Invalid version: " + version);
        var nums = new int[3];
        for (int i = 0; i < 3; i++)
        {
            if (!int.TryParse(parts[i], out var val) || val < 0 || val.ToString() != parts[i])
                throw new FormatException("Invalid version: " + version);
            nums[i] = val;
        }
        return nums;
    }

    private static bool IsOlder(int[] a, int[] b)
    {
        for (int i = 0; i < 3; i++)
        {
            if (a[i] != b[i]) return a[i] < b[i];
        }
        return false;
    }

    public UpdateInfo? CheckUpdate(string installed, string? skipped, bool chinese)
    {
        if (Draft || Prerelease) throw new InvalidOperationException("Unsupported release state");
        var version = TagName.StartsWith('v') ? TagName[1..] : TagName;
        var comparable = version.Count(c => c == '.') == 1 ? version + ".0" : version;
        if (!IsOlder(ParseComponents(installed), ParseComponents(comparable)) || skipped == version)
            return null;

        var expected = $"https://github.com/Xiaoman521/DexGuitar/releases/download/{TagName}/{InstallerName}";
        if (!Uri.TryCreate(expected, UriKind.Absolute, out var uri))
            throw new InvalidOperationException("Invalid download URL");

        var hasAsset = Assets.Any(a =>
            a.Name == InstallerName &&
            a.State == "uploaded" &&
            a.Size > 0 &&
            a.BrowserDownloadUrl == expected);
        if (!hasAsset) throw new InvalidOperationException("Installer asset unavailable");

        var lines = (Body ?? string.Empty)
            .Split(new[] { "\r\n", "\n" }, StringSplitOptions.RemoveEmptyEntries)
            .Where(l => !l.StartsWith('#') && ContainsCjk(l) == chinese)
            .ToList();

        var bullets = lines.Where(l => l.StartsWith("- ") || l.StartsWith("* ")).ToList();
        var picked = (bullets.Count == 0 ? lines.Take(1) : bullets.Take(3)).Select(line =>
        {
            var text = bullets.Count == 0 ? line : line[2..];
            text = Regex.Replace(text, @"\*\*([^*]+)\*\*", "$1");
            text = Regex.Replace(text, @"\[([^\]]+)\]\([^)]+\)", "$1");
            text = text.Trim();
            if (text.Length > 110) text = text[..109] + "…";
            return "• " + text;
        });

        return new UpdateInfo(version, uri, string.Join("\n", picked));
    }

    private static bool ContainsCjk(string text)
    {
        foreach (var ch in text)
        {
            if (ch >= 0x4E00 && ch <= 0x9FFF) return true;
        }
        return false;
    }

    public static void OpenUrl(Uri uri)
    {
        Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
    }
}
