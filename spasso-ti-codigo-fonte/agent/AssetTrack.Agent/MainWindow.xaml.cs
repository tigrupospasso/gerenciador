using SpassoTI.Shared;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Windows;
using Windows.Devices.Geolocation;

namespace AssetTrack.Agent;
public partial class MainWindow : Window
{
    private readonly HttpClient http = new(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(20) };
    private CancellationTokenSource? running;
    private Uri? endpoint;
    private string? deviceToken;
    private int interval = 60;
    private Task? loop;
    private long generation;
    private sealed record AgentCapabilities(bool LocationSources);
    private readonly string userConfig = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SpassoTI", "agent.env");
    public MainWindow() {
        InitializeComponent(); ComputerName.Text = "Este computador: " + Environment.MachineName;
        if (System.IO.File.Exists(userConfig) || System.IO.File.Exists(System.IO.Path.Combine(AppContext.BaseDirectory, ".env"))) {
            PairPanel.Visibility = Visibility.Collapsed;
            State.Text = "Configuração encontrada. Marque a autorização e clique em Iniciar.";
        }
        InitializeBackground();
        Closed += (_, _) => { running?.Cancel(); http.Dispose(); };
    }

    private void LoadConfig()
    {
        if (serviceMode) { endpoint = new Uri(new Uri(servicePortal!), "/api/agent/report"); deviceToken = null; interval = 60; return; }
        var pairedConfig = System.IO.File.Exists(userConfig);
        var path = pairedConfig ? userConfig : System.IO.Path.Combine(AppContext.BaseDirectory, ".env");
        var values = new Dictionary<string, string>(StringComparer.Ordinal);
        if (System.IO.File.Exists(path)) foreach (var line in System.IO.File.ReadLines(path)) {
            var s = line.Trim(); if (s.Length == 0 || s.StartsWith('#')) continue;
            var parts = s.Split('=', 2); if (parts.Length == 2) values[parts[0].Trim()] = parts[1].Trim();
        }
        string Get(string key, string fallback = "") => pairedConfig ? values.GetValueOrDefault(key, fallback) : Environment.GetEnvironmentVariable(key) ?? values.GetValueOrDefault(key, fallback);
        var root = new Uri(Get("SERVER_URL"), UriKind.Absolute);
        var allowLocal = Get("ALLOW_HTTP_LOOPBACK") == "true" && root.IsLoopback;
        if (root.Scheme != "https" && !(root.Scheme == "http" && allowLocal)) throw new Exception("Servidor exige HTTPS. HTTP só é aceito em loopback com ALLOW_HTTP_LOOPBACK=true.");
        if (root.AbsolutePath != "/" || !string.IsNullOrEmpty(root.UserInfo) || !string.IsNullOrEmpty(root.Query) || !string.IsNullOrEmpty(root.Fragment)) throw new Exception("SERVER_URL deve conter apenas protocolo, domínio e porta.");
        endpoint = new Uri(root, "/api/agent/report"); deviceToken = Get("DEVICE_TOKEN");
        if (!System.Text.RegularExpressions.Regex.IsMatch(deviceToken, "^[A-Za-z0-9_-]{43}$")) throw new Exception("DEVICE_TOKEN inválido. Copie o token gerado no painel.");
        interval = int.TryParse(Get("INTERVAL_SECONDS", "60"), out var n) ? Math.Clamp(n, 30, 3600) : 60;
    }
    private async void Start_Click(object sender, RoutedEventArgs e) { await StartTrackingAsync(false); }
    private async Task RunAsync(CancellationToken ct, long current, bool allowApproximate, bool background)
    {
        try {
            // Called by a foreground button on the UI thread, as required by Windows.
            var access = background ? (preferences.WindowsAllowed ? GeolocationAccessStatus.Allowed : GeolocationAccessStatus.Denied) : await Geolocator.RequestAccessAsync();
            if (!background) {
                preferences.Initialized = true; preferences.Authorized = true; preferences.Approximate = allowApproximate; preferences.WindowsAllowed = access == GeolocationAccessStatus.Allowed; SavePreferences(); if (serviceMode) ApplyManagedInterface();
                if (serviceMode && preferences.WindowsAllowed && Environment.GetCommandLineArgs().Contains("--configure-session")) { Hide(); ShowInTaskbar = false; tray?.ShowBalloonTip(2500, "Spasso TI", "Instalação concluída. A localização autorizada continua em segundo plano. Abra o ícone junto ao relógio para consultar ou pausar.", System.Windows.Forms.ToolTipIcon.Info); }
            }
            ct.ThrowIfCancellationRequested();
            if (access != GeolocationAccessStatus.Allowed) {
                var status = access == GeolocationAccessStatus.Denied ? "denied" : "unavailable";
                State.Text = "Localização não autorizada/disponível. Enviando somente status. Para autorizar, pause, abra Permissões do Windows e inicie novamente.";
                while (!ct.IsCancellationRequested) { await SendAsync(new { status, observedAt = DateTimeOffset.UtcNow }, ct); await Task.Delay(TimeSpan.FromSeconds(interval), ct); } return;
            }
            var locator = new Geolocator { DesiredAccuracy = PositionAccuracy.High };
            while (!ct.IsCancellationRequested) {
                object payload;
                try {
                    var position = await locator.GetGeopositionAsync(TimeSpan.FromSeconds(30), TimeSpan.FromSeconds(25));
                    ct.ThrowIfCancellationRequested();
                    var c = position.Coordinate;
                    var source = c.PositionSource;
                    var approximate = source is PositionSource.IPAddress or PositionSource.Obfuscated;
                    var measuredSource = source is PositionSource.WiFi or PositionSource.Satellite or PositionSource.Cellular;
                    var description = $"Origem: {source} · precisão informada: ±{c.Accuracy:F0} m · medição {c.Timestamp.LocalDateTime:g}.";
                    // A manually configured/default point or unknown origin is never presented as the PC's location.
                    if (!measuredSource && !(allowApproximate && approximate)) {
                        payload = new { status = "unavailable", observedAt = DateTimeOffset.UtcNow };
                        State.Text = description + (approximate ? " Estimativa não enviada. Para autorizar, pare e marque a opção de estimativa aproximada." : " Posição manual ou origem desconhecida: coordenadas não enviadas.");
                    } else {
                        payload = new { status = "available", observedAt = DateTimeOffset.UtcNow, measuredAt = c.Timestamp, latitude = c.Point.Position.Latitude, longitude = c.Point.Position.Longitude, accuracyMeters = c.Accuracy, source = source.ToString() };
                        State.Text = (approximate ? "ESTIMATIVA APROXIMADA. " : "Localização fornecida pelo Windows. ") + description;
                    }
                } catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
                catch (Exception ex) {
                    var status = ex is UnauthorizedAccessException ? "denied" : locator.LocationStatus switch { PositionStatus.Disabled => "disabled", PositionStatus.NotAvailable or PositionStatus.NoData => "unavailable", _ => ex.HResult == unchecked((int)0x800705B4) ? "timeout" : "error" };
                    payload = new { status, observedAt = DateTimeOffset.UtcNow };
                    State.Text = $"Sem localização: {status}. Nenhuma coordenada enviada.";
                }
                ct.ThrowIfCancellationRequested();
                await SendAsync(payload, ct);
                await Task.Delay(TimeSpan.FromSeconds(interval), ct);
            }
        } catch (OperationCanceledException) when (ct.IsCancellationRequested) { }
        catch (Exception) { if (current == generation) State.Text = "Falha ao acessar o serviço do Windows. Verifique as permissões e tente novamente."; }
    }
    private async Task SendAsync(object payload, CancellationToken ct)
    {
        try {
            if (serviceMode) {
                var reply = await Protocol.RequestAsync("report", payload, ct);
                if (!reply.Ok) throw new System.IO.IOException(reply.Error);
                Delivery.Text = "Serviço local recebeu o estado. " + (reply.LastError ?? (reply.LastServerContact is DateTimeOffset last ? "Último contato do portal: " + last.LocalDateTime.ToString("g") : "Aguardando confirmação do portal."));
                if (tray != null) tray.Text = "Spasso TI - agente de sessão ativo";
                return;
            }
            using var request = new HttpRequestMessage(HttpMethod.Post, endpoint);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", deviceToken);
            request.Content = JsonContent.Create(payload);
            using var response = await http.SendAsync(request, ct);
            ct.ThrowIfCancellationRequested();
            Delivery.Text = response.IsSuccessStatusCode ? $"Servidor confirmou recebimento às {DateTime.Now:T}." : $"Servidor recusou envio (HTTP {(int)response.StatusCode}). Verifique o token/relógio. Nova tentativa no próximo ciclo.";
        } catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch { Delivery.Text = "Sem confirmação do servidor. Verifique internet/HTTPS. Nova tentativa no próximo ciclo; sem fila local."; }
    }
    private async void Stop_Click(object sender, RoutedEventArgs e) { if (!serviceMode || ServiceInstaller.IsAdministrator) await PauseTrackingAsync(); }
    private async void Settings_Click(object sender, RoutedEventArgs e)
    {
        try { await Windows.System.Launcher.LaunchUriAsync(new Uri("ms-settings:privacy-location")); }
        catch { State.Text = "Abra Configurações > Privacidade e segurança > Localização."; }
    }
}

