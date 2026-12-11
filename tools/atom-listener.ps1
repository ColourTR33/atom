# Atom companion daily listener.
#
# Started at logon by the AtomCompanionListener scheduled task
# (tools/install-daily-task.ps1). Stays up, reconnects on device reboot / WiFi
# drop / PC sleep, and writes one timestamped folder per meeting under
# ~/Atom/Recordings. Set an ATOM_TOKEN user environment variable (and the same
# token in the device's wifi_config.h) to require auth.
$ErrorActionPreference = 'Continue'

$repo    = Split-Path -Parent $PSScriptRoot        # tools/ -> repo root
$localai = Join-Path $repo 'local-ai'
$base    = Join-Path $env:USERPROFILE 'Atom'
$rec     = Join-Path $base 'Recordings'
$log     = Join-Path $base 'atom-listener.log'
$rem     = Join-Path $base 'reminders.txt'
New-Item -ItemType Directory -Force -Path $rec | Out-Null

# rotate the log if it has grown large
if ((Test-Path $log) -and (Get-Item $log).Length -gt 5MB) { Move-Item $log "$log.old" -Force }

# locate Python
$py = $null
foreach ($c in @('python', 'py')) {
    $g = Get-Command $c -ErrorAction SilentlyContinue
    if ($g) { $py = $g.Source; break }
}
if (-not $py) { ("[{0}] python not found on PATH" -f (Get-Date)) | Add-Content $log -Encoding utf8; exit 1 }

$pyArgs = @('-u', 'capture_serial.py', '--wifi', '--listen', '--transcribe', '--note',
            '--reconnect', '--sessions-dir', $rec, '--log', $log, '--nudges', $rem)
if ($env:ATOM_TOKEN) { $pyArgs += @('--token', $env:ATOM_TOKEN) }

Set-Location $localai
& $py @pyArgs                     # python writes $log itself (UTF-8, tail-able while running)
