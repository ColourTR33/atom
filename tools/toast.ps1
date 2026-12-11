# Best-effort Windows toast for Atom reminder nudges. Shows a toast via the
# built-in WinRT API (no module install); if anything fails it exits quietly -
# the device's nudge face and the listener log are the primary cue.
param([string]$Title = "Atom", [string]$Message = "")
try {
    [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
    [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]
    $tmpl = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent(
        [Windows.UI.Notifications.ToastTemplateType]::ToastText02)
    $t = $tmpl.GetElementsByTagName('text')
    [void]$t.Item(0).AppendChild($tmpl.CreateTextNode($Title))
    [void]$t.Item(1).AppendChild($tmpl.CreateTextNode($Message))
    $toast = [Windows.UI.Notifications.ToastNotification]::new($tmpl)
    $appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)
}
catch {
    exit 0   # best-effort only
}
