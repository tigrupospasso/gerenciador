using System.Net.WebSockets;
using System.Text.RegularExpressions;
namespace SpassoTI.Shared;
internal static class RemoteTunnel
{
 internal static async Task<ClientWebSocket> Open(Uri portal,string id,string side,string bearer,string? grant,CancellationToken ct){
  if(!Guid.TryParse(id,out _)||side is not ("agent" or "viewer")||!Regex.IsMatch(bearer,"^[A-Za-z0-9_-]{43}$")||(grant!=null&&!Regex.IsMatch(grant,"^[A-Za-z0-9_-]{43}$")))throw new IOException("Credencial de conexão inválida.");
  if(portal.Scheme!="https"&&!(portal.Scheme=="http"&&portal.IsLoopback))throw new IOException("A conexão exige HTTPS.");
  var uri=new UriBuilder(portal){Scheme=portal.Scheme=="https"?"wss":"ws",Path="/api/remote/tunnel/"+id+"/"+side,Query="",Fragment=""}.Uri;
  var socket=new ClientWebSocket();socket.Options.KeepAliveInterval=TimeSpan.FromSeconds(20);socket.Options.KeepAliveTimeout=TimeSpan.FromSeconds(20);socket.Options.SetRequestHeader("Authorization","Bearer "+bearer);
  if(grant!=null)socket.Options.SetRequestHeader("X-Spasso-Relay-Token",grant);
  try{await socket.ConnectAsync(uri,ct);return socket;}catch{socket.Dispose();throw new IOException("Não foi possível abrir a conexão segura com o servidor. Confira a internet e tente novamente.");}
 }
 internal static async Task Pump(ClientWebSocket socket,Stream tcp,CancellationToken ct){
  using var stop=CancellationTokenSource.CreateLinkedTokenSource(ct);
  async Task Up(){var buffer=new byte[32768];int count;while((count=await tcp.ReadAsync(buffer,stop.Token))>0)await socket.SendAsync(buffer.AsMemory(0,count),WebSocketMessageType.Binary,true,stop.Token);}
  async Task Down(){var buffer=new byte[32768];while(true){var result=await socket.ReceiveAsync(buffer.AsMemory(),stop.Token);if(result.MessageType==WebSocketMessageType.Close)return;if(result.MessageType!=WebSocketMessageType.Binary)throw new IOException("Protocolo remoto inesperado.");await tcp.WriteAsync(buffer.AsMemory(0,result.Count),stop.Token);}}
  var up=Up();var down=Down();try{await await Task.WhenAny(up,down);}finally{stop.Cancel();socket.Abort();try{await Task.WhenAll(up,down);}catch(OperationCanceledException){}catch(WebSocketException){}catch(IOException){}}
 }
}
