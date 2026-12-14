using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Net.NetworkInformation;
using System.ServiceProcess;
using SpassoTI.Shared;
namespace SpassoTI.Service;
internal static class UltraVncProvision
{
 internal static string Stage {get;set;}="service_failed";
 internal static async Task Apply(string password,bool internet,CancellationToken ct){
  Stage="service_conflict";UltraVnc.ValidateService();Stage="download_failed";await UltraVnc.EnsureFiles(ct);Stage="service_failed";
  var desired=UltraVnc.Configuration(password,internet);var path=Path.Combine(UltraVnc.Folder,"ultravnc.ini");
  using var service=new ServiceController("uvnc_service");bool exists;try{_=service.Status;exists=true;}catch(InvalidOperationException){exists=false;}
  var changed=!File.Exists(path)||await File.ReadAllTextAsync(path,ct)!=desired;
  if(changed){
   if(exists&&service.Status!=ServiceControllerStatus.Stopped){service.Stop();service.WaitForStatus(ServiceControllerStatus.Stopped,TimeSpan.FromSeconds(20));}
   var next=path+".new";using(File.Create(next)){}UltraVnc.Protect(next);await File.WriteAllTextAsync(next,desired,ct);File.Move(next,path,true);
  }
  UltraVnc.Protect(path);
  if(!exists){await UltraVnc.Run(UltraVnc.Server,new[]{"-install"},ct);service.Refresh();}
  var firewallMarker=Path.Combine(MachineConfig.DataFolder,"ultravnc-firewall-v1");
  if(changed||!exists||!File.Exists(firewallMarker)||await File.ReadAllTextAsync(firewallMarker,ct)!=(internet?"internet":"lan")){
   Stage="firewall_failed";var netsh=Path.Combine(Environment.SystemDirectory,"netsh.exe");
   try{await UltraVnc.Run(netsh,new[]{"advfirewall","firewall","delete","rule","name=Spasso TI - UltraVNC LAN"},ct);}catch(IOException){ /* No previous rule is normal on first installation; add below remains mandatory. */ }
   if(!internet)await UltraVnc.Run(netsh,new[]{"advfirewall","firewall","add","rule","name=Spasso TI - UltraVNC LAN","dir=in","action=allow","program="+UltraVnc.Server,"protocol=TCP","localport=5900","remoteip=LocalSubnet","profile=domain,private","edge=no","enable=yes"},ct);
   await UltraVnc.Run(Path.Combine(Environment.SystemDirectory,"sc.exe"),new[]{"config","uvnc_service","start=","auto"},ct);
   await UltraVnc.Run(Path.Combine(Environment.SystemDirectory,"sc.exe"),new[]{"sdset","uvnc_service","D:(A;;GA;;;SY)(A;;GA;;;BA)(A;;CCLCSWLORC;;;AU)"},ct);
   await File.WriteAllTextAsync(firewallMarker,internet?"internet":"lan",ct);
  }
  Stage="service_failed";service.Refresh();if(service.Status!=ServiceControllerStatus.Running){service.Start();service.WaitForStatus(ServiceControllerStatus.Running,TimeSpan.FromSeconds(30));}
  for(var i=0;i<15;i++){if(IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(p=>p.Port==5900)){Stage="encryption_failed";if(internet&&IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(p=>p.Port==5900&&!System.Net.IPAddress.IsLoopback(p.Address)))throw new IOException("O servico local nao ficou restrito ao loopback.");await UltraVnc.VerifyEncryption(5900,ct,internet);Stage="legacy_migration_failed";await DisableManagedLegacy(ct);return;}await Task.Delay(1000,ct);}
  throw new IOException("O serviço UltraVNC não abriu a porta configurada.");
 }
 internal static void StopOwned(){try{UltraVnc.ValidateService();using var s=new ServiceController("uvnc_service");if(s.Status!=ServiceControllerStatus.Stopped)s.Stop();}catch(InvalidOperationException){} }
 private static async Task DisableManagedLegacy(CancellationToken ct){
  // Migration is explicitly authorized for this enrolled machine. Disable the standard legacy client only after SecureVNC is verified.
  if(!File.Exists(MachineConfig.ConfigPath))return;
  var legacy=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"RustDesk","rustdesk.exe");
  using var key=Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\RustDesk");
  var image=(key?.GetValue("ImagePath") as string??"").Trim();
  if(image.Length==0)return;
  if(!image.StartsWith("\""+legacy+"\"",StringComparison.OrdinalIgnoreCase)&&!image.Equals(legacy,StringComparison.OrdinalIgnoreCase))throw new IOException("Serviço legado diferente da instalação gerenciada.");
  using var service=new ServiceController("RustDesk");if(service.Status!=ServiceControllerStatus.Stopped){service.Stop();service.WaitForStatus(ServiceControllerStatus.Stopped,TimeSpan.FromSeconds(20));}
  await UltraVnc.Run(Path.Combine(Environment.SystemDirectory,"sc.exe"),new[]{"config","RustDesk","start=","disabled"},ct);
  foreach(var process in System.Diagnostics.Process.GetProcessesByName("rustdesk"))using(process){try{if(string.Equals(process.MainModule?.FileName,legacy,StringComparison.OrdinalIgnoreCase))process.Kill();}catch(System.ComponentModel.Win32Exception){}}
 }
}
