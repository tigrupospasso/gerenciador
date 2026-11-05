using System.IO.Pipes;
using System.Runtime.InteropServices;

namespace SpassoTI.Shared;
internal static class ServicePipeIdentity
{
    [StructLayout(LayoutKind.Sequential)] private struct Status { public uint Type, State, Accepted, ExitCode, SpecificExitCode, Checkpoint, WaitHint, ProcessId, Flags; }
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool GetNamedPipeServerProcessId(IntPtr pipe, out uint processId);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern IntPtr OpenSCManager(string? machine, string? database, uint access);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern IntPtr OpenService(IntPtr manager, string name, uint access);
    [DllImport("advapi32.dll", SetLastError = true)] private static extern bool QueryServiceStatusEx(IntPtr service, int level, out Status status, int length, out uint needed);
    [DllImport("advapi32.dll")] private static extern bool CloseServiceHandle(IntPtr handle);
    public static void Validate(NamedPipeClientStream pipe)
    {
        if (!GetNamedPipeServerProcessId(pipe.SafePipeHandle.DangerousGetHandle(), out var pid)) throw new IOException("Não foi possível verificar o serviço local.");
        var manager = OpenSCManager(null, null, 1); if (manager == IntPtr.Zero) throw new IOException("Gerenciador de serviços indisponível.");
        try {
            var service = OpenService(manager, Protocol.ServiceName, 4); if (service == IntPtr.Zero) throw new IOException("O serviço Spasso TI não está registrado.");
            try { if (!QueryServiceStatusEx(service, 0, out var state, Marshal.SizeOf<Status>(), out _) || state.State != 4 || state.ProcessId != pid) throw new IOException("A conexão local não pertence ao serviço registrado."); }
            finally { CloseServiceHandle(service); }
        } finally { CloseServiceHandle(manager); }
    }
}
