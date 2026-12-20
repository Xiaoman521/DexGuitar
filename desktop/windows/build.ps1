# Build DexGuitar Windows x64 standalone bundle and Inno Setup installer.
$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$Root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $Root

$Pkg = Get-Content "package.json" -Raw | ConvertFrom-Json
$Version = $Pkg.version
Write-Host "Building DexGuitar Windows x64 v$Version..."

# 1. Build Web Studio dist/
if (-not (Test-Path "node_modules")) {
    npm ci
}
npm run build

$Stage = Join-Path $Root "out\win-stage"
if (Test-Path $Stage) { Remove-Item -Recurse -Force $Stage }
New-Item -ItemType Directory -Force -Path $Stage | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Root ".state") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Root "out") | Out-Null

# 2. Prepare relocatable Python 3.12 x64 runtime (python-build-standalone)
$PbsName = "cpython-3.12.16+20261215-x86_64-pc-windows-msvc-install_only.tar.gz"
$PbsUrl = "https://github.com/astral-sh/python-build-standalone/releases/download/20261215/cpython-3.12.16%2B20261215-x86_64-pc-windows-msvc-install_only.tar.gz"
$PbsCache = Join-Path $Root ".state\$PbsName"
if (-not (Test-Path $PbsCache)) {
    Write-Host "Downloading $PbsName..."
    Invoke-WebRequest -Uri $PbsUrl -OutFile "$PbsCache.tmp"
    Move-Item -Force "$PbsCache.tmp" $PbsCache
}

$PyStage = Join-Path $Stage "Python"
$PbsExtract = Join-Path $Stage "_pbs"
New-Item -ItemType Directory -Force -Path $PbsExtract | Out-Null
tar -xzf $PbsCache -C $PbsExtract
Move-Item (Join-Path $PbsExtract "python") $PyStage
Remove-Item -Recurse -Force $PbsExtract

# Trim unused test/GUI stdlib modules to keep installer lean
foreach ($trim in @("Lib\test", "Lib\idlelib", "Lib\tkinter", "tcl")) {
    $p = Join-Path $PyStage $trim
    if (Test-Path $p) { Remove-Item -Recurse -Force $p }
}

$PyExe = Join-Path $PyStage "python.exe"
$DepsTxt = Join-Path $Stage "_deps.txt"
(Get-Content "core\requirements.txt") | Where-Object { $_ -notmatch '^(gunicorn|cryptography)' -and $_.Trim() -ne '' } | Set-Content $DepsTxt

& $PyExe -I -m pip install --disable-pip-version-check --only-binary=:all: --no-compile `
    -r $DepsTxt certifi
if ($LASTEXITCODE -ne 0) { throw "pip install failed with exit code $LASTEXITCODE" }
Remove-Item -Force $DepsTxt

# Verify Python scientific & MuJoCo stack on Windows
& $PyExe -I -B -c "import numpy, scipy, mujoco, certifi; print('Windows Python Ready, MuJoCo', mujoco.__version__)"
if ($LASTEXITCODE -ne 0) { throw "Python verification failed" }

# Clean __pycache__ after verification
Get-ChildItem -Path $PyStage -Directory -Recurse -Filter "__pycache__" | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

# 3. Bundle static ffmpeg.exe & ffprobe.exe for local video trimming/inspection
$FfmpegZipName = "ffmpeg-n8.1-latest-win64-gpl-8.1.zip"
$FfmpegUrl = "https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/latest/$FfmpegZipName"
$FfmpegCache = Join-Path $Root ".state\$FfmpegZipName"
if (-not (Test-Path $FfmpegCache)) {
    Write-Host "Downloading $FfmpegZipName..."
    Invoke-WebRequest -Uri $FfmpegUrl -OutFile "$FfmpegCache.tmp"
    Move-Item -Force "$FfmpegCache.tmp" $FfmpegCache
}
$FfmpegExtract = Join-Path $Stage "_ffmpeg"
Expand-Archive -Path $FfmpegCache -DestinationPath $FfmpegExtract -Force
$OutDir = Join-Path $Stage "out"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$FfBin = Get-ChildItem -Path $FfmpegExtract -Recurse -Filter "ffmpeg.exe" | Select-Object -First 1
$FpBin = Get-ChildItem -Path $FfmpegExtract -Recurse -Filter "ffprobe.exe" | Select-Object -First 1
if (-not $FfBin -or -not $FpBin) { throw "Could not find ffmpeg.exe / ffprobe.exe in archive" }
Copy-Item $FfBin.FullName (Join-Path $OutDir "ffmpeg.exe")
Copy-Item $FpBin.FullName (Join-Path $OutDir "ffprobe.exe")
Remove-Item -Recurse -Force $FfmpegExtract

# 4. Publish native C# (.NET 8) WebView2 host + media inspector launcher sharing one self-contained runtime
Write-Host "Publishing DexGuitar.exe and inspect.exe..."
dotnet publish desktop\windows\DexGuitar\DexGuitar.csproj `
    -c Release -r win-x64 --self-contained true `
    -p:Version=$Version -p:InformationalVersion=$Version `
    -o $Stage
if ($LASTEXITCODE -ne 0) { throw "dotnet publish DexGuitar failed" }

dotnet publish desktop\windows\Inspect\Inspect.csproj `
    -c Release -r win-x64 --self-contained true `
    -p:Version=$Version -p:InformationalVersion=$Version `
    -o $Stage
if ($LASTEXITCODE -ne 0) { throw "dotnet publish Inspect failed" }

# 5. Stage DexGuitar Studio assets, core engine, tools, and licenses
Copy-Item -Recurse -Force "dist" (Join-Path $Stage "dist")
$ConfigJson = Join-Path $Stage "dist\config.json"
if (Test-Path $ConfigJson) { Remove-Item -Force $ConfigJson }

Copy-Item "LICENSE", "THIRD_PARTY.md", "PRIVACY.md" $Stage
Copy-Item "desktop\windows\DexGuitar.ico" $Stage

$CoreStage = Join-Path $Stage "core"
$EngineStage = Join-Path $CoreStage "engine"
$ToolsStage = Join-Path $Stage "tools"
$WinDesktopStage = Join-Path $Stage "desktop\windows"
New-Item -ItemType Directory -Force -Path $EngineStage, $ToolsStage, $WinDesktopStage | Out-Null

Copy-Item "core\practice.json", "core\service.py", "core\lesson.py", "core\planner.py", "core\inspection.py", "core\backing.py" $CoreStage
Copy-Item "core\engine\fit.py", "core\engine\model.py", "core\engine\bake.py", "core\engine\replay_data.py", "core\engine\right_hand.py" $EngineStage
Copy-Item -Recurse -Force "core\engine\shadow_hand" (Join-Path $EngineStage "shadow_hand")
Copy-Item "tools\studio.py", "tools\astra.py" $ToolsStage
Copy-Item "desktop\windows\inspect_media.py" $WinDesktopStage

# Remove debug symbol files to keep installer smaller
Get-ChildItem -Path $Stage -Filter "*.pdb" | Remove-Item -Force -ErrorAction SilentlyContinue

# 6. Compile Inno Setup installer -> out/DexGuitar-Windows-x64-Setup.exe
$Iscc = Get-Command iscc -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
if (-not $Iscc) {
    foreach ($candidate in @(
        "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
        "$env:ProgramFiles\Inno Setup 6\ISCC.exe"
    )) {
        if (Test-Path $candidate) { $Iscc = $candidate; break }
    }
}
if (-not $Iscc) { throw "Inno Setup (ISCC.exe) not found." }

Write-Host "Building installer with Inno Setup..."
& $Iscc "/DMyAppVersion=$Version" "/DStageDir=$Stage" "/DOutDir=$(Join-Path $Root 'out')" "desktop\windows\installer.iss"
if ($LASTEXITCODE -ne 0) { throw "ISCC failed with exit code $LASTEXITCODE" }

$Installer = Join-Path $Root "out\DexGuitar-Windows-x64-Setup.exe"
if (-not (Test-Path $Installer)) { throw "Expected installer not found at $Installer" }
$SizeMB = [Math]::Round((Get-Item $Installer).Length / 1MB, 2)
Write-Host "Built $Installer ($SizeMB MB)"
