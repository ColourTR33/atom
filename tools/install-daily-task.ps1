# Install the Atom daily listener to run hidden at every logon.
#
# Prefers a scheduled task (adds restart-on-failure) but that needs admin, so it
# falls back to a hidden shortcut in the user Startup folder, which needs none.
# Re-run any time. Remove with tools/uninstall-daily-task.ps1.
$ErrorActionPreference = 'Stop'
$name     = 'AtomCompanionListener'
$launcher = Join-Path $PSScriptRoot 'atom-listener.ps1'
$ps       = (Get-Command powershell).Source
$psArgs   = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "{0}"' -f $launcher

try {
    $action   = New-ScheduledTaskAction -Execute $ps -Argument $psArgs
    $trigger  = New-ScheduledTaskTrigger -AtLogOn
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
        -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
    $principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger `
        -Settings $settings -Principal $principal -Force | Out-Null
    Write-Output ("installed scheduled task '{0}' (auto-restarts on failure)" -f $name)
}
catch {
    $startup = [Environment]::GetFolderPath('Startup')
    $lnk = Join-Path $startup 'AtomCompanionListener.lnk'
    $sh = New-Object -ComObject WScript.Shell
    $s = $sh.CreateShortcut($lnk)
    $s.TargetPath = $ps
    $s.Arguments = $psArgs
    $s.WorkingDirectory = Split-Path $launcher
    $s.WindowStyle = 7            # minimized; powershell -WindowStyle Hidden keeps it off-screen
    $s.Description = 'Atom companion WiFi capture + transcription listener'
    $s.Save()
    Write-Output ("scheduled task needs admin; installed a hidden logon shortcut instead:")
    Write-Output ("  {0}" -f $lnk)
}
