using System.Diagnostics;
using System.Text.RegularExpressions;
namespace SpassoTI.Shared;
public static class RustDeskClient
{
 public static string? Executable() {
  foreach(var folder in new[]{Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86)}){
   var file=Path.Combine(folder,"RustDesk","rustdesk.exe");if(File.Exists(file))return file;
  }return null;
 }
 public static string ReadId(){
  var file=Executable();if(file==null)return "";
  try{using var process=Process.Start(new ProcessStartInfo(file,"--get-id"){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true});if(process==null)return "";
   var output=process.StandardOutput.ReadToEndAsync();var errors=process.StandardError.ReadToEndAsync();if(!process.WaitForExit(3000)){process.Kill();return "";}
   if(!output.Wait(1500))return "";var value=output.GetAwaiter().GetResult().Trim();return Regex.IsMatch(value,"^[0-9]{6,16}$")?value:"";
  }catch{return "";}
 }
}
