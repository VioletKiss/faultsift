# Install only on a fresh GitHub-hosted Windows runner. The Evidence parameter
# set checks an existing executable and report without launching either one.
[CmdletBinding()]
param(
    [Parameter(Mandatory, ParameterSetName='Hosted')]
    [ValidateSet('nsis', 'msi')][string]$Format,
    [Parameter(Mandatory, ParameterSetName='Evidence')][string]$Executable,
    [Parameter(Mandatory, ParameterSetName='Evidence')][string]$Report,
    [Parameter(ParameterSetName='Evidence')][string]$BundlePath
)

$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Console]::OutputEncoding = $OutputEncoding = [Text.Encoding]::UTF8

function Confirm-DesktopReport([string]$App, [string]$File) {
    $version = (Get-Item -LiteralPath $App).VersionInfo
    if ($version.ProductName -ne 'FaultSift' -or $version.ProductVersion -ne '0.1.0') {
        throw 'Wrong desktop product or version'
    }
    $sha = (Get-FileHash -LiteralPath $App -Algorithm SHA256).Hash
    $data = Get-Content -Raw -Encoding UTF8 -LiteralPath $File | ConvertFrom-Json
    if ($data.status -cne 'passed' -or $data.exeSha256 -ne $sha -or
        ($data.checks.step -join ',') -cne 'empty,locked,retry,capacity,dismiss,stale,fresh,closed' -or
        ($data.profiles.profile -join ',') -cne 'springModern,springClassic,logback,log4j2') {
        throw 'Incomplete desktop report or mismatched executable'
    }
    return $sha
}

function Confirm-CandidateFiles([string]$Installer, [string]$App) {
    foreach ($binary in $Installer, $App) {
        $status = (Get-AuthenticodeSignature -LiteralPath $binary).Status
        if ($status -ne 'NotSigned') { throw "Expected an unsigned v0.1.0 candidate, found $status on $binary" }
    }
    $directory = Split-Path -LiteralPath $App
    foreach ($source in "$PSScriptRoot/../../LICENSE", "$PSScriptRoot/THIRD-PARTY-NOTICES.txt") {
        $delivered = Join-Path $directory (Split-Path -Leaf $source)
        $expected = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
        if ((Get-FileHash -LiteralPath $delivered -Algorithm SHA256).Hash -ne $expected) {
            throw "License file differs from source: $delivered"
        }
    }
}

if ($PSCmdlet.ParameterSetName -eq 'Evidence') {
    if ($BundlePath) { Confirm-CandidateFiles $BundlePath $Executable }
    Confirm-DesktopReport $Executable $Report
    return
}

if (!$IsWindows -or ![Environment]::Is64BitProcess -or $env:GITHUB_ACTIONS -cne 'true' -or
    $env:TRIAL_HOST -cne 'github-hosted' -or $env:GITHUB_EVENT_NAME -cne 'push' -or
    $env:GITHUB_REF -cnotin 'refs/heads/release/v0.1.0', 'refs/tags/v0.1.0') {
    throw 'Installation is restricted to the hosted Windows release workflow'
}

function Get-WebViewRuntime {
    $client = 'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
    foreach ($key in 'HKLM:\Software\WOW6432Node', 'HKLM:\Software', 'HKCU:\Software') {
        $pv = (Get-ItemProperty -LiteralPath "$key\$client" -ErrorAction SilentlyContinue).pv
        if ($pv -match '^\d+\.\d+\.\d+\.\d+$' -and [version]$pv -gt [version]'0.0.0.0') {
            return $pv
        }
    }
    return 'absent'
}

function Get-FaultSiftRegistration {
    foreach ($root in 'HKLM:', 'HKCU:') {
        $dir = "$root\Software\Microsoft\Windows\CurrentVersion\Uninstall"
        if (Test-Path -LiteralPath $dir) {
            Get-ChildItem -LiteralPath $dir | Where-Object { $_.GetValue('DisplayName') -eq 'FaultSift' }
        }
    }
}

function Invoke-Setup([string]$Program, [string]$Options) {
    $proc = Start-Process -FilePath $Program -ArgumentList $Options -WindowStyle Hidden -Wait -PassThru
    if ($proc.ExitCode -ne 0) { throw "Setup exited with code $($proc.ExitCode)" }
}

$msi = $Format -eq 'msi'
$bundle = if ($msi) { 'FaultSift_0.1.0_x64_en-US.msi' } else { 'FaultSift_0.1.0_x64-setup.exe' }
$package = (Get-Item -LiteralPath "$PSScriptRoot/../../target/release/bundle/$Format/$bundle").FullName
$digest = (Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash
$install = if ($msi) { "$env:ProgramFiles\FaultSift" } else { "$env:LOCALAPPDATA\FaultSift" }
$app = "$install\faultsift-desktop.exe"
$uninstall = "$install\uninstall.exe"
$settings = 'HKCU:\Software\violetkiss\FaultSift'
$reportDir = Join-Path $env:RUNNER_TEMP "faultsift-$Format"
$links = if ($msi) {
    Join-Path ([Environment]::GetFolderPath('CommonPrograms')) 'FaultSift\FaultSift.lnk'
    Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'FaultSift.lnk'
} else {
    Join-Path ([Environment]::GetFolderPath('Programs')) 'FaultSift.lnk'
    Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'FaultSift.lnk'
}

function Test-InstallRemains {
    foreach ($item in @($install) + $links) {
        if (Test-Path -LiteralPath $item) { return $true }
    }
    return @(Get-FaultSiftRegistration).Count -ne 0
}

$stage = 'preflight'
try {
    if ((Test-InstallRemains) -or (Test-Path -LiteralPath $settings) -or (Test-Path -LiteralPath $reportDir)) {
        throw 'Runner already has FaultSift files, settings or registration'
    }
    $before = Get-WebViewRuntime
    Write-Host "WebView2 before install $before, session $((Get-Process -Id $PID).SessionId)"
    $stage = 'install'
    if ($msi) { Invoke-Setup msiexec.exe "/i ""$package"" /qn /norestart" }
    else { Invoke-Setup $package '/S' }
    try {
        $stage = 'installed files and registration'
        $entries = @(Get-FaultSiftRegistration)
        $hive = if ($msi) { 'HKEY_LOCAL_MACHINE\' } else { 'HKEY_CURRENT_USER\' }
        if ($entries.Count -ne 1 -or !$entries[0].Name.StartsWith($hive) -or
            $entries[0].GetValue('DisplayVersion') -ne '0.1.0' -or !$entries[0].GetValue('UninstallString')) {
            throw 'Unexpected uninstall registration'
        }
        Confirm-CandidateFiles $package $app
        $installed = (Get-FileHash -LiteralPath $app -Algorithm SHA256).Hash
        $shell = New-Object -ComObject WScript.Shell
        foreach ($link in $links) {
            if (!(Test-Path -LiteralPath $link -PathType Leaf)) { throw "Missing shortcut $link" }
            $target = $shell.CreateShortcut($link).TargetPath
            if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $installed) {
                throw "Wrong shortcut target for $link"
            }
        }
        $during = Get-WebViewRuntime
        if ($during -eq 'absent') { throw 'Missing WebView2 runtime after installation' }
        $stage = 'installed desktop'
        node "$PSScriptRoot/../acceptance/v0.1.0/run_recovery.cjs" $app $reportDir
        if ($LASTEXITCODE -ne 0) {
            $last = 'before the first check'
            if (Test-Path -LiteralPath "$reportDir/run.json") {
                $failed = Get-Content -Raw -Encoding UTF8 -LiteralPath "$reportDir/run.json" | ConvertFrom-Json
                if ($failed.checks.Count) { $last = "at or after $($failed.checks[-1].step)" }
            }
            throw "Desktop checks failed $last (WebView2 $during)"
        }
        if ((Confirm-DesktopReport $app "$reportDir/run.json") -ne $installed) {
            throw 'Installed application changed during the test'
        }
    } finally {
        # NSIS may finish uninstalling from a temporary copy.
        $prior = $stage
        $stage = 'uninstall'
        Write-Host 'Uninstalling FaultSift'
        if ($msi) { Invoke-Setup msiexec.exe "/x ""$package"" /qn /norestart" }
        else { Invoke-Setup $uninstall '/S' }
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while (Test-InstallRemains) {
            if ($timer.Elapsed.TotalSeconds -ge 30) { throw 'Uninstall left files, links or registration' }
            Start-Sleep -Milliseconds 250
        }
        $stage = $prior
    }
    $stage = 'post-uninstall'
    $after = Get-WebViewRuntime
    if ($after -eq 'absent') { throw 'WebView2 missing after uninstall' }
    if ((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -ne $digest) {
        throw 'The installer changed during the test'
    }
    $kept = Test-Path -LiteralPath $settings
    $runtime = "$before -> $during -> $after"
    $result = "$Format x64 0.1.0 unsigned | LICENSE and THIRD-PARTY-NOTICES.txt verified | Package SHA-256 $digest | Installed SHA-256 $installed | WebView2 $runtime | 8 recovery checks and 4 profiles passed | Uninstalled | Settings key retained $kept"
    Write-Host $result
    Add-Content -LiteralPath $env:GITHUB_OUTPUT -Encoding utf8 -Value @("filename=$bundle", "digest=$digest", "webview=$runtime", "kept=$kept", "result=$result")
} catch {
    Write-Host "::error::FaultSift $Format failed during $stage. $($_.Exception.Message)"
    throw
}
