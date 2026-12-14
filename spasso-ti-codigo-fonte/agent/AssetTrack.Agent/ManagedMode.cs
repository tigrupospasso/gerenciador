using System.Diagnostics;
using System.Windows;
using System.Windows.Threading;
using Windows.Management.Deployment;
using SpassoTI.Shared;

namespace AssetTrack.Agent;
public partial class MainWindow
{
    private DispatcherTimer? supportTimer;
    private bool pollingSupport;
    private async void RequestLocation_Click(object sender, RoutedEventArgs e)
    {
        AuthorizeLocationButton.IsEnabled = false;
        try { running?.Cancel(); if (loop != null) await loop; _ = StartTrackingAsync(false); }
        finally { AuthorizeLocationButton.IsEnabled = true; }
    }
    private void ApplyManagedInterface()
    {
        AuthorizeLocationButton.Visibility = serviceMode && !preferences.WindowsAllowed ? Visibility.Visible : Visibility.Collapsed;
        if (MaintenanceMode) return;
        InstallButton.Visibility = Visibility.Collapsed; ChangePairingButton.Visibility = Visibility.Collapsed;
        StopButton.Visibility = Visibility.Collapsed;
        if (preferences.Initialized && preferences.Authorized) { Consent.Visibility = Visibility.Collapsed; Approximate.Visibility = Visibility.Collapsed; StartButton.Visibility = Visibility.Collapsed; }
    }
    private void StartSupportPolling()
    {
        supportTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(15) };
        supportTimer.Tick += async (_, _) => {
            if (pollingSupport) return; pollingSupport = true;
            try {
                var reply = await Protocol.RequestAsync("poll-support");
                foreach (var request in reply.SupportRequests.Where(r => (r.Kind == "quick-assist" || r.Kind == "rustdesk") && r.ExpiresAt > DateTimeOffset.UtcNow)) {
                    if(request.Kind == "rustdesk") {
                        var executable=RustDeskClient.Executable();
                        if(executable!=null && System.Windows.MessageBox.Show("A equipe de TI solicitou um atendimento via RustDesk. Deseja abrir o aplicativo? Você deverá aceitar o compartilhamento da tela no RustDesk.", "Spasso TI — suporte", MessageBoxButton.YesNo, MessageBoxImage.Information)==MessageBoxResult.Yes) Process.Start(new ProcessStartInfo(executable){UseShellExecute=true});
                        continue;
                    }
                    if (System.Windows.MessageBox.Show("A equipe de TI solicitou um atendimento remoto. Deseja abrir a Assistência Rápida da Microsoft? Você ainda precisará informar o código do atendente e autorizar a tela e o controle.", "Spasso TI — solicitação de suporte", MessageBoxButton.YesNo, MessageBoxImage.Information) == MessageBoxResult.Yes) await LaunchQuickAssist();
                }
            } catch (Exception) { /* Status transport errors remain visible in the regular report cycle. */ }
            finally { pollingSupport = false; }
        };
        supportTimer.Start(); Closed += (_, _) => supportTimer.Stop();
    }
    private async Task LaunchQuickAssist()
    {
        try {
            foreach (var package in new PackageManager().FindPackagesForUser("").Where(p => p.Id.Name == "MicrosoftCorporationII.QuickAssist")) {
                foreach (var app in await package.GetAppListEntriesAsync()) if (await app.LaunchAsync()) return;
            }
        } catch (Exception) { }
        var legacy = System.IO.Path.Combine(Environment.SystemDirectory, "quickassist.exe");
        if (System.IO.File.Exists(legacy)) { try { Process.Start(new ProcessStartInfo(legacy) { UseShellExecute = true }); return; } catch (Exception) { } }
        OpenAgentWindow(); State.Text = "Não foi possível abrir a Assistência Rápida. Pressione Ctrl + Windows + Q. Se não estiver instalada, procure a equipe de TI para instalar pela Microsoft Store.";
    }
}



