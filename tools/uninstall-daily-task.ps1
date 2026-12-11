# Remove the Atom daily listener autostart (scheduled task and/or Startup shortcut).
$ErrorActionPreference = 'Continue'
$name = 'AtomCompanionListener'
Stop-ScheduledTask       -TaskName $name -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
$lnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'AtomCompanionListener.lnk'
Remove-Item $lnk -ErrorAction SilentlyContinue
Write-Output ("removed autostart for {0}" -f $name)
