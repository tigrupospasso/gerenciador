using System;using System.IO;using System.Net.Http;using System.Net.Http.Headers;using System.Diagnostics;using System.Security.Cryptography;using System.Collections.Generic;using System.Text.RegularExpressions;using System.Threading.Tasks;
internal static class RemoteInstaller {
 internal static async Task InstallAsync(Uri portal,string token,string folder,Action<string> progress){
  using(var policyClient=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(30)}){
   policyClient.DefaultRequestHeaders.Authorization=new AuthenticationHeaderValue("Bearer",token);
   using(var answer=await policyClient.GetAsync(new Uri(portal,"/api/agent/remote-config"))){if(answer.IsSuccessStatusCode){var policy=Program.Json.Deserialize<Dictionary<string,object>>(await answer.Content.ReadAsStringAsync());if(policy.ContainsKey("provider")&&Equals(policy["provider"],"ultravnc")){progress("Preparando acesso remoto corporativo automaticamente…");return;}}}
  }
  var lockPath=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),"SpassoTI","remote-access-operation.lock");
  FileStream operation=null;
  for(var attempt=0;attempt<120;attempt++){try{operation=new FileStream(lockPath,FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);break;}catch(IOException){await Task.Delay(500);}}
  if(operation==null)throw new IOException("A configuração remota está ocupada. Aguarde e tente novamente.");
  using(operation)await InstallCoreAsync(portal,token,folder,progress);
 }
 private static async Task InstallCoreAsync(Uri portal,string token,string folder,Action<string> progress){
  Dictionary<string,object> settings;
  using(var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(30)}){
   client.DefaultRequestHeaders.Authorization=new AuthenticationHeaderValue("Bearer",token);
   using(var response=await client.GetAsync(new Uri(portal,"/api/agent/remote-config"))){
    if(response.StatusCode==System.Net.HttpStatusCode.NotFound)return;
    response.EnsureSuccessStatusCode();settings=Program.Json.Deserialize<Dictionary<string,object>>(await response.Content.ReadAsStringAsync());
   }
  }
  if(!settings.ContainsKey("enabled")||!Equals(settings["enabled"],true))return;
  if(settings.ContainsKey("provider")&&Equals(settings["provider"],"ultravnc")){progress("Preparando acesso remoto corporativo na rede interna…");return;}
  var server=settings["server"] as string;var relay=settings["relay"] as string??"";var key=settings["key"] as string;
  if(server==null||!Regex.IsMatch(server,"^[a-zA-Z0-9.-]+(:[0-9]{1,5})?$")||(!string.IsNullOrEmpty(relay)&&!Regex.IsMatch(relay,"^[a-zA-Z0-9.-]+(:[0-9]{1,5})?$"))||key==null||!Regex.IsMatch(key,"^[A-Za-z0-9+/]{43}=$"))throw new IOException("Configuração RustDesk inválida no portal.");
  progress("Preparando RustDesk para o suporte remoto da empresa…");
  var installed=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"RustDesk","rustdesk.exe");
  if(!File.Exists(installed)){
   var manifest=Program.Resource("rustdesk.json");var url=new Uri((string)manifest["url"]);
   if(url.Scheme!="https"||url.Host!="github.com"||!url.AbsolutePath.StartsWith("/rustdesk/rustdesk/releases/download/",StringComparison.Ordinal))throw new IOException("Origem RustDesk inválida.");
   var download=Path.Combine(folder,"rustdesk-official.exe");
   using(var client=new HttpClient(){Timeout=TimeSpan.FromMinutes(5)})using(var response=await client.GetAsync(url,HttpCompletionOption.ResponseHeadersRead)){
    response.EnsureSuccessStatusCode();using(var input=await response.Content.ReadAsStreamAsync())using(var output=File.Create(download)){var buffer=new byte[65536];long total=0;int count;while((count=await input.ReadAsync(buffer,0,buffer.Length))>0){total+=count;if(total>67108864)throw new IOException("Pacote RustDesk excedeu o limite.");await output.WriteAsync(buffer,0,count);}}
   }
   using(var sha=SHA256.Create())using(var input=File.OpenRead(download))if(BitConverter.ToString(sha.ComputeHash(input)).Replace("-","").ToLowerInvariant()!=(string)manifest["sha256"])throw new IOException("A integridade do RustDesk não confere.");
   Run(download,"--silent-install",120000);
   for(var i=0;i<30&&!File.Exists(installed);i++)await Task.Delay(1000);
   if(!File.Exists(installed))throw new IOException("RustDesk não concluiu a instalação. O agente Spasso TI permanece instalado.");
  }
  Run(installed,"--install-service",30000);await Task.Delay(2000);
  Set(installed,"custom-rendezvous-server",server);Set(installed,"relay-server",relay);Set(installed,"api-server","");Set(installed,"key",key);Set(installed,"approve-mode","click");
  if(Run(installed,"--option custom-rendezvous-server",15000).Trim()!=server||Run(installed,"--option key",15000).Trim()!=key||Run(installed,"--option approve-mode",15000).Trim()!="click")throw new IOException("Não foi possível confirmar a configuração do RustDesk. Procure o TI para concluir a rede.");
 }
 private static void Set(string file,string option,string value){Run(file,"--option "+option+" \""+value+"\"",15000);}
 private static string Run(string file,string args,int timeout){
  using(var process=Process.Start(new ProcessStartInfo(file,args){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true})){
   var stdout=process.StandardOutput.ReadToEndAsync();var stderr=process.StandardError.ReadToEndAsync();if(!process.WaitForExit(timeout)){try{process.Kill();}catch{}throw new IOException("O componente RustDesk demorou para responder.");}
   if(!Task.WaitAll(new Task[]{stdout,stderr},timeout))throw new IOException("RustDesk manteve a saída de configuração aberta. O agente tentará concluir automaticamente.");if(process.ExitCode!=0)throw new IOException("RustDesk não concluiu a configuração ("+process.ExitCode+").");return stdout.Result;
  }
 }
}
