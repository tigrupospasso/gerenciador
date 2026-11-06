using System.ServiceProcess;
using System.Text.Json;
using SpassoTI.Shared;
using SpassoTI.Service;

if (args.Length == 2 && args[0] == "--inventory-test") { await File.WriteAllTextAsync(args[1], JsonSerializer.Serialize(HardwareReader.Read(), Protocol.Json)); return; }
if ((args.Length == 2 || args.Length == 3) && args[0] == "--console-test") {
    // Explicit developer test mode: no SCM install, protected machine files or geolocation.
    var configuration = JsonSerializer.Deserialize<MachineConfig>(await File.ReadAllTextAsync(args[1]), Protocol.Json) ?? throw new IOException("Configuração de teste ausente.");
    using var stop = new CancellationTokenSource(); Console.CancelKeyPress += (_, e) => { e.Cancel = true; stop.Cancel(); };
    Console.WriteLine("Spasso TI — serviço em teste local, sem instalação.");
    await new MonitorEngine(configuration, testMode: true, testPipeName: args.Length == 3 ? args[2] : null).RunAsync(stop.Token);
} else {
    ServiceBase.Run(new TrackingService());
}
sealed class TrackingService : ServiceBase
{
    private CancellationTokenSource? cancellation; private Task? task;
    public TrackingService() { ServiceName = Protocol.ServiceName; CanStop = true; AutoLog = true; }
    protected override void OnStart(string[] args) { var config = MachineConfig.LoadProtected(); cancellation = new(); task = new MonitorEngine(config).RunAsync(cancellation.Token); _ = task.ContinueWith(_ => Environment.Exit(1), TaskContinuationOptions.OnlyOnFaulted); }
    protected override void OnStop() { cancellation?.Cancel(); try { task?.Wait(TimeSpan.FromSeconds(10)); } catch (AggregateException) { } cancellation?.Dispose(); }
}
