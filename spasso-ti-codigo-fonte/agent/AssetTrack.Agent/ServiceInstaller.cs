using System.Diagnostics;
using System.IO;
using System.Security.AccessControl;
using System.Security.Principal;
using System.ServiceProcess;
using Microsoft.Win32;
using SpassoTI.Shared;

namespace AssetTrack.Agent;
internal static class ServiceInstaller
{
    public static string InstallRoot => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "SpassoTI");
    public static string AgentPath => Path.Combine(InstallRoot, "SpassoTI.Agent.exe");
    public static string ServicePath => Path.Combine(InstallRoot, "service", "SpassoTI.Service.exe");
    private const string RunKey = @"SOFTWARE\Microsoft\Windows\CurrentVersion\Run";
    public static bool IsAdministrator => new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);
    public static bool Installed { get { using var key = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\SpassoTI"); return key?.GetValue("Installed", 0) is int value && value == 1; } }
    private static bool Exists()
    { using var service = new ServiceController(Protocol.ServiceName); try { _ = service.Status; return true; } catch (InvalidOperationException) { return false; } }
    private static void ValidateOwnedService()
    {
        using var key = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\" + Protocol.ServiceName);
        var image = Environment.ExpandEnvironmentVariables(key?.GetValue("ImagePath") as string ?? "").Trim().Trim('"');
        if (image.Length != 0 && !string.Equals(image, ServicePath, StringComparison.OrdinalIgnoreCase)) throw new IOException("O nome do serviço já está em uso por outra instalação. Nenhuma alteração foi feita.");
    }
    private static void Sc(params string[] arguments)
    {
        var start = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "sc.exe")) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var argument in arguments) start.ArgumentList.Add(argument);
        using var process = Process.Start(start) ?? throw new IOException("Não foi possível acessar o gerenciador de serviços.");
        var output = process.StandardOutput.ReadToEnd(); var error = process.StandardError.ReadToEnd(); process.WaitForExit();
        if (process.ExitCode != 0) throw new IOException("Comando do serviço falhou (" + process.ExitCode + "). " + output + error);
    }
    private static void SecureInstallDirectory()
    {
        Directory.CreateDirectory(InstallRoot);
        if ((File.GetAttributes(InstallRoot) & FileAttributes.ReparsePoint) != 0) throw new IOException("A pasta de instalação não pode ser um link.");
        var acl = new DirectorySecurity(); acl.SetAccessRuleProtection(true, false);
        var admin = new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null); acl.SetOwner(admin);
        foreach (var sid in new[] { admin, new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null) }) acl.AddAccessRule(new FileSystemAccessRule(sid, FileSystemRights.FullControl, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
        acl.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.BuiltinUsersSid, null), FileSystemRights.ReadAndExecute, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
        new DirectoryInfo(InstallRoot).SetAccessControl(acl);
        Directory.CreateDirectory(Path.GetDirectoryName(ServicePath)!);
        if ((File.GetAttributes(Path.GetDirectoryName(ServicePath)!) & FileAttributes.ReparsePoint) != 0) throw new IOException("Pasta do serviço inválida.");
    }
    public static void Install(MachineConfig configuration)
    {
        if (!IsAdministrator) throw new IOException("Abra INSTALAR.cmd e aceite a solicitação de administrador.");
        configuration.Validate(); ValidateOwnedService();
        var sourceAgent = Environment.ProcessPath ?? throw new IOException("Executável ausente.");
        var sourceService = Path.Combine(AppContext.BaseDirectory, "service", "SpassoTI.Service.exe");
        if (!File.Exists(sourceService)) throw new IOException("A pasta service não está junto do agente. Extraia todo o pacote de instalação.");
        SecureInstallDirectory();
        var sameAgent = string.Equals(sourceAgent, AgentPath, StringComparison.OrdinalIgnoreCase);
        if (File.Exists(AgentPath) && !sameAgent) { try { using var check = new FileStream(AgentPath, FileMode.Open, FileAccess.Write, FileShare.None); } catch (IOException) { throw new IOException("Feche a versão instalada pelo ícone junto ao relógio antes de atualizar."); } }
        var existed = Exists(); var backup = ServicePath + ".previous"; var oldConfig = File.Exists(MachineConfig.ConfigPath) ? File.ReadAllBytes(MachineConfig.ConfigPath) : null;
        if (File.Exists(ServicePath)) File.Copy(ServicePath, backup, true);
        if (existed) { using var old = new ServiceController(Protocol.ServiceName); if (old.Status != ServiceControllerStatus.Stopped) { old.Stop(); old.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(20)); } }
        try {
            if (!sameAgent) File.Copy(sourceAgent, AgentPath, true);
            if (!string.Equals(sourceService, ServicePath, StringComparison.OrdinalIgnoreCase)) File.Copy(sourceService, ServicePath, true);
            configuration.SaveProtected();
            var firewallMarker=Path.Combine(MachineConfig.DataFolder,"ultravnc-firewall-v1");if(File.Exists(firewallMarker))File.Delete(firewallMarker);
            Sc(existed ? "config" : "create", Protocol.ServiceName, "binPath=", "\"" + ServicePath + "\"", "start=", "auto", "DisplayName=", "Spasso TI - Monitoramento corporativo");
            Sc("description", Protocol.ServiceName, "Envia status do computador ao portal Spasso TI. A localização é fornecida pelo agente visível na sessão autorizada do usuário.");
            Sc("sdset", Protocol.ServiceName, "D:(A;;GA;;;SY)(A;;GA;;;BA)(A;;CCLCSWLORC;;;AU)");
            Sc("failure", Protocol.ServiceName, "reset=", "86400", "actions=", "restart/60000/restart/60000/restart/60000");
            using (var service = new ServiceController(Protocol.ServiceName)) { service.Start(); service.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(30)); }
            using (var startup = Registry.LocalMachine.CreateSubKey(RunKey)) startup.SetValue("SpassoTI.UserAgent", "\"" + AgentPath + "\" --session-agent", RegistryValueKind.String);
            using (var marker = Registry.LocalMachine.CreateSubKey(@"SOFTWARE\SpassoTI")){marker.SetValue("Installed",1,RegistryValueKind.DWord);marker.SetValue("PortalUrl",configuration.ServerUrl);}
            using(var protocol=Registry.LocalMachine.CreateSubKey(@"SOFTWARE\Classes\spassoti")){protocol.SetValue("","URL:Spasso TI");protocol.SetValue("URL Protocol","");using var command=protocol.CreateSubKey(@"shell\open\command");command.SetValue("","\""+AgentPath+"\" --connect-ticket \"%1\"");}
            using (var uninstall = Registry.LocalMachine.CreateSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\SpassoTI")) { uninstall.SetValue("DisplayName", "Spasso TI"); uninstall.SetValue("Publisher", "Grupo Spasso"); uninstall.SetValue("DisplayVersion", "0.12.0"); uninstall.SetValue("UninstallString", "\"" + AgentPath + "\" --uninstall-service"); uninstall.SetValue("NoModify", 1); uninstall.SetValue("NoRepair", 1); }
            if (File.Exists(backup)) File.Delete(backup);
        } catch {
            if (existed) {
                try { using var service = new ServiceController(Protocol.ServiceName); service.Refresh(); if (service.Status != ServiceControllerStatus.Stopped) { service.Stop(); service.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(10)); } if (File.Exists(backup)) File.Copy(backup, ServicePath, true); if (oldConfig != null) File.WriteAllBytes(MachineConfig.ConfigPath, oldConfig); service.Start(); } catch (Exception) { }
            } else { try { Sc("delete", Protocol.ServiceName); } catch (Exception) { } }
            throw;
        }
    }
    public static void Uninstall()
    {
        if (!IsAdministrator) throw new IOException("A remoção exige administrador."); ValidateOwnedService();
        if (Exists()) { using (var service = new ServiceController(Protocol.ServiceName)) { if (service.Status != ServiceControllerStatus.Stopped) { service.Stop(); service.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(20)); } } Sc("delete", Protocol.ServiceName); }
        using (var startup = Registry.LocalMachine.OpenSubKey(RunKey, true)) startup?.DeleteValue("SpassoTI.UserAgent", false);
        using (var marker = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\SpassoTI", true)) marker?.SetValue("Installed", 0, RegistryValueKind.DWord);
        Registry.LocalMachine.DeleteSubKeyTree(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\SpassoTI", false);
        Registry.LocalMachine.DeleteSubKeyTree(@"SOFTWARE\Classes\spassoti",false);
        try{UltraVnc.ValidateService();using var remote=new ServiceController("uvnc_service");if(remote.Status!=ServiceControllerStatus.Stopped){remote.Stop();remote.WaitForStatus(ServiceControllerStatus.Stopped,TimeSpan.FromSeconds(20));}Sc("delete","uvnc_service");}catch(InvalidOperationException){}
        if (File.Exists(MachineConfig.ConfigPath)) File.Delete(MachineConfig.ConfigPath);
        var pending = Path.Combine(MachineConfig.DataFolder, "setup-pending.bin"); if (File.Exists(pending)) File.Delete(pending);
        // Known files only. No recursive deletion of Program Files or user data.
        foreach (var file in new[] { ServicePath, AgentPath }) try { if (!string.Equals(file, Environment.ProcessPath, StringComparison.OrdinalIgnoreCase) && File.Exists(file)) File.Delete(file); } catch (IOException) { }
    }
}
