using System.Diagnostics;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using SpassoTI.Shared;
namespace SpassoTI.Service;
internal static class RemoteAccessSync
{
 private sealed class Policy { public Policy() {} public bool Enabled { get; set; } public string Revision { get; set; } = ""; public string Password { get; set; } = ""; }
 private static readonly string Marker=Path.Combine(MachineConfig.DataFolder,"remote-access-revision.txt");
 internal static async Task ApplyAsync(HttpClient client,MachineConfig config,CancellationToken ct){
  FileStream operation;
  try{operation=new FileStream(Path.Combine(MachineConfig.DataFolder,"remote-access-operation.lock"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);}catch(IOException){return;}
  using var operationLease=operation;
  var policy=await Call(client,config,"provision",new{},ct);if(policy==null)return;
  var file=RustDeskClient.Executable();
  if(!policy.Enabled){if(file!=null&&File.Exists(Marker)){await Option(file,"approve-mode","click",ct);File.Delete(Marker);}return;}
  if(!Guid.TryParse(policy.Revision,out _)||!Regex.IsMatch(policy.Password,"^[A-Za-z0-9_-]{32}$"))throw new IOException("Política de acesso remoto inválida.");
  try{
   if(file==null){await Call(client,config,"error",new{revision=policy.Revision,error="rustdesk_not_installed"},ct);return;}
   var revision=File.Exists(Marker)?await File.ReadAllTextAsync(Marker,ct):"";
   var approve=(await Run(file,new[]{"--option","approve-mode"},ct)).Trim();
   var verification=(await Run(file,new[]{"--option","verification-method"},ct)).Trim();
   if(revision!=policy.Revision||approve!="password"||verification!="use-permanent-password"){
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
   await Call(client,config,"confirm",new{revision=policy.Revision,rustdeskId=id},ct);
  }catch(OperationCanceledException) when(ct.IsCancellationRequested){throw;}
  catch{try{if(file!=null)await Option(file,"approve-mode","click",ct);await Call(client,config,"error",new{revision=policy.Revision,error="configuration_failed"},ct);}catch{} }
 }
 private static Task<string> Option(string file,string key,string value,CancellationToken ct)=>Run(file,new[]{"--option",key,value},ct);
 private static async Task<string> Run(string file,string[] args,CancellationToken ct){
  var start=new ProcessStartInfo(file){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true};foreach(var arg in args)start.ArgumentList.Add(arg);
  using var process=Process.Start(start)??throw new IOException("RustDesk indisponível.");
  var output=process.StandardOutput.ReadToEndAsync(ct);var errors=process.StandardError.ReadToEndAsync(ct);
  using var timeout=CancellationTokenSource.CreateLinkedTokenSource(ct);timeout.CancelAfter(TimeSpan.FromSeconds(12));
  try{await process.WaitForExitAsync(timeout.Token);}catch{try{process.Kill();}catch{}throw;}
  var value=await output;await errors;if(process.ExitCode!=0)throw new IOException("Configuração do RustDesk não concluída.");return value;
 }
 private static async Task<Policy?> Call(HttpClient client,MachineConfig config,string action,object body,CancellationToken ct){
  using var request=new HttpRequestMessage(HttpMethod.Post,new Uri(config.Validate(),"/api/agent/remote-access/"+action));request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",config.DeviceToken);request.Content=JsonContent.Create(body,options:Protocol.Json);
  using var response=await client.SendAsync(request,ct);if(response.StatusCode==System.Net.HttpStatusCode.NotFound)return null;response.EnsureSuccessStatusCode();return action=="provision"?await response.Content.ReadFromJsonAsync<Policy>(Protocol.Json,ct):new Policy();
 }
}
