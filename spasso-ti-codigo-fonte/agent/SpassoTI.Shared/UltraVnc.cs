using System.Diagnostics;
using System.IO.Compression;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using Microsoft.Win32;
namespace SpassoTI.Shared;
internal static class UltraVnc
{
 internal const string Version="1.8.3.2";
 internal const string PackageUrl="https://uvnc.eu/download/1800/UltraVNC_1832.zip";
 internal const string PackageHash="8984e920169238de2a878ca3af71b7b8ac4feb3bbe295916dcd3ff1219456aad";
 internal static string Folder=>Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"SpassoTI","remote");
 internal static string Viewer=>Path.Combine(Folder,"vncviewer.exe");
 internal static string Server=>Path.Combine(Folder,"winvnc.exe");
 internal static string Plugin=>Path.Combine(Folder,"SecureVNCPlugin64.dsm");
 internal static bool PrivateAddress(string ip){if(!IPAddress.TryParse(ip,out var a)||a.AddressFamily!=AddressFamily.InterNetwork)return false;var b=a.GetAddressBytes();return b[0]==10||b[0]==172&&b[1]>=16&&b[1]<=31||b[0]==192&&b[1]==168;}
 internal static string[] Addresses()=>NetworkInterface.GetAllNetworkInterfaces().Where(n=>n.OperationalStatus==OperationalStatus.Up&&n.NetworkInterfaceType!=NetworkInterfaceType.Loopback&&n.NetworkInterfaceType!=NetworkInterfaceType.Tunnel).SelectMany(n=>n.GetIPProperties().UnicastAddresses).Select(a=>a.Address.ToString()).Where(PrivateAddress).Distinct().Take(16).ToArray();
 internal static async Task EnsureFiles(CancellationToken ct){
  Directory.CreateDirectory(Folder);if((File.GetAttributes(Folder)&FileAttributes.ReparsePoint)!=0)throw new IOException("Pasta remota inválida.");
  // Official portable marker also makes the SCM host use this protected INI.
  await File.WriteAllTextAsync(Path.Combine(Folder,"ultravnc.portable"),"",ct);
  var marker=Path.Combine(Folder,"package.sha256");
  if(File.Exists(marker)&&await File.ReadAllTextAsync(marker,ct)==PackageHash&&File.Exists(Server)&&File.Exists(Viewer)&&File.Exists(Plugin))return;
  var zip=Path.Combine(MachineConfig.DataFolder,"ultravnc-download.zip");
  try{
   using(var http=new HttpClient(){Timeout=TimeSpan.FromMinutes(6)})using(var response=await http.GetAsync(PackageUrl,HttpCompletionOption.ResponseHeadersRead,ct)){
    response.EnsureSuccessStatusCode();await using var input=await response.Content.ReadAsStreamAsync(ct);await using var output=File.Create(zip);var buffer=new byte[65536];int count;long total=0;while((count=await input.ReadAsync(buffer,ct))>0){total+=count;if(total>33554432)throw new IOException("Pacote remoto excedeu o limite.");await output.WriteAsync(buffer.AsMemory(0,count),ct);}
   }
   await using(var input=File.OpenRead(zip)){var actual=Convert.ToHexString(await SHA256.HashDataAsync(input,ct));if(!actual.Equals(PackageHash,StringComparison.OrdinalIgnoreCase))throw new IOException("Integridade do UltraVNC inválida.");}
   using var archive=ZipFile.OpenRead(zip);
   foreach(var name in new[]{"winvnc.exe","vncviewer.exe","SecureVNCPlugin64.dsm","ddengine64.dll","vnchooks.dll","logging.dll","logmessages.dll"}){
    var entry=archive.GetEntry("x64/"+name)??throw new IOException("Pacote remoto incompleto.");entry.ExtractToFile(Path.Combine(Folder,name),true);
   }
   await File.WriteAllTextAsync(marker,PackageHash,ct);
  }finally{if(File.Exists(zip))File.Delete(zip);}
 }
 internal static string Configuration(string password,bool internet=false){
  if(password.Length!=32||password.Any(c=>!char.IsAsciiLetterOrDigit(c)&&c!='-'&&c!='_'))throw new IOException("Credencial remota inválida.");
  // LAN uses the full SecureVNC passphrase. Browser mode uses legacy RFB only on loopback, inside an authenticated HTTPS tunnel.
  using var des=DES.Create();des.Key=new byte[]{232,74,214,96,196,114,26,224}; // UltraVNC storage DES reverses each bit of the original fixed key.
  des.Mode=CipherMode.ECB;des.Padding=PaddingMode.None;var legacy=Convert.ToHexString(des.CreateEncryptor().TransformFinalBlock(Encoding.ASCII.GetBytes(password[..8]),0,8))+"00";
  return "[admin]\r\nLoopbackOnly="+(internet?"1":"0")+"\r\nUseRegistry=0\r\nAuthRequired=1\r\nSocketConnect=1\r\nAutoPortSelect=0\r\nPortNumber=5900\r\nHTTPConnect=0\r\nEnableTLS=0\r\nUseDSMPlugin="+(internet?"0":"1")+"\r\nDSMPlugin=SecureVNCPlugin64.dsm\r\nDSMPluginConfig=SecureVNC;0;0x00104001;"+Convert.ToBase64String(Encoding.ASCII.GetBytes(password))+"\r\nDisableTrayIcon=1\r\nAllowShutdown=0\r\nAllowProperties=0\r\nAllowEditClients=0\r\nInputsEnabled=1\r\nLocalInputsDisabled=0\r\nFileTransferEnabled=0\r\nBlankMonitorEnabled=0\r\nQuerySetting=1\r\nQueryAccept=1\r\nQueryIfNoLogon=0\r\nAuthHosts=-:+127.0.0.1:"+(internet?"":"+10.:+172.16.:+172.17.:+172.18.:+172.19.:+172.20.:+172.21.:+172.22.:+172.23.:+172.24.:+172.25.:+172.26.:+172.27.:+172.28.:+172.29.:+172.30.:+172.31.:+192.168.:")+"\r\nAllowLoopback=1\r\nDebugMode=0\r\nDebugLevel=0\r\n[ultravnc]\r\npasswd="+legacy+"\r\n[poll]\r\nTurboMode=1\r\nPollFullScreen=1\r\nEnableDriver=0\r\n";
 }
 internal static void Protect(string file){var acl=new FileSecurity();acl.SetAccessRuleProtection(true,false);var admin=new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid,null);acl.SetOwner(admin);foreach(var sid in new[]{admin,new SecurityIdentifier(WellKnownSidType.LocalSystemSid,null)})acl.AddAccessRule(new FileSystemAccessRule(sid,FileSystemRights.FullControl,AccessControlType.Allow));new FileInfo(file).SetAccessControl(acl);}
 internal static async Task<string> Run(string file,IEnumerable<string> args,CancellationToken ct,int seconds=30){
  var info=new ProcessStartInfo(file){UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=Folder,RedirectStandardOutput=true,RedirectStandardError=true};foreach(var arg in args)info.ArgumentList.Add(arg);using var p=Process.Start(info)??throw new IOException("Componente remoto indisponível.");using var timeout=CancellationTokenSource.CreateLinkedTokenSource(ct);timeout.CancelAfter(TimeSpan.FromSeconds(seconds));var output=p.StandardOutput.ReadToEndAsync(timeout.Token);var error=p.StandardError.ReadToEndAsync(timeout.Token);try{await p.WaitForExitAsync(timeout.Token);var text=await output;await error;if(p.ExitCode!=0)throw new IOException("Configuração remota não concluída ("+p.ExitCode+").");return text;}catch{try{if(!p.HasExited)p.Kill();}catch{}throw;}
 }
 internal static void ValidateService(){using var key=Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\uvnc_service");var image=(key?.GetValue("ImagePath") as string??"").Trim();if(image.Length>0&&!image.StartsWith("\""+Server+"\"",StringComparison.OrdinalIgnoreCase)&&!image.Equals(Server,StringComparison.OrdinalIgnoreCase))throw new IOException("Existe outra instalação UltraVNC. Nenhuma alteração foi feita nela.");}
 internal static async Task VerifyEncryption(int port,CancellationToken ct,bool internet=false){
  using var timeout=CancellationTokenSource.CreateLinkedTokenSource(ct);timeout.CancelAfter(TimeSpan.FromSeconds(5));
  using var socket=new TcpClient();await socket.ConnectAsync(IPAddress.Loopback,port,timeout.Token);using var stream=socket.GetStream();
  var banner=new byte[12];await stream.ReadExactlyAsync(banner,timeout.Token);if(Encoding.ASCII.GetString(banner)!="RFB 003.008\n")throw new IOException("Protocolo remoto inesperado.");
  await stream.WriteAsync(banner,timeout.Token);var count=new byte[1];await stream.ReadExactlyAsync(count,timeout.Token);if(count[0]==0)throw new IOException("Servidor remoto recusou a verificação.");
  var methods=new byte[count[0]];await stream.ReadExactlyAsync(methods,timeout.Token);
  if(methods.Contains((byte)1)||(internet?!methods.Contains((byte)2):!methods.Contains((byte)0x73)||methods.Contains((byte)2)))throw new IOException("A criptografia obrigatória não foi confirmada.");
 }
}
