using System.Diagnostics;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using SpassoTI.Shared;
namespace SpassoTI.Service;
internal static class RemoteAccessSync
{
 private sealed class Policy { public Policy() {} public bool Enabled { get; set; } public string Provider { get; set; } = ""; public string Scope { get; set; } = "lan"; public string Revision { get; set; } = ""; public string Password { get; set; } = ""; public string Server { get; set; } = ""; public string Relay { get; set; } = ""; public string Key { get; set; } = ""; }
 private static readonly string Marker=Path.Combine(MachineConfig.DataFolder,"remote-access-revision.txt");
 internal static string LastState { get; private set; } = "starting";
 internal static string LastError { get; private set; } = "";
 internal static async Task<bool> ApplyAsync(HttpClient client,MachineConfig config,CancellationToken ct){
  FileStream operation;
  try{operation=new FileStream(Path.Combine(MachineConfig.DataFolder,"remote-access-operation.lock"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);}catch(IOException){LastState="waiting-installer";LastError="";return false;}catch(UnauthorizedAccessException){LastState="error";LastError="data-folder-access";return false;}
  using var operationLease=operation;
  LastState="contacting-portal";LastError="";
  Policy? policy;
  try{policy=await Call(client,config,"provision",new{},ct);}catch(OperationCanceledException) when(ct.IsCancellationRequested){throw;}catch(HttpRequestException ex)when(ex.StatusCode==System.Net.HttpStatusCode.Unauthorized){try{UltraVncProvision.StopOwned();}catch{}LastState="revoked";LastError="device-token-revoked";return false;}catch{LastState="error";LastError="portal-unreachable";return false;}
  if(policy==null){LastState="error";LastError="server-not-supported";return false;}
  if(!policy.Enabled){try{UltraVncProvision.StopOwned();}catch{}}
  if(policy.Provider=="ultravnc"){
   if(!policy.Enabled){UltraVncProvision.StopOwned();LastState="disabled";return true;}
   try{LastState="configuring";await UltraVncProvision.Apply(policy.Password,policy.Scope=="internet",ct);var addresses=UltraVnc.Addresses();UltraVncProvision.Stage="network_unavailable";if(addresses.Length==0&&policy.Scope!="internet")throw new IOException("Nenhum IP privado disponível.");UltraVncProvision.Stage="confirmation_failed";await Call(client,config,"confirm",new{revision=policy.Revision,provider="ultravnc",transport=policy.Scope=="internet"?"relay":"lan",encryption=policy.Scope=="internet"?"TLSRelay":"SecureVNC",addresses},ct);LastState="ready";LastError="";return true;}
   catch(OperationCanceledException)when(ct.IsCancellationRequested){throw;}
   catch{try{UltraVncProvision.StopOwned();}catch{}LastState="error";LastError=UltraVncProvision.Stage;try{await Call(client,config,"error",new{revision=policy.Revision,error=LastError},ct);}catch{}return false;}
  }
  var file=RustDeskClient.Executable();
  if(!policy.Enabled){if(file!=null&&File.Exists(Marker)){await Option(file,"approve-mode","click",ct);File.Delete(Marker);}LastState="disabled";return true;}
  if(!Guid.TryParse(policy.Revision,out _)||!Regex.IsMatch(policy.Password,"^[A-Za-z0-9_-]{32}$"))throw new IOException("Política de acesso remoto inválida.");
  try{
   LastState="configuring";
   if(file==null){await Call(client,config,"error",new{revision=policy.Revision,error="rustdesk_not_installed"},ct);LastState="error";LastError="rustdesk-not-installed";return false;}
   if(!Regex.IsMatch(policy.Server,"^[a-zA-Z0-9.-]+(:[0-9]{1,5})?$")||!Regex.IsMatch(policy.Key,"^[A-Za-z0-9+/]{43}=$")||(!string.IsNullOrEmpty(policy.Relay)&&!Regex.IsMatch(policy.Relay,"^[a-zA-Z0-9.-]+(:[0-9]{1,5})?$")))throw new IOException("Rede corporativa inválida.");
   var currentServer=(await Run(file,new[]{"--option","custom-rendezvous-server"},ct)).Trim();
   var currentKey=(await Run(file,new[]{"--option","key"},ct)).Trim();
   var currentRelay=(await Run(file,new[]{"--option","relay-server"},ct)).Trim();
   var networkChanged=currentServer!=policy.Server||currentKey!=policy.Key||currentRelay!=policy.Relay;
   if(networkChanged){
    await Option(file,"approve-mode","click",ct);
    await Option(file,"key",policy.Key,ct);await Option(file,"relay-server",policy.Relay,ct);await Option(file,"api-server","",ct);await Option(file,"custom-rendezvous-server",policy.Server,ct);
    if((await Run(file,new[]{"--option","custom-rendezvous-server"},ct)).Trim()!=policy.Server||(await Run(file,new[]{"--option","key"},ct)).Trim()!=policy.Key||(await Run(file,new[]{"--option","relay-server"},ct)).Trim()!=policy.Relay)throw new IOException("Rede corporativa não confirmada.");
   }
   var revision=File.Exists(Marker)?await File.ReadAllTextAsync(Marker,ct):"";
   var approve=(await Run(file,new[]{"--option","approve-mode"},ct)).Trim();
   var verification=(await Run(file,new[]{"--option","verification-method"},ct)).Trim();
   if(networkChanged||revision!=policy.Revision||approve!="password"||verification!="use-permanent-password"){
    // Preserve click approval until the new individual permanent credential is set.
    await Option(file,"approve-mode","click",ct);
    var result=await Run(file,new[]{"--password",policy.Password},ct);
    if(!result.Contains("Done!",StringComparison.Ordinal))throw new IOException("RustDesk não confirmou a credencial individual.");
    await Option(file,"verification-method","use-permanent-password",ct);
    await Option(file,"allow-only-conn-window-open","N",ct);
    await Option(file,"approve-mode","password",ct);
    if((await Run(file,new[]{"--option","approve-mode"},ct)).Trim()!="password"||(await Run(file,new[]{"--option","verification-method"},ct)).Trim()!="use-permanent-password")throw new IOException("RustDesk não confirmou o modo de acesso.");
    await File.WriteAllTextAsync(Marker,policy.Revision,ct);
   }
   var id=RustDeskClient.ReadId();if(!Regex.IsMatch(id,"^[0-9]{6,16}$"))throw new IOException("ID do RustDesk indisponível.");
   await Call(client,config,"confirm",new{revision=policy.Revision,rustdeskId=id},ct);LastState="ready";LastError="";return true;
  }catch(OperationCanceledException) when(ct.IsCancellationRequested){throw;}
  catch{LastState="error";LastError="configuration-failed";try{if(file!=null)await Option(file,"approve-mode","click",ct);await Call(client,config,"error",new{revision=policy.Revision,error="configuration_failed"},ct);}catch{}return false; }
 }
 private static Task<string> Option(string file,string key,string value,CancellationToken ct)=>Run(file,new[]{"--option",key,value},ct);
 private static async Task<string> Run(string file,string[] args,CancellationToken ct){
  var start=new ProcessStartInfo(file){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true};foreach(var arg in args)start.ArgumentList.Add(arg);
  using var process=Process.Start(start)??throw new IOException("RustDesk indisponível.");
  using var timeout=CancellationTokenSource.CreateLinkedTokenSource(ct);timeout.CancelAfter(TimeSpan.FromSeconds(12));
  var output=process.StandardOutput.ReadToEndAsync(timeout.Token);var errors=process.StandardError.ReadToEndAsync(timeout.Token);
  try{await process.WaitForExitAsync(timeout.Token);var value=await output;await errors;if(process.ExitCode!=0)throw new IOException("Configuração do RustDesk não concluída.");return value;}
  catch{try{if(!process.HasExited)process.Kill();}catch{}throw;}
 }
 private static async Task<Policy?> Call(HttpClient client,MachineConfig config,string action,object body,CancellationToken ct){
  using var request=new HttpRequestMessage(HttpMethod.Post,new Uri(config.Validate(),"/api/agent/remote-access/"+action));request.Headers.Add("X-Spasso-Remote-Provider","ultravnc");request.Headers.Add("X-Spasso-Agent-Version","0.12.0");request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",config.DeviceToken);request.Content=JsonContent.Create(body,options:Protocol.Json);
  using var response=await client.SendAsync(request,ct);if(response.StatusCode==System.Net.HttpStatusCode.NotFound){if(action=="provision")return null;throw new IOException("Confirmação remota indisponível no portal.");}response.EnsureSuccessStatusCode();if(action=="provision")return await response.Content.ReadFromJsonAsync<Policy>(Protocol.Json,ct);if(action=="confirm"){using var receipt=await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct),cancellationToken:ct);if(!receipt.RootElement.TryGetProperty("ok",out var ok)||ok.ValueKind!=JsonValueKind.True)throw new IOException("O portal não confirmou a configuração remota.");}return new Policy();
 }
}
