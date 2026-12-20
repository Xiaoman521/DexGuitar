using System.Diagnostics;
using System.Text.RegularExpressions;

namespace DexGuitar;

internal sealed class BrowserLogin
{
    public const string Scheme = "dexguitar-auth";
    private const string AuthPage = "https://dexguitar-b75da6e13d.firebaseapp.com/mac-login.html";

    private static readonly Regex KeyPattern = new(@"^B[a-zA-Z0-9_-]{86}$", RegexOptions.Compiled);
    private static readonly Regex SealedPattern = new(@"^[a-zA-Z0-9_-]+$", RegexOptions.Compiled);

    private readonly object _gate = new();
    private TaskCompletionSource<string>? _pending;

    public static Uri? StartUrl(string? provider, string? language, string? key)
    {
        if (provider is not ("google" or "github")) return null;
        if (language is not ("zh" or "en")) return null;
        if (string.IsNullOrEmpty(key) || key.Length != 87 || !KeyPattern.IsMatch(key)) return null;

        var builder = new UriBuilder(AuthPage)
        {
            Fragment = $"provider={provider}&language={language}&key={key}"
        };
        return builder.Uri;
    }

    public static string? ParseResponse(string rawUrl)
    {
        const string prefix = Scheme + "://complete/";
        if (!rawUrl.StartsWith(prefix, StringComparison.Ordinal)) return null;
        var text = rawUrl[prefix.Length..];
        if (text.Length < 124 || text.Length > 16384 || !SealedPattern.IsMatch(text)) return null;
        return text;
    }

    public async Task<string> SignInAsync(string? provider, string? language, string? key, CancellationToken ct)
    {
        var url = StartUrl(provider, language, key)
            ?? throw new InvalidOperationException("Invalid sign-in request");

        TaskCompletionSource<string> tcs;
        lock (_gate)
        {
            // Cancel any superseded sign-in attempt cleanly.
            _pending?.TrySetResult("cancelled");
            tcs = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
            _pending = tcs;
        }

        try
        {
            Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            lock (_gate)
            {
                if (ReferenceEquals(_pending, tcs)) _pending = null;
            }
            throw new InvalidOperationException("Cannot open the sign-in browser", ex);
        }

        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeoutCts.CancelAfter(TimeSpan.FromMinutes(10));
        using var reg = timeoutCts.Token.Register(() => tcs.TrySetResult("cancelled"));

        try
        {
            return await tcs.Task.ConfigureAwait(false);
        }
        finally
        {
            lock (_gate)
            {
                if (ReferenceEquals(_pending, tcs)) _pending = null;
            }
        }
    }

    public bool TryCompleteFromCallback(string rawUrl)
    {
        var sealedResult = ParseResponse(rawUrl);
        if (sealedResult is null) return false;
        lock (_gate)
        {
            if (_pending is null) return false;
            var ok = _pending.TrySetResult(sealedResult);
            _pending = null;
            return ok;
        }
    }

    public void CancelAll()
    {
        lock (_gate)
        {
            _pending?.TrySetResult("cancelled");
            _pending = null;
        }
    }
}
