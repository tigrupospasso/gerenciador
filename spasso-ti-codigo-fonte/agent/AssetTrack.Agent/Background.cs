using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Windows;
using SpassoTI.Shared;
using Forms = System.Windows.Forms;

namespace AssetTrack.Agent;
public partial class MainWindow
{
    private sealed class SessionPreferences { public SessionPreferences() { } public bool Initialized { get; set; } public bool Authorized { get; set; } public bool Approximate { get; set; } public bool WindowsAllowed { get; set; } }
    private sealed record InstallCapabilities(bool BackgroundHeartbeat);
    private SessionPreferences preferences = new();
    private readonly string preferencesPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SpassoTI", "session.json");
    private Forms.NotifyIcon? tray;
    private bool serviceMode, exitRequested, startPending, trackingRequested;
    private bool MaintenanceMode => ServiceInstaller.IsAdministrator && Environment.GetCommandLineArgs().Contains("--setup");
    private string? servicePortal;
    private void SavePreferences() { Directory.CreateDirectory(Path.GetDirectoryName(preferencesPath)!); File.WriteAllText(preferencesPath, JsonSerializer.Serialize(preferences)); }
    private void InitializeBackground()
    {
        try { if (File.Exists(preferencesPath)) preferences = JsonSerializer.Deserialize<SessionPreferences>(File.ReadAllText(preferencesPath)) ?? new(); } catch (Exception) { preferences = new(); }
        Consent.IsChecked = preferences.Authorized; Approximate.IsChecked = preferences.Approximate;
        if (ServiceInstaller.Installed && !MaintenanceMode) ApplyManagedInterface();
        var menu = new Forms.ContextMenuStrip();
        menu.Items.Add("Abrir Spasso TI", null, (_, _) => Dispatcher.Invoke(OpenAgentWindow));
        if (MaintenanceMode) {
        menu.Items.Add("Pausar localização", null, (_, _) => Dispatcher.Invoke(async () => await PauseTrackingAsync()));
        menu.Items.Add("Retomar localização", null, (_, _) => Dispatcher.Invoke(async () => { OpenAgentWindow(); await StartTrackingAsync(false); }));
        menu.Items.Add("Sair do agente de localização", null, (_, _) => Dispatcher.Invoke(() => { exitRequested = true; System.Windows.Application.Current.Shutdown(); }));
        }
        tray = new Forms.NotifyIcon { Icon = System.Drawing.SystemIcons.Information, Text = "Spasso TI - agente de localização", Visible = true, ContextMenuStrip = menu };
        tray.DoubleClick += (_, _) => Dispatcher.Invoke(OpenAgentWindow);
        Closed += (_, _) => { tray.Visible = false; tray.Dispose(); };
        System.Windows.Application.Current.SessionEnding += (_, _) => exitRequested = true;
        Consent.Unchecked += (_, _) => { preferences.Initialized = true; preferences.Authorized = false; SavePreferences(); };
        Loaded += async (_, _) => await InitializeSessionAsync();
    }
    private void OpenAgentWindow() { ShowInTaskbar = true; Show(); WindowState = System.Windows.WindowState.Normal; Activate(); }
    protected override void OnClosing(CancelEventArgs e)
    {
        if (!exitRequested && (serviceMode || ServiceInstaller.Installed)) {
            e.Cancel = true; preferences.Initialized = true; SavePreferences(); Hide(); ShowInTaskbar = false;
            tray?.ShowBalloonTip(2500, "Spasso TI", "O agente continua na área de notificação. A janela foi minimizada. O monitoramento corporativo continua ativo. Procure o TI para manutenção.", Forms.ToolTipIcon.Info);
        }
        base.OnClosing(e);
    }
    private async Task InitializeSessionAsync()
    {
        var startup = Environment.GetCommandLineArgs().Contains("--session-agent");
        if (startup && preferences.Initialized) { Hide(); ShowInTaskbar = false; }
        var attempts = ServiceInstaller.Installed ? 6 : 1;
        for (var attempt = 0; attempt < attempts; attempt++) {
            try { var reply = await Protocol.RequestAsync("status"); if (reply.Ok) { serviceMode = true; servicePortal = reply.PortalUrl; PairPanel.Visibility = Visibility.Collapsed; ServiceState.Text = "Serviço Windows ativo. Status é enviado mesmo antes do login."; break; } } catch (Exception) { }
            if (attempt + 1 < attempts) await Task.Delay(1500);
        }
        if (serviceMode) {
            ApplyManagedInterface();
            StartSupportPolling();
            if (Environment.GetCommandLineArgs().Contains("--configure-session")) { OpenAgentWindow(); if (preferences.Authorized) await StartTrackingAsync(false); }
            else if (startup && preferences.Authorized) await StartTrackingAsync(true);
            else if (startup && !preferences.Initialized) { OpenAgentWindow(); State.Text = "Autorize uma vez a coleta de localização para este usuário Windows. O serviço já envia o status do computador."; }
        } else if (startup) { OpenAgentWindow(); State.Text = "O serviço de monitoramento não respondeu. Solicite ao TI verificar o serviço SpassoTIMonitor."; }
    }
    private async void InstallService_Click(object sender, RoutedEventArgs e)
    {
        if (!ServiceInstaller.IsAdministrator) { State.Text = "Feche esta janela, extraia todo o pacote e execute INSTALAR.cmd para instalar como administrador."; return; }
        if (Consent.IsChecked != true) { State.Text = "Leia e marque a autorização de monitoramento antes de instalar."; return; }
        InstallButton.IsEnabled = false;
        try {
            MachineConfig configuration;
            if (serviceMode) configuration = MachineConfig.LoadProtected();
            else { LoadConfig(); configuration = new() { ServerUrl = new Uri(endpoint!.GetLeftPart(UriPartial.Authority)).ToString(), DeviceToken = deviceToken!, IntervalSeconds = interval, AllowHttpLoopback = endpoint.Scheme == "http" }; }
            using var check = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(60) };
            var capabilities = await check.GetFromJsonAsync<InstallCapabilities>(new Uri(configuration.Validate(), "/api/agent/capabilities"));
            if (capabilities?.BackgroundHeartbeat != true) throw new IOException("Atualize primeiro o portal para a versão 0.6.");
            trackingRequested = false; running?.Cancel(); if (loop != null) await loop;
            State.Text = "Instalando serviço automático e componente de sessão. Aguarde...";
            await Task.Run(() => ServiceInstaller.Install(configuration));
            preferences.Initialized = true; preferences.Authorized = true; preferences.Approximate = Approximate.IsChecked == true; preferences.WindowsAllowed = false; SavePreferences();
            if (File.Exists(userConfig)) File.Delete(userConfig);
            State.Text = "Serviço instalado. Abrindo a cópia permanente para concluir a autorização de localização.";
            Process.Start(new ProcessStartInfo(ServiceInstaller.AgentPath, "--configure-session") { UseShellExecute = true });
            exitRequested = true; System.Windows.Application.Current.Shutdown();
        } catch (Exception ex) { State.Text = "Instalação não concluída: " + ex.Message; }
        finally { InstallButton.IsEnabled = true; }
    }
    private async Task StartTrackingAsync(bool background)
    {
        if (startPending || loop is { IsCompleted: false }) return;
        if (Consent.IsChecked != true || (background && !preferences.Authorized)) { State.Text = "Marque a autorização para iniciar a coleta de localização."; return; }
        startPending = true; trackingRequested = true; StartButton.IsEnabled = false;
        try {
            LoadConfig(); var allowApproximate = Approximate.IsChecked == true;
            if (allowApproximate && !serviceMode) { var caps = await http.GetFromJsonAsync<AgentCapabilities>(new Uri(endpoint!, "capabilities")); if (caps?.LocationSources != true) throw new IOException("O portal precisa ser atualizado para identificar estimativas aproximadas."); }
            if (!trackingRequested) return;
            running?.Dispose(); running = new(); var current = ++generation;
            StartButton.IsEnabled = false; StopButton.IsEnabled = true; Consent.IsEnabled = false; Approximate.IsEnabled = false;
            loop = RunAsync(running.Token, current, allowApproximate, background); startPending = false;
            await loop;
        } catch (Exception ex) { State.Text = "Não foi possível iniciar: " + ex.Message; }
        finally { startPending = false; StartButton.IsEnabled = true; StopButton.IsEnabled = false; Consent.IsEnabled = true; Approximate.IsEnabled = true; }
    }
    private async Task PauseTrackingAsync()
    {
        trackingRequested = false; preferences.Initialized = true; preferences.Authorized = false; SavePreferences();
        StopButton.IsEnabled = false; running?.Cancel(); if (loop != null) await loop;
        State.Text = "Localização pausada. O serviço Windows continua enviando o status do computador.";
        if (serviceMode || endpoint != null) await SendAsync(new { status = "paused", observedAt = DateTimeOffset.UtcNow }, CancellationToken.None);
        StartButton.IsEnabled = true; if (tray != null) tray.Text = "Spasso TI - localização pausada";
    }
}

