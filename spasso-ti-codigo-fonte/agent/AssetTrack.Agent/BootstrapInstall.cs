using System.Diagnostics;
using System.IO;
using System.Text.Json;
using SpassoTI.Shared;

namespace AssetTrack.Agent;
internal static class BootstrapInstall
{
    public static void Run(string path)
    {
        if (!ServiceInstaller.IsAdministrator) throw new IOException("A instalação exige credenciais de administrador.");
        var configuration = JsonSerializer.Deserialize<MachineConfig>(File.ReadAllText(path), Protocol.Json) ?? throw new IOException("Configuração ausente.");
        configuration.Validate(); ServiceInstaller.Install(configuration);
        var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SpassoTI");
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder,"session.json"),JsonSerializer.Serialize(new { Initialized = true, Authorized = true, Approximate = true, WindowsAllowed = false }));
        var legacy=Path.Combine(folder,"agent.env"); if (File.Exists(legacy)) File.Delete(legacy);
        File.Delete(path);
        Process.Start(new ProcessStartInfo(ServiceInstaller.AgentPath,"--configure-session") { UseShellExecute = true });
    }
}
