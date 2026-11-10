using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class Program
{
    internal static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 65536 };
    [STAThread] private static void Main()
    {
        Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new SetupWindow());
    }
    internal static Dictionary<string, object> Resource(string name) {
        using (var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (var reader=new StreamReader(stream)) return Json.Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
    }
}
internal sealed class SetupWindow : Form
{
    private readonly Button install = new Button();
    private readonly CheckBox consent = new CheckBox();
    private readonly Label status = new Label();
    private bool busy;
    private bool remoteSetupPending;
    public SetupWindow()
    {
        Text="Spasso TI — instalação";ClientSize=new Size(620,600);StartPosition=FormStartPosition.CenterScreen;FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;Font=new Font("Segoe UI",10);BackColor=Color.White;AutoScaleMode=AutoScaleMode.Dpi;
        using(var icon=Assembly.GetExecutingAssembly().GetManifestResourceStream("spasso-ti.ico"))Icon=new Icon(icon);
        var header=new Panel { BackColor=Color.FromArgb(12,50,115),Location=new Point(0,0),Size=new Size(620,138) };
        var logo=new PictureBox { Location=new Point(22,-48),Size=new Size(235,235),SizeMode=PictureBoxSizeMode.Zoom };
        using(var image=Assembly.GetExecutingAssembly().GetManifestResourceStream("logo-spasso.png"))using(var source=Image.FromStream(image))logo.Image=new Bitmap(source);
        header.Controls.Add(logo);
        header.Controls.Add(new Label { Text="SPASSO TI",Font=new Font("Segoe UI",19,FontStyle.Bold),ForeColor=Color.White,Location=new Point(320,43),Size=new Size(260,36) });
        header.Controls.Add(new Label { Text="GESTÃO DE EQUIPAMENTOS",ForeColor=Color.FromArgb(255,220,0),Font=new Font("Segoe UI",8),Location=new Point(322,83),Size=new Size(270,24) });
        var stripe=new Panel { BackColor=Color.FromArgb(255,220,0),Location=new Point(0,138),Size=new Size(620,4) };
        var heading=new Label { Text="Conecte este computador ao TI",Font=new Font("Segoe UI",17,FontStyle.Bold),ForeColor=Color.FromArgb(12,50,115),Location=new Point(30,167),Size=new Size(560,42) };
        var description=new Label { Text="Uma instalação. Inventário e status automáticos desde o início do Windows. A localização segue as permissões do usuário.",ForeColor=Color.FromArgb(75,92,117),Location=new Point(32,220),Size=new Size(550,60) };
        consent.Text="Autorizo o inventário, os dados de rede e sessões Windows e a localização permitida pelo Windows, incluindo estimativas por IP identificadas como aproximadas. Inclui o componente UltraVNC de suporte remoto corporativo. Administradores do portal poderão acessar a tela sem aceite por atendimento quando o acesso estiver habilitado pelo TI.";
        consent.Location=new Point(32,294);consent.Size=new Size(550,104);
        install.Text="Instalar e conectar";install.Location=new Point(32,418);install.Size=new Size(550,48);install.BackColor=Color.FromArgb(12,50,115);install.ForeColor=Color.White;install.FlatStyle=FlatStyle.Flat;install.FlatAppearance.BorderSize=0;
        status.Location=new Point(32,487);status.Size=new Size(550,92);status.ForeColor=Color.FromArgb(75,92,117);status.Text="É necessário acesso à internet e autorização de administrador. O instalador prepara os componentes necessários automaticamente.";
        install.Click+=async (sender,e)=>await BeginInstall();
        FormClosing+=(sender,e)=>{if(busy)e.Cancel=true;};
        Controls.AddRange(new Control[]{header,stripe,heading,description,consent,install,status});
    }
    private void Progress(string text) { BeginInvoke((Action)(()=>status.Text=text)); }
    private async Task BeginInstall()
    {
        if(!consent.Checked){status.Text="Leia e marque a autorização para continuar.";return;}
        install.Enabled=false;consent.Enabled=false;busy=true;install.Text="Preparando instalação…";
        try { await Task.Run((Func<Task>)InstallAsync);status.Text=remoteSetupPending?"Agente instalado. O acesso remoto está sendo concluído automaticamente; o portal mostrará o resultado. A localização segue as permissões do Windows.":"Instalação concluída. A janela do agente concluirá a permissão de localização no Windows.";install.Text="Concluído"; }
        catch(Exception error){status.Text="Não foi possível concluir: "+error.Message;install.Text="Tentar novamente";install.Enabled=true;consent.Enabled=true;}
        finally{busy=false;}
    }

    private static string SecureTemporaryDirectory()
    {
        var root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),"SpassoTI");
        Directory.CreateDirectory(root);
        if((File.GetAttributes(root)&FileAttributes.ReparsePoint)!=0)throw new IOException("Pasta de dados inválida.");
        var acl=new DirectorySecurity();acl.SetAccessRuleProtection(true,false);
        var admins=new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid,null);acl.SetOwner(admins);
        foreach(var sid in new[]{admins,new SecurityIdentifier(WellKnownSidType.LocalSystemSid,null)})acl.AddAccessRule(new FileSystemAccessRule(sid,FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));
        new DirectoryInfo(root).SetAccessControl(acl);
        var parent=Path.Combine(root,"Setup");Directory.CreateDirectory(parent);
        if((File.GetAttributes(parent)&FileAttributes.ReparsePoint)!=0)throw new IOException("Pasta de instalação inválida.");
        new DirectoryInfo(parent).SetAccessControl(acl);
        var folder=Path.Combine(parent,Guid.NewGuid().ToString("N"));Directory.CreateDirectory(folder);return folder;
    }
    private static bool HasRuntime()
    {
        using(var baseKey=RegistryKey.OpenBaseKey(RegistryHive.LocalMachine,RegistryView.Registry64))
        using(var key=baseKey.OpenSubKey(@"SOFTWARE\dotnet\Setup\InstalledVersions\x64\sharedfx\Microsoft.WindowsDesktop.App")){
            if(key==null)return false;
            return key.GetValueNames().Concat(key.GetSubKeyNames()).Any(name=>{Version v;return Version.TryParse(name,out v)&&v.Major==10&&v.Minor==0&&v.Build>=14;});
        }
    }
    private static void ExtractBundle(string folder)
    {
        using(var data=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
        using(var zip=new ZipArchive(data,ZipArchiveMode.Read)){
            foreach(var entry in zip.Entries) {
                if(entry.FullName.EndsWith("/"))continue;
                // The build packages only these two program files.
                var relative=entry.FullName.Replace('\\','/');
                if(relative!="SpassoTI.Agent.exe"&&relative!="service/SpassoTI.Service.exe")continue;
                var target=Path.Combine(folder,relative.Replace('/',Path.DirectorySeparatorChar));Directory.CreateDirectory(Path.GetDirectoryName(target));entry.ExtractToFile(target,false);
            }
        }
        if(!File.Exists(Path.Combine(folder,"SpassoTI.Agent.exe"))||!File.Exists(Path.Combine(folder,"service","SpassoTI.Service.exe")))throw new IOException("Pacote incompleto.");
    }
    private static string PendingPath { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),"SpassoTI","setup-pending.bin"); } }
    private static byte[] PendingEntropy { get { return Encoding.UTF8.GetBytes("SpassoTI.Setup.Pending.v1"); } }
    private static string CodeHash(string code) { using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(code))).Replace("-","").ToLowerInvariant(); }
    private static Dictionary<string,object> Pending(string code,Uri portal)
    {
        if(!File.Exists(PendingPath))return null;
        var bytes=ProtectedData.Unprotect(File.ReadAllBytes(PendingPath),PendingEntropy,DataProtectionScope.LocalMachine);
        var value=Program.Json.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(bytes));
        return (string)value["codeHash"]==CodeHash(code)&&(string)value["serverUrl"]==portal.GetLeftPart(UriPartial.Authority)?value:null;
    }
    private static void SavePending(string code,Uri portal,string token)
    {
        var json=Program.Json.Serialize(new{codeHash=CodeHash(code),serverUrl=portal.GetLeftPart(UriPartial.Authority),deviceToken=token});
        File.WriteAllBytes(PendingPath,ProtectedData.Protect(Encoding.UTF8.GetBytes(json),PendingEntropy,DataProtectionScope.LocalMachine));
    }
    private static async Task<string> ErrorMessage(HttpResponseMessage response,string fallback)
    {
        try { var value=Program.Json.Deserialize<Dictionary<string,object>>(await response.Content.ReadAsStringAsync());return value.ContainsKey("error")?(string)value["error"]:fallback; }
        catch { return fallback+" (HTTP "+(int)response.StatusCode+")."; }
    }
    private async Task InstallAsync()
    {
        if(!Environment.Is64BitOperatingSystem)throw new IOException("Este instalador exige Windows x64.");
        if(!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator))throw new IOException("Autorize a instalação com uma conta de administrador.");
        var file=Path.GetFileName(Application.ExecutablePath);
        var match=Regex.Match(file,@"^SpassoTI-([A-Za-z0-9_-]{43})(?: \(\d+\))?\.exe$");
        if(!match.Success)throw new IOException("Baixe o instalador pelo link de Cadastro rápido. Preserve o nome do arquivo.");
        var code=match.Groups[1].Value;
        var portal=new Uri((string)Program.Resource("portal.json")["origin"]);
        if(portal.Scheme!="https"||portal.UserInfo.Length>0||portal.AbsolutePath!="/")throw new IOException("Portal do instalador inválido.");
        var folder=SecureTemporaryDirectory();
        var config=Path.Combine(folder,"device.json");
        string token=null;bool resume=false;
        try {
            using(var client=new HttpClient(new HttpClientHandler { AllowAutoRedirect=false }) { Timeout=TimeSpan.FromMinutes(10) }) {
                var pending=Pending(code,portal);
                if(pending!=null){
                    token=pending["deviceToken"] as string;
                    if(token==null||!Regex.IsMatch(token,"^[A-Za-z0-9_-]{43}$"))throw new IOException("Credencial pendente inválida. Gere um novo link de atualização.");
                    using(var probe=new HttpRequestMessage(HttpMethod.Get,new Uri(portal,"/api/agent/connection"))){
                        probe.Headers.Authorization=new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",token);
                        using(var response=await client.SendAsync(probe)){if(!response.IsSuccessStatusCode)throw new IOException("A credencial pendente não é mais aceita. No portal, use Atualizar agente e gere outro link.");}
                    }
                    resume=true;Progress("Retomando a instalação já vinculada…");
                }else{
                    using(var response=await client.PostAsync(new Uri(portal,"/api/install/check"),new StringContent(Program.Json.Serialize(new{code=code}),Encoding.UTF8,"application/json"))){
                        if(!response.IsSuccessStatusCode)throw new IOException(await ErrorMessage(response,"Não foi possível validar o link antes da instalação"));
                    }
                }
                if(!HasRuntime()){
                    Progress("Preparando o componente oficial da Microsoft (.NET Desktop 10). Pode levar alguns minutos.");
                    var runtime=Program.Resource("runtime.json");var address=new Uri((string)runtime["url"]);
                    if(address.Scheme!="https"||address.Host!="builds.dotnet.microsoft.com")throw new IOException("Origem do runtime inválida.");
                    var runtimeFile=Path.Combine(folder,"desktop-runtime.exe");
                    using(var response=await client.GetAsync(address,HttpCompletionOption.ResponseHeadersRead)){
                        response.EnsureSuccessStatusCode();using(var output=File.Create(runtimeFile))await response.Content.CopyToAsync(output);
                    }
                    using(var sha=SHA512.Create())using(var input=File.OpenRead(runtimeFile)){
                        var checksum=BitConverter.ToString(sha.ComputeHash(input)).Replace("-","").ToLowerInvariant();
                        if(checksum!=(string)runtime["hash"])throw new IOException("A integridade do componente Microsoft não confere.");
                    }
                    var start=new ProcessStartInfo(runtimeFile,"/install /passive /norestart"){UseShellExecute=false};
                    using(var process=Process.Start(start)){process.WaitForExit();if(process.ExitCode!=0&&process.ExitCode!=3010)throw new IOException("O componente Microsoft não concluiu a instalação ("+process.ExitCode+").");}
                }
                Progress("Preparando o agente e vinculando ao portal…");ExtractBundle(folder);
                if(!resume){
                var existingPath=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),"SpassoTI","device.bin");
                Dictionary<string,object> existing=null;
                if(File.Exists(existingPath)){
                    var data=ProtectedData.Unprotect(File.ReadAllBytes(existingPath),Encoding.UTF8.GetBytes("SpassoTI.Service.Device.v1"),DataProtectionScope.LocalMachine);
                    existing=Program.Json.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(data));
                }
                var legacy=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SpassoTI","agent.env");
                if(existing==null&&File.Exists(legacy)){
                    var values=File.ReadAllLines(legacy).Select(line=>line.Split(new[]{'='},2)).Where(parts=>parts.Length==2).ToDictionary(parts=>parts[0].Trim(),parts=>parts[1].Trim());
                    if(values.ContainsKey("SERVER_URL")&&values.ContainsKey("DEVICE_TOKEN"))existing=new Dictionary<string,object>{{"serverUrl",values["SERVER_URL"]},{"deviceToken",values["DEVICE_TOKEN"]}};
                }
                if(existing!=null){
                    var previous=new Uri((string)existing["serverUrl"]);
                    if(previous.GetLeftPart(UriPartial.Authority)!=portal.GetLeftPart(UriPartial.Authority)){
                        var decision=MessageBox.Show("Este computador usa "+previous.GetLeftPart(UriPartial.Authority)+".\nMigrar o vínculo para "+portal.GetLeftPart(UriPartial.Authority)+"?\nA credencial antiga não será enviada ao novo servidor.","Spasso TI — migração de servidor",MessageBoxButtons.YesNo,MessageBoxIcon.Question);
                        if(decision!=DialogResult.Yes)throw new IOException("Migração cancelada. O vínculo atual foi preservado.");
                        existing=null;
                    }
                }
                if(existing!=null){
                    var existingServer=new Uri((string)existing["serverUrl"]);
                    if(existingServer.GetLeftPart(UriPartial.Authority)!=portal.GetLeftPart(UriPartial.Authority))throw new IOException("Este PC está vinculado a outro portal. A alteração exige manutenção do TI.");
                    token=(string)existing["deviceToken"];
                    if(!Regex.IsMatch(token,"^[A-Za-z0-9_-]{43}$"))throw new IOException("Vínculo atual inválido.");
                    using(var message=new HttpRequestMessage(HttpMethod.Post,new Uri(portal,"/api/agent/reinstall"))){
                        message.Headers.Authorization=new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",token);
                        message.Content=new StringContent(Program.Json.Serialize(new{code=code}),Encoding.UTF8,"application/json");
                        using(var response=await client.SendAsync(message)){
                            if(response.StatusCode==HttpStatusCode.Conflict){
                                var body=Program.Json.Serialize(new{code=code,name=Environment.MachineName,manufacturer="",model="",existingBinding=true});
                                using(var recovery=await client.PostAsync(new Uri(portal,"/api/agent/enroll"),new StringContent(body,Encoding.UTF8,"application/json"))){
                                    if(!recovery.IsSuccessStatusCode)throw new IOException(await ErrorMessage(recovery,"Não foi possível recuperar o vínculo"));
                                    var reply=Program.Json.Deserialize<Dictionary<string,object>>(await recovery.Content.ReadAsStringAsync());token=reply["token"] as string;
                                }
                            }else if(!response.IsSuccessStatusCode)throw new IOException(await ErrorMessage(response,"Não foi possível validar o vínculo existente"));
                        }
                    }
                }else{
                    var body=Program.Json.Serialize(new{code=code,name=Environment.MachineName,manufacturer="",model=""});
                    using(var response=await client.PostAsync(new Uri(portal,"/api/agent/enroll"),new StringContent(body,Encoding.UTF8,"application/json"))){
                        var reply=Program.Json.Deserialize<Dictionary<string,object>>(await response.Content.ReadAsStringAsync());
                        if(!response.IsSuccessStatusCode)throw new IOException(reply.ContainsKey("error")?(string)reply["error"]:"Vínculo recusado.");
                        token=reply["token"] as string;
                    }
                }
                }
                if(token==null||!Regex.IsMatch(token,"^[A-Za-z0-9_-]{43}$"))throw new IOException("Credencial recebida inválida.");
                SavePending(code,portal,token);
                File.WriteAllText(config,Program.Json.Serialize(new{serverUrl=portal.GetLeftPart(UriPartial.Authority),deviceToken=token,intervalSeconds=60,allowHttpLoopback=false}),new UTF8Encoding(false));
            }
            Progress("Instalando o serviço automático e concluindo a configuração…");
            var installed=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"SpassoTI","SpassoTI.Agent.exe");
            foreach(var running in Process.GetProcessesByName("SpassoTI.Agent")){
                using(running){if(string.Equals(running.MainModule.FileName,installed,StringComparison.OrdinalIgnoreCase)||running.MainModule.FileVersionInfo.ProductName=="SpassoTI.Agent"){running.Kill();running.WaitForExit(10000);}}
            }
            var executable=Path.Combine(folder,"SpassoTI.Agent.exe");
            using(var process=Process.Start(new ProcessStartInfo(executable,"--bootstrap-install \""+config+"\""){UseShellExecute=false})){
                process.WaitForExit();if(process.ExitCode!=0)throw new IOException("O serviço não foi instalado. Procure o TI; a credencial protegida foi preservada para diagnóstico.");
            }
            await RemoteInstaller.InstallAsync(portal,token,folder,Progress);
            Progress("Preparando e confirmando o acesso remoto. A primeira instalação pode levar alguns minutos…");
            var service=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"SpassoTI","service","SpassoTI.Service.exe");
            if(File.Exists(service))using(var setup=Process.Start(new ProcessStartInfo(service,"--complete-remote-setup"){UseShellExecute=false,CreateNoWindow=true})){
                if(!setup.WaitForExit(490000)){try{setup.Kill();}catch{}remoteSetupPending=true;}else remoteSetupPending=setup.ExitCode!=0;
            }
            if(File.Exists(PendingPath))File.Delete(PendingPath);
        }finally{
            // Remove the temporary credential only on successful consumption by the agent.
            // A failure retains it in the directory restricted to administrators/SYSTEM.
        }
    }
}




