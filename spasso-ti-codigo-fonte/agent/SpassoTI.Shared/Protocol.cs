using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace SpassoTI.Shared;
public static class Protocol
{
    public const string PipeName = "SpassoTI.Monitor.v1";
    public const string ServiceName = "SpassoTIMonitor";
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull, MaxDepth = 16 };
    public static async Task<string> ReadLineAsync(Stream stream, CancellationToken ct)
    {
        var bytes = new List<byte>(); var buffer = new byte[1];
        while (await stream.ReadAsync(buffer, ct) > 0) { if (buffer[0] == 10) return Encoding.UTF8.GetString(bytes.ToArray()); bytes.Add(buffer[0]); if (bytes.Count > 16384) throw new IOException("Mensagem local muito grande."); }
        throw new IOException("Conexão local encerrada.");
    }
    public static async Task WriteAsync(Stream stream, object message, CancellationToken ct)
    { var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(message, Json) + "\n"); await stream.WriteAsync(bytes, ct); await stream.FlushAsync(ct); }
    public static async Task<ServiceReply> RequestAsync(string command, object? report = null, CancellationToken ct = default)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct); timeout.CancelAfter(TimeSpan.FromSeconds(5));
        using var pipe = new NamedPipeClientStream(".", PipeName, PipeDirection.InOut, PipeOptions.Asynchronous);
        await pipe.ConnectAsync(timeout.Token);
        ServicePipeIdentity.Validate(pipe);
        await WriteAsync(pipe, new { command, report }, timeout.Token);
        return JsonSerializer.Deserialize<ServiceReply>(await ReadLineAsync(pipe, timeout.Token), Json) ?? throw new IOException("Resposta local inválida.");
    }
}
public sealed class AgentReport
{
    public HardwareInfo? Hardware { get; set; }
    public string Status { get; set; } = "unavailable";
    public DateTimeOffset ObservedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? MeasuredAt { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
    public double? AccuracyMeters { get; set; }
    public string? Source { get; set; }
    public void Validate()
    {
        if (!new[] { "available", "denied", "disabled", "unavailable", "timeout", "error", "paused" }.Contains(Status)) throw new IOException("Estado local inválido.");
        if (Status == "available") {
            if (Latitude is not double lat || Longitude is not double lon || AccuracyMeters is not double accuracy || !double.IsFinite(lat) || !double.IsFinite(lon) || !double.IsFinite(accuracy) || Math.Abs(lat) > 90 || Math.Abs(lon) > 180 || accuracy <= 0 || accuracy > 20040000 || MeasuredAt == null) throw new IOException("Posição inválida.");
            if (!new[] { "WiFi", "Satellite", "Cellular", "IPAddress", "Obfuscated" }.Contains(Source)) throw new IOException("Origem local não permitida.");
        } else if (Latitude != null || Longitude != null || AccuracyMeters != null || MeasuredAt != null) throw new IOException("Estado sem posição não aceita coordenadas.");
    }
    public AgentReport Heartbeat() => new() { Status = Status, ObservedAt = DateTimeOffset.UtcNow, MeasuredAt = MeasuredAt, Latitude = Latitude, Longitude = Longitude, AccuracyMeters = AccuracyMeters, Source = Source };
}
public sealed class PipeRequest { public string? Command { get; set; } public AgentReport? Report { get; set; } }
public sealed record SupportRequest(string Id, string Kind, DateTimeOffset ExpiresAt);
public sealed class ReportReply { public List<SupportRequest> SupportRequests { get; set; } = []; }
public sealed class ServiceReply
{
    public bool Ok { get; set; }
    public List<SupportRequest> SupportRequests { get; set; } = [];
    public string? PortalUrl { get; set; }
    public DateTimeOffset? LastServerContact { get; set; }
    public string? LastError { get; set; }
    public string? Error { get; set; }
}
