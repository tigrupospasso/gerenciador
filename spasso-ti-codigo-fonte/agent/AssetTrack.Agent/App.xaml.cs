using System.Windows;
namespace AssetTrack.Agent;
public partial class App : System.Windows.Application
{
    private Mutex? instance;
    protected override void OnStartup(StartupEventArgs e)
    {
        if (e.Args.Contains("--uninstall-service")) {
            try {
                if (!ServiceInstaller.IsAdministrator) throw new Exception("Execute REMOVER.cmd como administrador.");
                if (System.Windows.MessageBox.Show("Remover o serviço e o início automático do Spasso TI deste computador? O cadastro no portal será preservado.", "Spasso TI", MessageBoxButton.YesNo) == MessageBoxResult.Yes) {
                    ServiceInstaller.Uninstall(); System.Windows.MessageBox.Show("Serviço e início automático removidos. Feche o agente pelo ícone junto ao relógio. Arquivos em uso podem ser apagados depois de encerrar a sessão.", "Spasso TI");
                }
            } catch (Exception ex) { System.Windows.MessageBox.Show(ex.Message, "Spasso TI"); }
            Shutdown(); return;
        }
        if (!e.Args.Contains("--setup")) {
            instance = new Mutex(true, "Local\\SpassoTI.UserAgent", out var first);
            if (!first) { System.Windows.MessageBox.Show("O Spasso TI já está aberto nesta sessão. Use o ícone junto ao relógio para abrir a janela.", "Spasso TI"); instance.Dispose(); instance = null; Shutdown(); return; }
        }
        base.OnStartup(e); var window = new MainWindow(); MainWindow = window; window.Show();
    }
    protected override void OnExit(ExitEventArgs e) { instance?.Dispose(); base.OnExit(e); }
}
