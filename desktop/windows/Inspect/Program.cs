using System.Diagnostics;

var root = AppContext.BaseDirectory;
var python = Path.Combine(root, "Python", "python.exe");
var script = Path.Combine(root, "desktop", "windows", "inspect_media.py");
if (!File.Exists(python) || !File.Exists(script))
{
    Console.Error.WriteLine("Missing DexGuitar media inspector runtime.");
    return 2;
}

var psi = new ProcessStartInfo
{
    FileName = python,
    WorkingDirectory = root,
    UseShellExecute = false,
    CreateNoWindow = true,
    RedirectStandardOutput = true,
    RedirectStandardError = true
};
psi.ArgumentList.Add("-I");
psi.ArgumentList.Add("-B");
psi.ArgumentList.Add(script);
foreach (var arg in args) psi.ArgumentList.Add(arg);

using var proc = Process.Start(psi);
if (proc is null) return 2;

var outTask = proc.StandardOutput.BaseStream.CopyToAsync(Console.OpenStandardOutput());
var errTask = proc.StandardError.BaseStream.CopyToAsync(Console.OpenStandardError());
await Task.WhenAll(outTask, errTask, proc.WaitForExitAsync());
return proc.ExitCode;
