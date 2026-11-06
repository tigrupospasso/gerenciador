using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using Microsoft.Win32;
using SpassoTI.Shared;
namespace AssetTrack.Agent;
internal static class RemoteLauncher
{
 private sealed class Reply{public Reply(){}public string Provider{get;set;}="";public string[] Addresses{get;set;}=[];public int Port{get;set;}public string Password{get;set;}="";}
 internal static async Task Connect(string uri){
  var match=Regex.Match(uri,"^spassoti://connect/([A-Za-z0-9_-]{43})/?$",RegexOptions.CultureInvariant);
  if(!match.Success)throw new IOException("Link de conexão inválido. Abra o acesso pelo portal Spasso TI.");
  using var key=Registry.LocalMachine.OpenSubKey(@"SOFTWARE\SpassoTI");
  if(!Uri.TryCreate(key?.GetValue("PortalUrl") as string,UriKind.Absolute,out var portal)||portal.Scheme!="https"||!string.IsNullOrEmpty(portal.UserInfo))throw new IOException("Atualize o Spasso TI neste PC da TI antes de conectar.");
  if(!File.Exists(UltraVnc.Viewer)||!File.Exists(UltraVnc.Plugin))throw new IOException("O componente remoto ainda está sendo preparado neste PC da TI. Aguarde a conclusão do instalador.");
  using var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(15)};
  using var response=await client.PostAsJsonAsync(new Uri(portal,"/api/remote/redeem"),new{ticket=match.Groups[1].Value});
  if(!response.IsSuccessStatusCode)throw new IOException("A conexão expirou ou o acesso foi alterado. Clique novamente em Conectar no portal.");
  var value=await response.Content.ReadFromJsonAsync<Reply>(Protocol.Json);
  if(value==null||value.Provider!="ultravnc"||value.Port!=5900||!Regex.IsMatch(value.Password,"^[A-Za-z0-9_-]{32}$")||value.Addresses.Length<1||value.Addresses.Length>16||value.Addresses.Any(a=>!UltraVnc.PrivateAddress(a)))throw new IOException("Resposta de conexão inválida.");
  var local=UltraVnc.Addresses();string? selected=null;
  foreach(var address in value.Addresses){if(local.Contains(address))continue;try{using var socket=new TcpClient();using var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(2));await socket.ConnectAsync(address,value.Port,timeout.Token);selected=address;break;}catch{}}
  if(selected==null)throw new IOException("Nenhum endereço do equipamento respondeu na rede interna. Confira se os dois PCs estão na mesma rede, com perfil Privado ou Domínio. Wi-Fi de convidados pode bloquear o acesso. Para testar, selecione outro PC ou uma VM com rede acessível.");
  var start=new ProcessStartInfo(UltraVnc.Viewer){UseShellExecute=false,WorkingDirectory=UltraVnc.Folder};
  foreach(var arg in new[]{selected+"::5900","-dsmplugin","SecureVNCPlugin64.dsm","-password",value.Password,"-shared","-autoscaling","-quickoption","2"})start.ArgumentList.Add(arg);
  using var viewer=Process.Start(start)??throw new IOException("Não foi possível abrir a conexão remota.");
 }
}
