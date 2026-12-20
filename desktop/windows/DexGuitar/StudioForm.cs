using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DexGuitar;

internal sealed class StudioForm : Form
{
    private const int DwmwaUseImmersiveDarkMode = 20;
    private static readonly Regex SavedKeyPattern = new(@"^dexguitar-saved:[a-zA-Z0-9_-]{1,128}$", RegexOptions.Compiled);
    private static readonly Regex SavedIdPattern = new(@"^[a-zA-Z0-9-]{1,40}$", RegexOptions.Compiled);

    private readonly Panel _webViewHost;
    private readonly WebView2 _webView;
    private readonly ToolStripMenuItem _appMenu;
    private readonly ToolStripMenuItem _aboutItem;
    private readonly ToolStripMenuItem _updateItem;
    private readonly ToolStripMenuItem _quitItem;
    private readonly BrowserLogin _login = new();
    private readonly CancellationTokenSource _shutdown = new();
    private readonly string _appDir;
    private readonly string _dataDir;
    private readonly string _prefsPath;

    private Process? _worker;
    private Uri? _origin;
    private bool _stopping;
    private bool _checkingUpdates;
    private Dictionary<string, string> _prefs = new();

    [DllImport("dwmapi.dll", PreserveSig = true)]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    public StudioForm()
    {
        _appDir = AppContext.BaseDirectory;
        _dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DexGuitar");
        Directory.CreateDirectory(_dataDir);
        _prefsPath = Path.Combine(_dataDir, "preferences.json");
        _prefs = LoadPreferences();

        Text = "DexGuitar";
        AutoScaleMode = AutoScaleMode.Dpi;
        BackColor = Color.FromArgb(16, 19, 17);
        ForeColor = Color.FromArgb(243, 246, 244);
        MinimumSize = new Size(840, 620);

        var area = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1400, 910);
        Width = Math.Min(1520, Math.Max(900, area.Width - 36));
        Height = Math.Min(960, Math.Max(660, area.Height - 55));
        StartPosition = FormStartPosition.CenterScreen;

        try
        {
            var iconPath = Path.Combine(_appDir, "DexGuitar.ico");
            if (File.Exists(iconPath)) Icon = new Icon(iconPath);
            else Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        }
        catch { }

        var menuStrip = new MenuStrip
        {
            BackColor = Color.FromArgb(18, 22, 20),
            ForeColor = Color.FromArgb(224, 234, 226),
            Renderer = new DarkMenuRenderer()
        };
        _appMenu = new ToolStripMenuItem("DexGuitar");
        _aboutItem = new ToolStripMenuItem("About DexGuitar", null, (_, _) => ShowAbout());
        _updateItem = new ToolStripMenuItem("Check for Updates…", null, async (_, _) => await CheckUpdatesAsync(true));
        _quitItem = new ToolStripMenuItem("Quit DexGuitar", null, (_, _) => Close());
        _appMenu.DropDownItems.Add(_aboutItem);
        _appMenu.DropDownItems.Add(_updateItem);
        _appMenu.DropDownItems.Add(new ToolStripSeparator());
        _appMenu.DropDownItems.Add(_quitItem);
        menuStrip.Items.Add(_appMenu);
        MainMenuStrip = menuStrip;

        _webView = new WebView2
        {
            Dock = DockStyle.Fill,
            Margin = Padding.Empty,
            DefaultBackgroundColor = Color.FromArgb(16, 19, 17)
        };
        _webViewHost = new Panel
        {
            Dock = DockStyle.Fill,
            Margin = Padding.Empty,
            Padding = Padding.Empty,
            BackColor = Color.FromArgb(16, 19, 17)
        };
        _webViewHost.Controls.Add(_webView);

        Controls.Add(_webViewHost);
        Controls.Add(menuStrip);
        RefreshMenuLabels();

        Load += async (_, _) => await InitializeAsync();
        DpiChanged += (_, _) => SyncWebViewLayout();
        SizeChanged += (_, _) => SyncWebViewLayout();
        ResizeEnd += (_, _) => SyncWebViewLayout();
        FormClosing += (_, _) => Shutdown();
    }

    private void SyncWebViewLayout()
    {
        if (IsDisposed) return;
        PerformLayout();
        _webViewHost.PerformLayout();
        _webView.Invalidate();
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        try
        {
            int dark = 1;
            _ = DwmSetWindowAttribute(Handle, DwmwaUseImmersiveDarkMode, ref dark, sizeof(int));
        }
        catch { }
    }

    private bool IsChinese
    {
        get
        {
            if (_prefs.TryGetValue("dexguitar-language", out var lang))
                return lang.StartsWith("zh", StringComparison.OrdinalIgnoreCase);
            return CultureInfo.CurrentUICulture.Name.StartsWith("zh", StringComparison.OrdinalIgnoreCase);
        }
    }

    private void RefreshMenuLabels()
    {
        if (InvokeRequired)
        {
            BeginInvoke(RefreshMenuLabels);
            return;
        }
        var zh = IsChinese;
        _aboutItem.Text = zh ? "关于 DexGuitar" : "About DexGuitar";
        _updateItem.Text = _checkingUpdates
            ? (zh ? "正在检查更新…" : "Checking for Updates…")
            : (zh ? "检查更新…" : "Check for Updates…");
        _quitItem.Text = zh ? "退出 DexGuitar" : "Quit DexGuitar";
    }

    private void ShowAbout()
    {
        var ver = WinRelease.InstalledVersion();
        var msg = IsChinese
            ? $"DexGuitar v{ver}\nWindows 64-bit 桌面版\n\n从演奏视频生成 3D 双手吉他教程。"
            : $"DexGuitar v{ver}\nWindows 64-bit Desktop\n\nInteractive 3D guitar tutorials from performance videos.";
        MessageBox.Show(this, msg, "DexGuitar", MessageBoxButtons.OK, MessageBoxIcon.Information);
    }

    private async Task InitializeAsync()
    {
        StartPipeServer();

        try
        {
            var userDataFolder = Path.Combine(_dataDir, "WebView2");
            var env = await CoreWebView2Environment.CreateAsync(null, userDataFolder);
            await _webView.EnsureCoreWebView2Async(env);
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                this,
                IsChinese
                    ? "无法初始化 Microsoft Edge WebView2 运行时，请先安装 Microsoft Edge WebView2 后重试。\n\n" + ex.Message
                    : "Failed to initialize Microsoft Edge WebView2 Runtime. Please install WebView2 and try again.\n\n" + ex.Message,
                "DexGuitar",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
            Close();
            return;
        }

        var core = _webView.CoreWebView2;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreDefaultContextMenusEnabled = true;
        core.Settings.IsBuiltInErrorPageEnabled = false;
        core.NavigationStarting += OnNavigationStarting;
        core.NewWindowRequested += OnNewWindowRequested;
        core.WebMessageReceived += OnWebMessageReceived;

        _webView.NavigateToString(
            "<body style='margin:0;height:100vh;background:#101311;color:#bef878;font:600 24px \"Segoe UI\",sans-serif;display:grid;place-items:center'>DexGuitar　·　Starting Studio…</body>");

        var url = await StartWorkerAsync();
        if (url is null)
        {
            ShowStartFailure();
            return;
        }

        _origin = url;
        await InjectDesktopBridgeAsync(url);
        core.Navigate(url.AbsoluteUri);

        _ = CheckUpdatesAsync(false);
    }

    private async Task InjectDesktopBridgeAsync(Uri origin)
    {
        var prefsJson = JsonSerializer.Serialize(_prefs);
        var originJson = JsonSerializer.Serialize(origin.GetLeftPart(UriPartial.Authority));
        var script = $$"""
(() => {
  const allowedOrigin = {{originJson}};
  if (location.origin === allowedOrigin && location.pathname === '/') {
    try {
      const saved = {{prefsJson}};
      for (const [k, v] of Object.entries(saved)) {
        if (k !== 'skippedWinVersion') localStorage.setItem(k, v);
      }
    } catch {}
  }
  const pending = new Map();
  let seq = 1;
  window.__dexWinReply = (id, ok, value, error) => {
    const item = pending.get(id);
    if (!item) return;
    pending.delete(id);
    if (ok) item.resolve(value);
    else item.reject(new Error(error || 'Browser sign-in failed'));
  };
  window.webkit = window.webkit || {};
  window.webkit.messageHandlers = Object.assign(window.webkit.messageHandlers || {}, {
    dexPreferences: {
      postMessage(msg) {
        try {
          window.chrome?.webview?.postMessage({ type: 'dexPreferences', key: String(msg?.key ?? ''), value: String(msg?.value ?? '') });
        } catch {}
      }
    },
    dexSignIn: {
      postMessage(fields) {
        return new Promise((resolve, reject) => {
          const id = seq++;
          pending.set(id, { resolve, reject });
          try {
            window.chrome.webview.postMessage({
              type: 'dexSignIn',
              id,
              provider: String(fields?.provider ?? ''),
              language: String(fields?.language ?? ''),
              key: String(fields?.key ?? '')
            });
          } catch (err) {
            pending.delete(id);
            reject(err);
          }
        });
      }
    }
  });
})();
""";
        await _webView.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(script);
    }

    private async void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (_origin is null) return;
        if (!Uri.TryCreate(e.Source, UriKind.Absolute, out var src) ||
            src.Scheme != _origin.Scheme || src.Host != _origin.Host || src.Port != _origin.Port || src.AbsolutePath != "/")
        {
            return;
        }

        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var root = doc.RootElement;
            var type = root.TryGetProperty("type", out var tProp) ? tProp.GetString() : null;

            if (type == "dexPreferences")
            {
                var key = root.TryGetProperty("key", out var kProp) ? kProp.GetString() : null;
                var value = root.TryGetProperty("value", out var vProp) ? vProp.GetString() : null;
                if (key is null || value is null || Encoding.UTF8.GetByteCount(value) > 64000) return;
                if (!ValidatePreference(key, value)) return;
                _prefs[key] = value;
                SavePreferences(_prefs);
                if (key == "dexguitar-language") RefreshMenuLabels();
            }
            else if (type == "dexSignIn")
            {
                var id = root.TryGetProperty("id", out var idProp) ? idProp.GetInt32() : 0;
                var provider = root.TryGetProperty("provider", out var pProp) ? pProp.GetString() : null;
                var language = root.TryGetProperty("language", out var lProp) ? lProp.GetString() : null;
                var key = root.TryGetProperty("key", out var kProp) ? kProp.GetString() : null;

                try
                {
                    var sealedResult = await _login.SignInAsync(provider, language, key, _shutdown.Token);
                    await SendSignInReplyAsync(id, true, sealedResult, null);
                    BringToFront();
                }
                catch (Exception ex)
                {
                    await SendSignInReplyAsync(id, false, null, ex.Message);
                }
            }
        }
        catch { }
    }

    private async Task SendSignInReplyAsync(int id, bool ok, string? value, string? error)
    {
        if (_stopping || IsDisposed || _webView.CoreWebView2 is null) return;
        var js = $"window.__dexWinReply({id}, {(ok ? "true" : "false")}, {JsonSerializer.Serialize(value)}, {JsonSerializer.Serialize(error)});";
        if (InvokeRequired)
        {
            BeginInvoke(new Action(async () =>
            {
                try { await _webView.CoreWebView2.ExecuteScriptAsync(js); } catch { }
            }));
        }
        else
        {
            try { await _webView.CoreWebView2.ExecuteScriptAsync(js); } catch { }
        }
    }

    private static bool ValidatePreference(string key, string value)
    {
        if (key == "dexguitar-language") return value is "en" or "zh";
        if (key == "dexguitar-layout") return value is "grid" or "list";
        if (!SavedKeyPattern.IsMatch(key)) return false;
        try
        {
            var ids = JsonSerializer.Deserialize<List<string>>(value);
            return ids is not null && ids.All(id => SavedIdPattern.IsMatch(id));
        }
        catch
        {
            return false;
        }
    }

    private void OnNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri))
        {
            e.Cancel = true;
            return;
        }
        if (uri.Scheme is "about" or "blob" or "data") return;
        if (_origin is not null && uri.Scheme == "http" && uri.Host == "127.0.0.1" && uri.Port == _origin.Port) return;

        e.Cancel = true;
        if (uri.Scheme is "https" or "codex")
        {
            try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); } catch { }
        }
    }

    private void OnNewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        if (Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "codex")
        {
            try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); } catch { }
        }
    }

    private async Task<Uri?> StartWorkerAsync()
    {
        var pythonExe = Path.Combine(_appDir, "Python", "python.exe");
        var studioPy = Path.Combine(_appDir, "tools", "studio.py");
        var certPem = Path.Combine(_appDir, "Python", "Lib", "site-packages", "certifi", "cacert.pem");
        if (!File.Exists(pythonExe) || !File.Exists(studioPy)) return null;

        var psi = new ProcessStartInfo
        {
            FileName = pythonExe,
            WorkingDirectory = _appDir,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true
        };
        psi.ArgumentList.Add("-B");
        psi.ArgumentList.Add("-I");
        psi.ArgumentList.Add(studioPy);
        psi.ArgumentList.Add("--port");
        psi.ArgumentList.Add("0");
        if (File.Exists(certPem)) psi.Environment["SSL_CERT_FILE"] = certPem;

        var proc = new Process { StartInfo = psi, EnableRaisingEvents = true };
        proc.Exited += (_, _) =>
        {
            if (!_stopping && !IsDisposed)
                BeginInvoke(ShowStartFailure);
        };

        try
        {
            if (!proc.Start()) return null;
        }
        catch
        {
            return null;
        }

        _worker = proc;
        _ = Task.Run(async () =>
        {
            try { await proc.StandardError.ReadToEndAsync(_shutdown.Token); } catch { }
        });

        try
        {
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(_shutdown.Token);
            timeoutCts.CancelAfter(TimeSpan.FromSeconds(25));
            var line = await proc.StandardOutput.ReadLineAsync(timeoutCts.Token);
            const string prefix = "Studio at http://127.0.0.1:";
            if (line is not null && line.StartsWith(prefix, StringComparison.Ordinal) &&
                int.TryParse(line[prefix.Length..].Trim(), out var port) &&
                Uri.TryCreate($"http://127.0.0.1:{port}/", UriKind.Absolute, out var url))
            {
                _ = Task.Run(async () =>
                {
                    try { await proc.StandardOutput.ReadToEndAsync(_shutdown.Token); } catch { }
                });
                return url;
            }
        }
        catch { }

        return null;
    }

    private void ShowStartFailure()
    {
        if (_stopping || IsDisposed || _webView.CoreWebView2 is null) return;
        _webView.NavigateToString(
            "<body style='background:#101311;color:#eee;font:16px \"Segoe UI\",sans-serif;padding:12%'><h1>DexGuitar</h1><p>Could not start Studio. Check your internet connection and reopen the app.</p><p>请检查网络后重新启动练习室。</p></body>");
    }

    private void StartPipeServer()
    {
        _ = Task.Run(async () =>
        {
            while (!_shutdown.IsCancellationRequested)
            {
                try
                {
                    using var server = new NamedPipeServerStream(
                        Program.PipeName,
                        PipeDirection.In,
                        1,
                        PipeTransmissionMode.Byte,
                        PipeOptions.Asynchronous);
                    await server.WaitForConnectionAsync(_shutdown.Token);
                    using var ms = new MemoryStream();
                    await server.CopyToAsync(ms, _shutdown.Token);
                    var msg = Encoding.UTF8.GetString(ms.ToArray()).Trim();
                    if (msg == "ACTIVATE")
                    {
                        BringToFront();
                    }
                    else if (msg.StartsWith(BrowserLogin.Scheme + "://", StringComparison.Ordinal))
                    {
                        _login.TryCompleteFromCallback(msg);
                        BringToFront();
                    }
                }
                catch (OperationCanceledException)
                {
                    break;
                }
                catch
                {
                    await Task.Delay(250);
                }
            }
        });
    }

    private new void BringToFront()
    {
        if (IsDisposed) return;
        if (InvokeRequired)
        {
            BeginInvoke(new Action(BringToFront));
            return;
        }
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
        TopMost = true;
        TopMost = false;
    }

    private async Task CheckUpdatesAsync(bool requestedByUser)
    {
        if (_checkingUpdates) return;
        _checkingUpdates = true;
        RefreshMenuLabels();
        try
        {
            var installed = WinRelease.InstalledVersion();
            var release = await WinRelease.FetchLatestAsync(_shutdown.Token);
            var skipped = requestedByUser ? null : (_prefs.TryGetValue("skippedWinVersion", out var s) ? s : null);
            var update = release.CheckUpdate(installed, skipped, IsChinese);
            if (update is not null)
            {
                PresentUpdate(update);
            }
            else if (requestedByUser)
            {
                MessageBox.Show(
                    this,
                    IsChinese ? $"DexGuitar {installed} 已是最新版本。" : $"DexGuitar {installed} is up to date.",
                    "DexGuitar",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information);
            }
        }
        catch
        {
            if (requestedByUser)
            {
                MessageBox.Show(
                    this,
                    IsChinese ? "暂时无法从 GitHub 获取 Windows 更新，请稍后重试。" : "Couldn't check GitHub for a Windows update. Try again later.",
                    "DexGuitar",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);
            }
        }
        finally
        {
            _checkingUpdates = false;
            RefreshMenuLabels();
        }
    }

    private void PresentUpdate(WinRelease.UpdateInfo update)
    {
        var zh = IsChinese;
        var title = zh ? $"发现新版本 DexGuitar {update.Version}" : $"DexGuitar {update.Version} is available";
        var hint = zh
            ? "点击「是」立即下载新版安装程序；点击「否」稍后提醒；点击「取消」跳过此版本。"
            : "Choose Yes to download the new installer now, No to be reminded later, or Cancel to skip this version.";
        var body = string.IsNullOrEmpty(update.Notes) ? hint : update.Notes + "\n\n" + hint;
        var answer = MessageBox.Show(this, body, title, MessageBoxButtons.YesNoCancel, MessageBoxIcon.Information);
        if (answer == DialogResult.Yes)
        {
            try { WinRelease.OpenUrl(update.DownloadUrl); } catch { }
        }
        else if (answer == DialogResult.Cancel)
        {
            _prefs["skippedWinVersion"] = update.Version;
            SavePreferences(_prefs);
        }
        else if (answer == DialogResult.No && _prefs.Remove("skippedWinVersion"))
        {
            SavePreferences(_prefs);
        }
    }

    private Dictionary<string, string> LoadPreferences()
    {
        try
        {
            if (File.Exists(_prefsPath))
            {
                return JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(_prefsPath))
                    ?? new Dictionary<string, string>();
            }
        }
        catch { }
        return new Dictionary<string, string>();
    }

    private void SavePreferences(Dictionary<string, string> prefs)
    {
        try
        {
            Directory.CreateDirectory(_dataDir);
            File.WriteAllText(_prefsPath, JsonSerializer.Serialize(prefs));
        }
        catch { }
    }

    private void Shutdown()
    {
        _stopping = true;
        _login.CancelAll();
        try { _shutdown.Cancel(); } catch { }
        try
        {
            if (_worker is not null && !_worker.HasExited)
                _worker.Kill(entireProcessTree: true);
        }
        catch { }
    }

    private sealed class DarkMenuRenderer : ToolStripProfessionalRenderer
    {
        public DarkMenuRenderer() : base(new DarkColorTable()) { }
    }

    private sealed class DarkColorTable : ProfessionalColorTable
    {
        public override Color MenuStripGradientBegin => Color.FromArgb(18, 22, 20);
        public override Color MenuStripGradientEnd => Color.FromArgb(18, 22, 20);
        public override Color MenuItemSelected => Color.FromArgb(35, 48, 40);
        public override Color MenuItemBorder => Color.FromArgb(65, 92, 74);
        public override Color ToolStripDropDownBackground => Color.FromArgb(22, 27, 25);
        public override Color MenuItemPressedGradientBegin => Color.FromArgb(30, 42, 35);
        public override Color MenuItemPressedGradientEnd => Color.FromArgb(30, 42, 35);
        public override Color ImageMarginGradientBegin => Color.FromArgb(22, 27, 25);
        public override Color ImageMarginGradientMiddle => Color.FromArgb(22, 27, 25);
        public override Color ImageMarginGradientEnd => Color.FromArgb(22, 27, 25);
    }
}
