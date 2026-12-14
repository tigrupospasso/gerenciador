using System.Globalization;
using System.Management;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;

namespace SpassoTI.Shared;
public sealed class HardwareInfo
{
    public DateTimeOffset CollectedAt { get; set; } = DateTimeOffset.UtcNow;
    public string RemoteAccessState { get; set; } = "";
    public string RemoteAccessError { get; set; } = "";
    public string RustdeskId { get; set; } = "";
    public string Hostname { get; set; } = Environment.MachineName;
    public string Manufacturer { get; set; } = "";
    public string Model { get; set; } = "";
    public string Serial { get; set; } = "";
    public string SerialSource { get; set; } = "";
    public string SerialStatus { get; set; } = "";
    public string SystemUuid { get; set; } = "";
    public string BaseboardSerial { get; set; } = "";
    public string BiosVersion { get; set; } = "";
    public string OsName { get; set; } = "";
    public string OsVersion { get; set; } = "";
    public string OsBuild { get; set; } = "";
    public string Cpu { get; set; } = "";
    public string AgentVersion { get; set; } = "0.12.0";
    public long? RamBytes { get; set; }
    public List<DiskInfo> Disks { get; set; } = [];
    public List<AdapterInfo> Network { get; set; } = [];
    public List<SessionInfo> Sessions { get; set; } = [];
    public List<string> Errors { get; set; } = [];
}
public sealed record DiskInfo(string Name, long SizeBytes, long FreeBytes);
public sealed record AdapterInfo(string Name, string Mac, List<string> Addresses);
public sealed record SessionInfo(string User, int SessionId, string State);
public static class HardwareReader
{
    private static HardwareInfo? cached;
    private static DateTimeOffset refreshed;
    private static readonly object gate = new();
    private static string Value(ManagementBaseObject row, string key) { var value = Convert.ToString(row[key], CultureInfo.InvariantCulture)?.Trim() ?? ""; return value.Length > 160 ? value[..160] : value; }
    private static void Query(string sql, Action<ManagementBaseObject> use, HardwareInfo info, string label)
    {
        try { using var search = new ManagementObjectSearcher(@"root\cimv2", sql, new System.Management.EnumerationOptions { Timeout = TimeSpan.FromSeconds(5) }); using var rows = search.Get(); foreach (ManagementBaseObject row in rows) { using (row) use(row); break; } }
        catch (Exception) { info.Errors.Add(label + ": leitura indisponível."); }
    }
    public static string CleanIdentifier(string value)
    {
        value = value.Trim();
        var lower = value.ToLowerInvariant();
        if (lower.Length == 0 || new[] { "default string", "to be filled by o.e.m.", "to be filled by oem", "unknown", "none", "not applicable", "not specified", "system serial number", "serial number", "o.e.m." }.Contains(lower)) return "";
        var compact = new string(lower.Where(char.IsLetterOrDigit).ToArray());
        if (compact.Length == 0 || compact.All(c => c == '0') || compact.All(c => c == 'f')) return "";
        return value.Length > 160 ? value[..160] : value;
    }
    public static (string Serial, string Source) SelectSerial(string bios, string product, string chassis)
    {
        foreach (var candidate in new[] { (bios, "BIOS"), (product, "SystemProduct"), (chassis, "Chassis") }) {
            var value = CleanIdentifier(candidate.Item1); if (value.Length > 0) return (value, candidate.Item2);
        }
        return ("", "");
    }
    public static HardwareInfo Read()
    {
        lock (gate) {
            if (cached == null || DateTimeOffset.UtcNow - refreshed > TimeSpan.FromHours(1)) {
                cached = new();
                Query("SELECT Manufacturer,Model,TotalPhysicalMemory FROM Win32_ComputerSystem", r => { cached.Manufacturer = Value(r,"Manufacturer"); cached.Model = Value(r,"Model"); if (long.TryParse(Value(r,"TotalPhysicalMemory"), out var bytes)) cached.RamBytes = bytes; }, cached, "Fabricante/modelo/memória");
                Query("SELECT SerialNumber,SMBIOSBIOSVersion FROM Win32_BIOS", r => { cached.Serial = Value(r,"SerialNumber"); cached.BiosVersion = Value(r,"SMBIOSBIOSVersion"); }, cached, "BIOS e série");
                Query("SELECT Caption,Version,BuildNumber FROM Win32_OperatingSystem", r => { cached.OsName = Value(r,"Caption"); cached.OsVersion = Value(r,"Version"); cached.OsBuild = Value(r,"BuildNumber"); }, cached, "Sistema operacional");
                Query("SELECT Name FROM Win32_Processor", r => cached.Cpu = Value(r,"Name"), cached, "Processador");
                string productSerial = "", chassisSerial = "";
                Query("SELECT IdentifyingNumber,UUID FROM Win32_ComputerSystemProduct", r => { productSerial = Value(r,"IdentifyingNumber"); cached.SystemUuid = CleanIdentifier(Value(r,"UUID")); }, cached, "Identificação do sistema");
                Query("SELECT SerialNumber FROM Win32_SystemEnclosure", r => chassisSerial = Value(r,"SerialNumber"), cached, "Serial do chassi");
                Query("SELECT SerialNumber FROM Win32_BaseBoard", r => cached.BaseboardSerial = CleanIdentifier(Value(r,"SerialNumber")), cached, "Serial da placa-mãe");
                var serial = SelectSerial(cached.Serial, productSerial, chassisSerial);
                cached.Serial = serial.Serial; cached.SerialSource = serial.Source;
                cached.SerialStatus = cached.Serial.Length > 0 ? "available" : "not-provided";
                if (cached.Serial.Length == 0) cached.Errors.Add("Serial do equipamento não disponível em BIOS, identificação do sistema ou chassi. Confira a etiqueta física.");
                refreshed = DateTimeOffset.UtcNow;
            }
            var result = System.Text.Json.JsonSerializer.Deserialize<HardwareInfo>(System.Text.Json.JsonSerializer.Serialize(cached, Protocol.Json), Protocol.Json)!;
            result.CollectedAt = DateTimeOffset.UtcNow;
            result.RustdeskId = ""; // Current remote support does not launch legacy clients during inventory.
            try {
                foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces().Where(n => n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType != NetworkInterfaceType.Loopback).Take(32)) {
                    var ips = adapter.GetIPProperties().UnicastAddresses.Where(a => a.Address.AddressFamily is AddressFamily.InterNetwork or AddressFamily.InterNetworkV6).Select(a => a.Address.ToString().Split('%')[0]).Distinct().Take(32).ToList();
                    if (ips.Count > 0) result.Network.Add(new(adapter.Name.Length > 160 ? adapter.Name[..160] : adapter.Name, adapter.GetPhysicalAddress().ToString(), ips));
                }
            } catch (Exception) { result.Errors.Add("Rede: leitura indisponível."); }
            try { foreach (var drive in DriveInfo.GetDrives().Where(d => d.DriveType == DriveType.Fixed && d.IsReady).Take(32)) result.Disks.Add(new(drive.Name, drive.TotalSize, drive.AvailableFreeSpace)); }
            catch (Exception) { result.Errors.Add("Armazenamento: leitura indisponível."); }
            try { result.Sessions = ReadSessions(); } catch (Exception) { result.Errors.Add("Sessões Windows: leitura indisponível."); }
            return result;
        }
    }
    [StructLayout(LayoutKind.Sequential)] private struct Session { public int Id; public IntPtr Station; public int State; }
    [DllImport("wtsapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern bool WTSEnumerateSessionsW(IntPtr server, int reserved, int version, out IntPtr sessions, out int count);
    [DllImport("wtsapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern bool WTSQuerySessionInformationW(IntPtr server, int id, int field, out IntPtr data, out int size);
    [DllImport("wtsapi32.dll")] private static extern void WTSFreeMemory(IntPtr data);
    private static string SessionValue(int id, int field) {
        if (!WTSQuerySessionInformationW(IntPtr.Zero,id,field,out var data,out _)) return "";
        try { return Marshal.PtrToStringUni(data) ?? ""; } finally { WTSFreeMemory(data); }
    }
    private static List<SessionInfo> ReadSessions() {
        if (!WTSEnumerateSessionsW(IntPtr.Zero,0,1,out var data,out var count)) throw new IOException("Sessões indisponíveis.");
        try {
            var result = new List<SessionInfo>(); var size = Marshal.SizeOf<Session>();
            for(var index = 0; index < count && result.Count < 64; index++) {
                var session = Marshal.PtrToStructure<Session>(IntPtr.Add(data,index * size));
                if (session.State is not (0 or 4)) continue;
                var user = SessionValue(session.Id,5); if (user.Length == 0) continue;
                var domain = SessionValue(session.Id,7); var account = domain.Length > 0 ? domain + "\\" + user : user;
                result.Add(new(account.Length > 160 ? account[..160] : account,session.Id,session.State == 0 ? "Ativa" : "Desconectada"));
            } return result;
        } finally { WTSFreeMemory(data); }
    }
}

