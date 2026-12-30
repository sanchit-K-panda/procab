$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
$electronExe = Join-Path $repoRoot "node_modules\electron\dist\electron.exe"
$mainEntry = Join-Path $repoRoot "apps\desktop\dist-electron\main.cjs"
$iconPath = Join-Path $repoRoot "apps\desktop\dist-electron\assets\icon.ico"

if (-not (Test-Path $electronExe)) { throw "electron.exe not found at $electronExe" }
if (-not (Test-Path $mainEntry)) { throw "main.cjs not found at $mainEntry (run npm run build first)" }
if (-not (Test-Path $iconPath)) { throw "icon.ico not found at $iconPath" }

$shell = New-Object -ComObject WScript.Shell
$targets = @(
  (Join-Path ([Environment]::GetFolderPath("Desktop")) "Procab Studio.lnk"),
  (Join-Path ([Environment]::GetFolderPath("Programs")) "Procab Studio.lnk")
)

foreach ($lnkPath in $targets) {
  $dir = Split-Path -Parent $lnkPath
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $sc = $shell.CreateShortcut($lnkPath)
  $sc.TargetPath = $electronExe
  $sc.Arguments = "`"$mainEntry`""
  $sc.WorkingDirectory = $repoRoot
  $sc.IconLocation = "$iconPath,0"
  $sc.Description = "Procab Studio - Real-Time Prompt Coach and Floating Orb"
  $sc.Save()
  Write-Host "CREATED=$lnkPath"
}
