using System.IO.Pipes;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text.Json;
using SpassoTI.Shared;

namespace SpassoTI.Service;
public sealed class MonitorEngine
{
    private readonly MachineConfig config;
    private readonly bool testMode;
    private readonly string pipeName;
    private readonly object gate = new();
    private readonly SemaphoreSlim signal = new(0, 1);
    private AgentReport? latest;
    private DateTimeOffset latestReceived;
    private DateTimeOffset? lastServerContact;
    private string? lastError;
    private readonly List<SupportRequest> support = [];
    public MonitorEngine(MachineConfig configuration, bool testMode = false, string? testPipeName = null) { configuration.Validate(); config = configuration; this.testMode = testMode; pipeName = testMode && testPipeName != null ? testPipeName : Protocol.PipeName; }
    public async Task RunAsync(CancellationToken ct)
    {
        using var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(20) };
        using var receiving = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var receiver = ReceiveAsync(receiving.Token);Task? remoteTask=null;var internetRemote=testMode?Task.CompletedTask:InternetRemote.Run(config,receiving.Token);
        try {
            while (!ct.IsCancellationRequested) {
                if (receiver.IsFaulted) await receiver;
                AgentReport payload;
                lock (gate) payload = latest != null && DateTimeOffset.UtcNow - latestReceived < TimeSpan.FromSeconds(150) ? latest.Heartbeat() : new AgentReport { Status = "waiting-session" };
                payload.Hardware = await Task.Run(HardwareReader.Read, ct);
                payload.Hardware.RemoteAccessState=RemoteAccessSync.LastState;payload.Hardware.RemoteAccessError=RemoteAccessSync.LastError;
                try {
                    using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(config.Validate(), "/api/agent/report"));
                    request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", config.DeviceToken); request.Content = JsonContent.Create(payload, options: Protocol.Json);
                    using var response = await client.SendAsync(request, ct);
                    if (response.IsSuccessStatusCode) {
                        var answer = await response.Content.ReadFromJsonAsync<ReportReply>(Protocol.Json, ct);
                        lock (gate) { support.RemoveAll(r => r.ExpiresAt < DateTimeOffset.UtcNow); foreach (var item in answer?.SupportRequests ?? []) if ((item.Kind == "quick-assist" || item.Kind == "rustdesk") && item.ExpiresAt > DateTimeOffset.UtcNow && !support.Any(r => r.Id == item.Id)) support.Add(item); }
                    }
                    lock (gate) { if (response.IsSuccessStatusCode) { lastServerContact = DateTimeOffset.UtcNow; lastError = null; } else lastError = "HTTP " + (int)response.StatusCode; }
                } catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
                catch (Exception) { lock (gate) lastError = "Sem confirmação HTTPS do portal. Nova tentativa automática."; }
                if(!testMode&&(remoteTask==null||remoteTask.IsCompleted))remoteTask=Task.Run(async()=>{try{await RemoteAccessSync.ApplyAsync(client,config,ct);}catch{}},ct);
                await signal.WaitAsync(TimeSpan.FromSeconds(config.IntervalSeconds), ct);
            }
        } catch (OperationCanceledException) when (ct.IsCancellationRequested) { }
        finally { receiving.Cancel();try{await internetRemote;}catch{}if(remoteTask!=null)try{await remoteTask;}catch{}receiving.Cancel(); try { await receiver; } catch (OperationCanceledException) { } }
    }
    private NamedPipeServerStream NewPipe()
    {
        if (testMode) return new NamedPipeServerStream(pipeName, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
        var security = new PipeSecurity(); security.SetAccessRuleProtection(true, false);
        security.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid, null), PipeAccessRights.FullControl, AccessControlType.Deny));
        security.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.BuiltinUsersSid, null), PipeAccessRights.ReadWrite, AccessControlType.Allow));
        foreach (var type in new[] { WellKnownSidType.LocalSystemSid, WellKnownSidType.BuiltinAdministratorsSid }) security.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(type, null), PipeAccessRights.FullControl, AccessControlType.Allow));
        return NamedPipeServerStreamAcl.Create(pipeName, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous, 0, 0, security);
    }
    private async Task ReceiveAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested) {
            using var pipe = NewPipe();
            await pipe.WaitForConnectionAsync(ct);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct); timeout.CancelAfter(TimeSpan.FromSeconds(5));
            try {
                var request = JsonSerializer.Deserialize<PipeRequest>(await Protocol.ReadLineAsync(pipe, timeout.Token), Protocol.Json) ?? throw new IOException("Requisição inválida.");
                if (request.Command == "report") {
                    var report = request.Report ?? throw new IOException("Relatório ausente."); report.Validate();
                    lock (gate) { latest = report; latestReceived = DateTimeOffset.UtcNow; }
                    if (signal.CurrentCount == 0) { try { signal.Release(); } catch (SemaphoreFullException) { } }
                } else if (request.Command is not ("status" or "poll-support")) throw new IOException("Comando local não permitido.");
                ServiceReply reply; lock (gate) { support.RemoveAll(r => r.ExpiresAt < DateTimeOffset.UtcNow); reply = new() { Ok = true, PortalUrl = config.ServerUrl, LastServerContact = lastServerContact, LastError = lastError, SupportRequests = request.Command == "poll-support" ? support.ToList() : [] }; if (request.Command == "poll-support") support.Clear(); }
                await Protocol.WriteAsync(pipe, reply, timeout.Token);
            } catch (Exception) when (!ct.IsCancellationRequested) {
                try { await Protocol.WriteAsync(pipe, new ServiceReply { Ok = false, Error = "Mensagem local recusada." }, timeout.Token); } catch (Exception) { }
            }
        }
    }
}
