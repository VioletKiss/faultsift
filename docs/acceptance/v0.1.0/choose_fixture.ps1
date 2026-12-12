param(
    [Parameter(Mandatory = $true)][ValidateRange(1, 2147483647)][int]$RootId,
    [Parameter(Mandatory = $true)][string]$FilePath,
    [string]$StampFile
)

$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Console]::OutputEncoding = $OutputEncoding = [System.Text.Encoding]::UTF8
$file = Get-Item -LiteralPath $FilePath
if ($file -isnot [System.IO.FileInfo] -or $file.Name -notin @('rc-desktop.log', 'rc-sentinel.log')) {
    throw 'Select a generated rc-desktop.log or rc-sentinel.log fixture.'
}
$process = Get-Process -Id $RootId
if ($StampFile) {
    $stampPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($StampFile)
    if (Test-Path -LiteralPath $stampPath) { throw "Timestamp already exists: $stampPath" }
}

if (-not ('FaultSiftAcceptance.Picker' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;

namespace FaultSiftAcceptance {
    public static class Picker {
        private delegate bool Visit(IntPtr window, IntPtr data);
        [DllImport("user32.dll")] private static extern bool EnumWindows(Visit visit, IntPtr data);
        [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr parent, Visit visit, IntPtr data);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll")] private static extern bool IsWindowEnabled(IntPtr window);
        [DllImport("user32.dll")] private static extern int GetDlgCtrlID(IntPtr window);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder name, int count);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageTimeoutW", ExactSpelling = true)]
        private static extern IntPtr SetText(IntPtr window, uint message, UIntPtr count, string text, uint flags, uint timeout, out UIntPtr result);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageTimeoutW", ExactSpelling = true)]
        private static extern IntPtr GetText(IntPtr window, uint message, UIntPtr count, StringBuilder text, uint flags, uint timeout, out UIntPtr result);
        [DllImport("user32.dll", EntryPoint = "PostMessageW", ExactSpelling = true)]
        private static extern bool PostMessage(IntPtr window, uint message, UIntPtr wParam, IntPtr lParam);

        private static string Class(IntPtr window) {
            var name = new StringBuilder(96);
            GetClassName(window, name, name.Capacity);
            return name.ToString();
        }
        public static bool IsDialog(IntPtr window, uint processId) {
            uint owner;
            GetWindowThreadProcessId(window, out owner);
            return owner == processId && IsWindowVisible(window) && Class(window) == "#32770";
        }
        public static IntPtr Dialog(uint processId) {
            IntPtr found = IntPtr.Zero;
            EnumWindows((window, data) => {
                if (!IsDialog(window, processId)) return true;
                found = window;
                return false;
            }, IntPtr.Zero);
            return found;
        }
        public static IntPtr Child(IntPtr parent, string name, int id) {
            if (parent == IntPtr.Zero) return IntPtr.Zero;
            IntPtr found = IntPtr.Zero;
            EnumChildWindows(parent, (window, data) => {
                if (Class(window) != name || (id >= 0 && GetDlgCtrlID(window) != id)) return true;
                found = window;
                return false;
            }, IntPtr.Zero);
            return found;
        }
        public static void EnterPath(IntPtr edit, string path) {
            UIntPtr result;
            if (SetText(edit, 0x000C, UIntPtr.Zero, path, 2, 3000, out result) == IntPtr.Zero || result == UIntPtr.Zero)
                throw new InvalidOperationException("Could not set the native filename field.");
            var actual = new StringBuilder(path.Length + 2);
            if (GetText(edit, 0x000D, (UIntPtr)actual.Capacity, actual, 2, 3000, out result) == IntPtr.Zero ||
                actual.ToString() != path)
                throw new InvalidOperationException("The native filename field did not retain the fixture path.");
        }
        public static void Confirm(IntPtr button) {
            if (!IsWindowEnabled(button) || !PostMessage(button, 0x00F5, UIntPtr.Zero, IntPtr.Zero))
                throw new InvalidOperationException("Could not click the native Open button.");
        }
    }
}
'@
}

$wait = [System.Diagnostics.Stopwatch]::StartNew()
do {
    if ($process.HasExited) { throw "Test application $RootId exited." }
    $dialog = [FaultSiftAcceptance.Picker]::Dialog($RootId)
    if ($dialog -ne [IntPtr]::Zero) { break }
    Start-Sleep -Milliseconds 50
} while ($wait.Elapsed.TotalSeconds -lt 30)
if ($dialog -eq [IntPtr]::Zero) { throw 'Timed out waiting for the native file picker.' }

# The filename combo can exist before its edit and button finish initializing.
Start-Sleep -Milliseconds 700
do {
    $combo = [FaultSiftAcceptance.Picker]::Child($dialog, 'ComboBox', 1148)
    $edit = [FaultSiftAcceptance.Picker]::Child($combo, 'Edit', -1)
    $button = [FaultSiftAcceptance.Picker]::Child($dialog, 'Button', 1)
    if ($edit -ne [IntPtr]::Zero -and $button -ne [IntPtr]::Zero) { break }
    Start-Sleep -Milliseconds 50
} while ($wait.Elapsed.TotalSeconds -lt 35)
if ($edit -eq [IntPtr]::Zero -or $button -eq [IntPtr]::Zero) { throw 'File picker controls are unavailable.' }

[FaultSiftAcceptance.Picker]::EnterPath($edit, $file.FullName)
if ($StampFile) {
    $stream = [IO.File]::Open($stampPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
    try {
        $epochMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        $bytes = [System.Text.Encoding]::ASCII.GetBytes($epochMs.ToString([Globalization.CultureInfo]::InvariantCulture))
        $stream.Write($bytes, 0, $bytes.Length)
    } finally { $stream.Dispose() }
}
[FaultSiftAcceptance.Picker]::Confirm($button)
$wait.Restart()
while ([FaultSiftAcceptance.Picker]::IsDialog($dialog, $RootId)) {
    if ($wait.Elapsed.TotalSeconds -ge 15) { throw 'File picker did not dismiss after confirmation.' }
    Start-Sleep -Milliseconds 25
}
