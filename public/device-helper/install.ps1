# Installs the 2%Ai Device Helper for YOUR user on this Windows computer.
# It listens on 127.0.0.1 only, needs a secret token, and refuses to run as administrator.
# Needs Python 3 (python.org or the Microsoft Store). It does not install anything else.
$ErrorActionPreference = 'Stop'
if (([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host 'Run this in a normal PowerShell window, not as administrator.'; exit 1 }
$base = if ($env:HELPER_BASE) { $env:HELPER_BASE } else { 'https://2pct.app/Ai/device-helper' }
$py = (Get-Command pythonw.exe -ErrorAction SilentlyContinue).Source
if (-not $py) { $py = (Get-Command pyw.exe -ErrorAction SilentlyContinue).Source }
if (-not $py) { Write-Host 'Python 3 is not installed. Install it from python.org (tick "Add python.exe to PATH"), then run this again.'; exit 1 }
$dir = Join-Path $env:USERPROFILE '.2pct-device'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Invoke-WebRequest -UseBasicParsing "$base/helper.py" -OutFile (Join-Path $dir 'helper.py')
$tokenFile = Join-Path $dir 'token'
if (-not (Test-Path $tokenFile) -or (Get-Item $tokenFile).Length -lt 24) {
  $bytes = New-Object byte[] 24; (New-Object Security.Cryptography.RNGCryptoServiceProvider).GetBytes($bytes)
  ([BitConverter]::ToString($bytes) -replace '-', '').ToLower() | Set-Content -NoNewline -Encoding ascii $tokenFile
  icacls $tokenFile /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null
}
$args = "`"$dir\helper.py`" --token-file `"$tokenFile`" --audit-log `"$dir\audit.log`""
$action = New-ScheduledTaskAction -Execute $py -Argument $args
$me = [Security.Principal.WindowsIdentity]::GetCurrent().Name  # DOMAIN\user, as Windows wants it
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $me
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
try { Register-ScheduledTask -TaskName '2pct-device-helper' -Action $action -Trigger $trigger -Settings $settings -Force -ErrorAction Stop | Out-Null }
catch {
  # Windows refused the new task: keep the one that is there (it runs the helper file we just replaced) or say so.
  if (-not (Get-ScheduledTask -TaskName '2pct-device-helper' -ErrorAction SilentlyContinue)) { Write-Host 'Could not set up the start-at-sign-in task.'; exit 1 }
  Write-Host 'Kept the existing start-at-sign-in task.'
}
Stop-ScheduledTask -TaskName '2pct-device-helper' -ErrorAction SilentlyContinue
Start-ScheduledTask -TaskName '2pct-device-helper'
Start-Sleep -Seconds 3
$tok = (Get-Content $tokenFile -Raw).Trim()
try { $r = Invoke-RestMethod -Headers @{ Authorization = "Bearer $tok" } -Uri 'http://127.0.0.1:8799/v1/info'; Write-Host "The helper answered: $($r.host) as $($r.user)" }
catch { Write-Host 'The helper did not answer.'; exit 1 }
Set-Clipboard -Value $tok
Write-Host 'The token is on your clipboard. Paste it into the 2%Ai chat: Settings, Sign in and sync, This computer.'
Write-Host "The token is also in the file $tokenFile"
