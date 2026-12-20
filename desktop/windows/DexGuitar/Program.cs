using System.IO.Pipes;
using System.Security.Principal;
using System.Text;

namespace DexGuitar;

internal static class Program
{
    internal static string PipeName
    {
        get
        {
            var sid = WindowsIdentity.GetCurrent().User?.Value ?? Environment.UserName;
            return "DexGuitarDesktop_" + sid;
        }
    }

    [STAThread]
    private static void Main(string[] args)
    {
        var payload = args.Length > 0 ? args[0] : string.Empty;
        var mutexName = @"Local\" + PipeName + "_Mutex";
        using var mutex = new Mutex(true, mutexName, out bool isFirstInstance);

        if (!isFirstInstance)
        {
            ForwardToRunningInstance(string.IsNullOrEmpty(payload) ? "ACTIVATE" : payload);
            return;
        }

        // If launched fresh purely from a stale auth callback, just open the app normally.
        ApplicationConfiguration.Initialize();
        Application.Run(new StudioForm());
    }

    private static void ForwardToRunningInstance(string message)
    {
        try
        {
            using var client = new NamedPipeClientStream(".", PipeName, PipeDirection.Out, PipeOptions.None);
            client.Connect(3000);
            var bytes = Encoding.UTF8.GetBytes(message);
            client.Write(bytes, 0, bytes.Length);
            client.Flush();
        }
        catch
        {
            // Ignore if the primary instance is shutting down.
        }
    }
}
