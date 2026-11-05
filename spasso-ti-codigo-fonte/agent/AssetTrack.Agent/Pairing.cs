using System.Net.Http;
using System.Net.Http.Json;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows;
using Windows.Security.ExchangeActiveSyncProvisioning;

namespace AssetTrack.Agent;
public partial class MainWindow
{
    private sealed record DeviceInfo(string Id, string Name, string AssetTag);
    private sealed record PairReply(DeviceInfo? Device, string? Token, string? Error);

    private void ShowPairing_Click(object sender, RoutedEventArgs e)
    {
        if (serviceMode) { State.Text = "O vínculo é gerenciado pelo serviço da máquina. Solicite ao administrador a reconfiguração da instalação."; return; }
        if (loop is { IsCompleted: false }) { State.Text = "Pare a coleta antes de alterar o vínculo."; return; }
        PairPanel.Visibility = Visibility.Visible;
        State.Text = "Gere um novo link em Cadastro rápido para trocar o vínculo. Isso cria um novo cadastro no portal.";
    }
    private async void Pair_Click(object sender, RoutedEventArgs e)
    {
        if (loop is { IsCompleted: false }) { State.Text = "Pare a coleta antes de vincular."; return; }
        if (Consent.IsChecked != true) { State.Text = "Leia e marque a autorização antes de vincular este PC."; return; }
        Uri root; string code;
        try {
            var link = new Uri(PairLink.Text.Trim(), UriKind.Absolute);
            if (link.Scheme != "https" && !(link.Scheme == "http" && link.IsLoopback)) throw new Exception();
            if (link.AbsolutePath != "/" || link.Query.Length != 0 || link.UserInfo.Length != 0 || !link.Fragment.StartsWith("#pair=")) throw new Exception();
            code = link.Fragment[6..];
            if (!Regex.IsMatch(code, "^[A-Za-z0-9_-]{43}$")) throw new Exception();
            root = new Uri(link.GetLeftPart(UriPartial.Authority));
        } catch { State.Text = "Link inválido. Copie o link completo gerado em Cadastro rápido no portal."; return; }

        PairButton.IsEnabled = false; StartButton.IsEnabled = false; Consent.IsEnabled = false;
        State.Text = "Vinculando " + Environment.MachineName + ". Aguarde; o servidor pode levar até um minuto para iniciar.";
        var paired = false;
        try {
            string manufacturer = "", model = "";
            try {
                var information = new EasClientDeviceInformation();
                if (string.IsNullOrWhiteSpace(information.SystemSku)) {
                    manufacturer = information.SystemManufacturer ?? ""; model = information.SystemProductName ?? "";
                } else model = information.SystemSku;
            } catch { /* Hardware metadata is optional; never invent it. */ }
            static string Limit(string value) => value.Length > 160 ? value[..160] : value;
            using var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(90) };
            using var response = await client.PostAsJsonAsync(new Uri(root, "/api/agent/enroll"), new { code, name = Environment.MachineName, manufacturer = Limit(manufacturer), model = Limit(model) });
            var reply = await response.Content.ReadFromJsonAsync<PairReply>();
            if (!response.IsSuccessStatusCode) { State.Text = reply?.Error ?? $"Portal recusou a vinculação (HTTP {(int)response.StatusCode})."; return; }
            if (reply?.Token == null || !Regex.IsMatch(reply.Token, "^[A-Za-z0-9_-]{43}$")) throw new Exception("Resposta inválida do portal.");
            var config = $"SERVER_URL={root.GetLeftPart(UriPartial.Authority)}\nDEVICE_TOKEN={reply.Token}\nINTERVAL_SECONDS=60\nALLOW_HTTP_LOOPBACK={(root.Scheme == "http" ? "true" : "false")}\n";
            System.IO.Directory.CreateDirectory(System.IO.Path.GetDirectoryName(userConfig)!);
            await System.IO.File.WriteAllTextAsync(userConfig, config, new UTF8Encoding(false));
            PairLink.Clear(); PairPanel.Visibility = Visibility.Collapsed;
            State.Text = "PC vinculado: " + (reply.Device?.Name ?? Environment.MachineName) + " · " + reply.Device?.AssetTag;
            paired = true;
        } catch (Exception) {
            State.Text = "Não foi possível concluir a vinculação. Verifique internet/HTTPS e o link. Se o PC já apareceu no portal, use a credencial desse cadastro em vez de criar outro.";
        } finally { PairButton.IsEnabled = true; StartButton.IsEnabled = true; Consent.IsEnabled = true; }
        if (paired) Start_Click(this, new RoutedEventArgs());
    }
}
