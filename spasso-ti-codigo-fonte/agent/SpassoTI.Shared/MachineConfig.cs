using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace SpassoTI.Shared;
public sealed class MachineConfig
{
    public string ServerUrl { get; set; } = "";
    public string DeviceToken { get; set; } = "";
    public int IntervalSeconds { get; set; } = 60;
    public bool AllowHttpLoopback { get; set; }
    public static string DataFolder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "SpassoTI");
    public static string ConfigPath => Path.Combine(DataFolder, "device.bin");
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("SpassoTI.Service.Device.v1");
    public Uri Validate()
    {
        var root = new Uri(ServerUrl, UriKind.Absolute);
        if (root.Scheme != "https" && !(AllowHttpLoopback && root.Scheme == "http" && root.IsLoopback)) throw new IOException("O portal precisa usar HTTPS.");
        if (root.AbsolutePath != "/" || root.UserInfo.Length != 0 || root.Query.Length != 0 || root.Fragment.Length != 0 || !Regex.IsMatch(DeviceToken, "^[A-Za-z0-9_-]{43}$")) throw new IOException("Configuração de dispositivo inválida.");
        if (IntervalSeconds < 30 || IntervalSeconds > 3600) throw new IOException("Intervalo inválido.");
        return root;
    }
    public static MachineConfig LoadProtected()
    {
        var data = ProtectedData.Unprotect(File.ReadAllBytes(ConfigPath), Entropy, DataProtectionScope.LocalMachine);
        var config = JsonSerializer.Deserialize<MachineConfig>(data, Protocol.Json) ?? throw new IOException("Configuração ausente."); config.Validate(); return config;
    }
    public void SaveProtected()
    {
        Validate(); Directory.CreateDirectory(DataFolder);
        if ((File.GetAttributes(DataFolder) & FileAttributes.ReparsePoint) != 0) throw new IOException("A pasta de dados não pode ser um link.");
        var acl = new DirectorySecurity(); acl.SetAccessRuleProtection(true, false);
        var admin = new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null); acl.SetOwner(admin);
        foreach (var sid in new[] { admin, new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null) }) acl.AddAccessRule(new FileSystemAccessRule(sid, FileSystemRights.FullControl, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
        new DirectoryInfo(DataFolder).SetAccessControl(acl);
        var data = ProtectedData.Protect(JsonSerializer.SerializeToUtf8Bytes(this, Protocol.Json), Entropy, DataProtectionScope.LocalMachine);
        var temporary = Path.Combine(DataFolder, Guid.NewGuid().ToString("N") + ".tmp");
        using (var file = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None)) file.Write(data);
        File.Move(temporary, ConfigPath, true);
    }
}
