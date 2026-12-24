# Installs what is needed to build Android apps for YOUR user on Windows: JDK 17 and the Android SDK.
# Needs winget (comes with Windows 10/11). Run in a normal PowerShell window.
$ErrorActionPreference = 'Stop'
if (-not (Get-Command java -ErrorAction SilentlyContinue)) {
  winget install --id EclipseAdoptium.Temurin.17.JDK -e --accept-package-agreements --accept-source-agreements
  Write-Host 'Java installed. Close this window, open a new PowerShell, and run this script once more.'; exit 0 }
$sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
New-Item -ItemType Directory -Force -Path "$sdk\cmdline-tools" | Out-Null
if (-not (Test-Path "$sdk\cmdline-tools\latest\bin\sdkmanager.bat")) {
  $zip = Join-Path $env:TEMP 'cmdtools.zip'; $tmp = Join-Path $env:TEMP 'ct'
  Invoke-WebRequest -UseBasicParsing 'https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip' -OutFile $zip
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue; Expand-Archive $zip $tmp
  Move-Item "$tmp\cmdline-tools" "$sdk\cmdline-tools\latest" }
$sm = "$sdk\cmdline-tools\latest\bin\sdkmanager.bat"
1..30 | ForEach-Object { 'y' } | & $sm --licenses | Out-Null
& $sm 'platform-tools' 'platforms;android-34' 'build-tools;34.0.0'
[Environment]::SetEnvironmentVariable('ANDROID_HOME', $sdk, 'User')
Write-Host "Android tools ready in $sdk"
