using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Net.Sockets;
using SpassoTI.Shared;
namespace SpassoTI.Service;
internal static class InternetRemote
{
 private sealed class Job{public Job(){}public string Id{get;set;}="";public string Token{get;set;}="";public DateTimeOffset ExpiresAt{get;set;}}
 private sealed class Answer{public Answer(){}public bool Enabled{get;set;}public List<Job> Tunnels{get;set;}=[];}
 internal static async Task Run(MachineConfig config,CancellationToken ct){
  using var http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(30)};
  Task? active=null;var delay=2;
  try{while(!ct.IsCancellationRequested){
   try{
    using var request=new HttpRequestMessage(HttpMethod.Get,new Uri(config.Validate(),"/api/agent/remote-tunnels"));request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",config.DeviceToken);request.Headers.Add("X-Spasso-Agent-Version","0.12.0");
    using var response=await http.SendAsync(request,ct);
    if(response.StatusCode==HttpStatusCode.Unauthorized){try{UltraVncProvision.StopOwned();}catch{}await Task.Delay(30000,ct);continue;}
    response.EnsureSuccessStatusCode();var answer=await response.Content.ReadFromJsonAsync<Answer>(Protocol.Json,ct);delay=2;
    if(answer?.Enabled!=true){await Task.Delay(15000,ct);continue;}
    foreach(var job in answer.Tunnels.Take(1)){if(job.ExpiresAt<=DateTimeOffset.UtcNow||job.ExpiresAt>DateTimeOffset.UtcNow.AddMinutes(2))continue;if(active!=null&&!active.IsCompleted)continue;active=Connect(config,job,ct);}
   }catch(OperationCanceledException)when(ct.IsCancellationRequested){break;}catch{await Task.Delay(TimeSpan.FromSeconds(delay+Random.Shared.Next(0,3)),ct);delay=Math.Min(delay*2,30);}
  }}catch(OperationCanceledException)when(ct.IsCancellationRequested){}
  finally{if(active!=null)try{await active;}catch{}}
 }
 private static async Task Connect(MachineConfig config,Job job,CancellationToken ct){
  using var lifetime=CancellationTokenSource.CreateLinkedTokenSource(ct);lifetime.CancelAfter(TimeSpan.FromHours(2));
  try{
   using var tcp=new TcpClient();using(var join=CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token)){join.CancelAfter(TimeSpan.FromSeconds(10));await tcp.ConnectAsync(IPAddress.Loopback,5900,join.Token);}
   using var socket=await RemoteTunnel.Open(config.Validate(),job.Id,"agent",config.DeviceToken,job.Token,lifetime.Token);
   await RemoteTunnel.Pump(socket,tcp.GetStream(),lifetime.Token);
  }catch{ /* No shell or arbitrary network destination; credentials never enter logs. */ }
 }
}
