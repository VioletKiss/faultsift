<#
Samples one Windows process and its current descendants. Start this observer
outside the monitored tree. Use a fresh CSV and a stop-file path per run.
Private bytes measure process-private committed memory. Summed working sets
include resident shared pages once per process that maps them. Measurements
are sequential within each sample; sample_ms gives the observed time span.
Peaks derived from this file are sampled maxima. A nonzero missed count marks
a partial tree sample (a descendant exited before its counters could be read).
System physical-memory fields are machine-wide byte counts obtained together
with GlobalMemoryStatusEx during the same sample.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateRange(1, 2147483647)][int] $RootId,
    [Parameter(Mandatory)][string] $CsvPath,
    [Parameter(Mandatory)][string] $StopFile,
    [ValidateRange(50, 10000)][int] $IntervalMs = 200
)
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Console]::OutputEncoding = $OutputEncoding = [Text.Encoding]::UTF8
if ([IO.File]::Exists($StopFile)) { throw "Stop file already exists: $StopFile" }

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

public static class FaultSiftMemory {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Entry {
        public uint Size, Usage, Pid;
        public UIntPtr Heap;
        public uint Module, Threads, Parent;
        public int Priority;
        public uint Flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Name;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Counters {
        public uint Size, PageFaults;
        public UIntPtr PeakWorkingSet, WorkingSet, PeakPaged, Paged, PeakNonPaged,
            NonPaged, Pagefile, PeakPagefile, PrivateUsage;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct MemoryStatus {
        public uint Length, Load;
        public ulong TotalPhysical, AvailablePhysical, TotalPageFile, AvailablePageFile,
            TotalVirtual, AvailableVirtual, AvailableExtendedVirtual;
    }
    [DllImport("kernel32", SetLastError = true)]
    static extern bool GlobalMemoryStatusEx(ref MemoryStatus status);
    [DllImport("kernel32", SetLastError = true)]
    static extern SafeFileHandle CreateToolhelp32Snapshot(uint flags, uint id);
    [DllImport("kernel32", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)]
    static extern bool Process32FirstW(SafeFileHandle snap, ref Entry entry);
    [DllImport("kernel32", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)]
    static extern bool Process32NextW(SafeFileHandle snap, ref Entry entry);
    [DllImport("kernel32", SetLastError = true)]
    static extern SafeFileHandle OpenProcess(uint access, bool inherit, uint id);
    [DllImport("psapi", SetLastError = true)]
    static extern bool GetProcessMemoryInfo(SafeFileHandle process, ref Counters counters, uint size);

    public sealed class Reading {
        public List<uint> Pids = new List<uint>();
        public int Missed;
        public ulong RootPrivate, RootWorkingSet, TreePrivate, TreeWorkingSet;
        public ulong SystemTotalPhysical, SystemAvailablePhysical;
    }
    public static Reading Read(uint root) {
        var children = new Dictionary<uint, List<uint>>();
        using (var snapshot = CreateToolhelp32Snapshot(2, 0)) {
            if (snapshot.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
            var e = new Entry { Size = (uint)Marshal.SizeOf(typeof(Entry)) };
            if (!Process32FirstW(snapshot, ref e)) throw new Win32Exception(Marshal.GetLastWin32Error());
            do {
                List<uint> ids;
                if (!children.TryGetValue(e.Parent, out ids))
                    children.Add(e.Parent, ids = new List<uint>());
                ids.Add(e.Pid);
            } while (Process32NextW(snapshot, ref e));
            int end = Marshal.GetLastWin32Error();
            if (end != 18) throw new Win32Exception(end); // ERROR_NO_MORE_FILES
        }
        var row = new Reading();
        var memory = new MemoryStatus { Length = (uint)Marshal.SizeOf(typeof(MemoryStatus)) };
        if (!GlobalMemoryStatusEx(ref memory)) throw new Win32Exception(Marshal.GetLastWin32Error());
        row.SystemTotalPhysical = memory.TotalPhysical;
        row.SystemAvailablePhysical = memory.AvailablePhysical;
        var pending = new Queue<uint>();
        var seen = new HashSet<uint>();
        pending.Enqueue(root);
        while (pending.Count > 0) {
            uint pid = pending.Dequeue();
            if (!seen.Add(pid)) continue;
            List<uint> ids;
            if (children.TryGetValue(pid, out ids))
                foreach (uint id in ids) pending.Enqueue(id);
            using (var handle = OpenProcess(0x1000, false, pid)) { // PROCESS_QUERY_LIMITED_INFORMATION
                var c = new Counters { Size = (uint)Marshal.SizeOf(typeof(Counters)) };
                if (handle.IsInvalid || !GetProcessMemoryInfo(handle, ref c, c.Size)) {
                    int err = Marshal.GetLastWin32Error();
                    if (pid != root && (err == 87 || err == 1168)) {
                        row.Missed++;
                        continue;
                    }
                    throw new Win32Exception(err, "Cannot sample PID " + pid + " (Win32 " + err + ")");
                }
                ulong bytes = c.PrivateUsage.ToUInt64(), ws = c.WorkingSet.ToUInt64();
                if (pid == root) { row.RootPrivate = bytes; row.RootWorkingSet = ws; }
                row.TreePrivate += bytes;
                row.TreeWorkingSet += ws;
                row.Pids.Add(pid);
            }
        }
        return row;
    }
}
'@

$process = [Diagnostics.Process]::GetProcessById($RootId)
$file = $null
$writer = $null
try {
    # Keep the original process object alive so its PID cannot be reassigned.
    $null = $process.Handle
    $file = [IO.File]::Open($CsvPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
    $writer = [IO.StreamWriter]::new($file, [Text.UTF8Encoding]::new($false))
    $writer.AutoFlush = $true
    $writer.WriteLine('utc_ms,elapsed_ms,interval_ms,sample_ms,pids,processes,missed,root_private_bytes,root_working_set_bytes,tree_private_bytes,tree_working_set_bytes,root_cpu_ms,system_total_physical_bytes,system_available_physical_bytes')
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $previous = $null
    while (![IO.File]::Exists($StopFile)) {
        if ($process.HasExited) { throw "Root PID $RootId exited before the stop signal" }
        $began = $clock.ElapsedMilliseconds
        $utc = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        $sample = [FaultSiftMemory]::Read($RootId)
        $cpu = [long]$process.TotalProcessorTime.TotalMilliseconds
        $duration = $clock.ElapsedMilliseconds - $began
        $interval = if ($null -eq $previous) { 0 } else { $began - $previous }
        $previous = $began
        $writer.WriteLine((@($utc, $began, $interval, $duration, ($sample.Pids -join ';'),
                    $sample.Pids.Count, $sample.Missed, $sample.RootPrivate, $sample.RootWorkingSet,
                    $sample.TreePrivate, $sample.TreeWorkingSet, $cpu,
                    $sample.SystemTotalPhysical, $sample.SystemAvailablePhysical) -join ','))
        $left = $IntervalMs - ($clock.ElapsedMilliseconds - $began)
        if ($left -gt 0) { [Threading.Thread]::Sleep([int]$left) }
    }
} finally {
    if ($writer) { $writer.Dispose() }
    if ($file) { $file.Dispose() }
    $process.Dispose()
}
