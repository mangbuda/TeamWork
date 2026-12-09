# Jalankan script ini sebagai Administrator (atau klik kanan setup-iis.bat -> Run as administrator)
param(
    [string]$SiteName = "TeamWorkTracker",
    [int]$Port = 8085,
    [string]$DeployDir = "C:\inetpub\TeamWorkTracker"
)

$ErrorActionPreference = "Stop"
$ProjectDir = $PSScriptRoot
$PublishDir = Join-Path $ProjectDir "iis-publish"
$AppCmd = "$env:SystemRoot\System32\inetsrv\appcmd.exe"

# 1. Pastikan dijalankan sebagai Administrator
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Error "Script ini wajib dijalankan sebagai Administrator (Klik kanan setup-iis.bat -> Run as administrator)."
    exit 1
}

if (-not (Test-Path (Join-Path $PublishDir "TeamWorkTracker.dll"))) {
    Write-Error "Folder iis-publish belum lengkap. Pastikan proses build sudah selesai."
    exit 1
}

# 2. Hentikan site / apppool lama jika sudah ada agar file tidak terkunci
Write-Host "[1/5] Mempersiapkan IIS Site & AppPool '$SiteName'..." -ForegroundColor Cyan
$existingSite = & $AppCmd list site /name:"$SiteName" 2>$null
if ($existingSite) {
    & $AppCmd stop site /site.name:"$SiteName" 2>$null | Out-Null
}
$existingPool = & $AppCmd list apppool /name:"$SiteName" 2>$null
if ($existingPool) {
    & $AppCmd stop apppool /apppool.name:"$SiteName" 2>$null | Out-Null
    Start-Sleep -Seconds 2
}

# 3. Copy file publish ke C:\inetpub\TeamWorkTracker (pertahankan database yang sudah ada)
Write-Host "[2/5] Menyalin file aplikasi ke $DeployDir..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $DeployDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $DeployDir "data") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $DeployDir "logs") | Out-Null

# Copy semua file kecuali folder data
Get-ChildItem -Path $PublishDir -Exclude "data" | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination $DeployDir -Recurse -Force
}

# Copy database awal hanya jika belum ada di folder deploy
$targetDb = Join-Path $DeployDir "data\planner.db"
$sourceDb = Join-Path $PublishDir "data\planner.db"
if (-not (Test-Path $targetDb) -and (Test-Path $sourceDb)) {
    Copy-Item -Path $sourceDb -Destination $targetDb -Force
    Write-Host "      Database awal planner.db berhasil disalin." -ForegroundColor Gray
} else {
    Write-Host "      Database planner.db sudah ada, data lama dipertahankan." -ForegroundColor Gray
}

# 4. Buat / Konfigurasi AppPool (No Managed Code) & Site di IIS
Write-Host "[3/5] Mengonfigurasi AppPool & Website di IIS (port $Port)..." -ForegroundColor Cyan
if (-not $existingPool) {
    & $AppCmd add apppool /name:"$SiteName" /managedRuntimeVersion:"" /enable32BitAppOnWin64:false | Out-Null
} else {
    & $AppCmd set apppool /apppool.name:"$SiteName" /managedRuntimeVersion:"" /enable32BitAppOnWin64:false | Out-Null
}

if ($existingSite) {
    & $AppCmd delete site "$SiteName" | Out-Null
}
& $AppCmd add site /name:"$SiteName" /physicalPath:"$DeployDir" /bindings:"http/*:${Port}:" | Out-Null
& $AppCmd set app "$SiteName/" /applicationPool:"$SiteName" | Out-Null

# 5. Berikan hak akses folder untuk IIS_IUSRS dan IIS AppPool
Write-Host "[4/5] Mengatur permission folder untuk IIS..." -ForegroundColor Cyan
icacls $DeployDir /grant "IIS_IUSRS:(OI)(CI)RX" /T /Q | Out-Null
icacls (Join-Path $DeployDir "data") /grant "IIS_IUSRS:(OI)(CI)M" /T /Q | Out-Null
icacls (Join-Path $DeployDir "logs") /grant "IIS_IUSRS:(OI)(CI)M" /T /Q | Out-Null
icacls (Join-Path $DeployDir "data") /grant "IIS AppPool\${SiteName}:(OI)(CI)M" /T /Q | Out-Null
icacls (Join-Path $DeployDir "logs") /grant "IIS AppPool\${SiteName}:(OI)(CI)M" /T /Q | Out-Null

# Start AppPool & Site
& $AppCmd start apppool /apppool.name:"$SiteName" 2>$null | Out-Null
& $AppCmd start site /site.name:"$SiteName" 2>$null | Out-Null

# 6. Verifikasi langsung
Write-Host "[5/5] Memverifikasi http://localhost:$Port/api/health ..." -ForegroundColor Cyan
Start-Sleep -Seconds 2
$ProgressPreference = 'SilentlyContinue'
try {
    $res = Invoke-RestMethod -Uri "http://localhost:$Port/api/health" -TimeoutSec 10
    if ($res.ok -eq $true) {
        Write-Host "`nBERHASIL! Aplikasi TeamWork Tracker sudah aktif di IIS:" -ForegroundColor Green
        Write-Host "  http://localhost:$Port" -ForegroundColor Green
    } else {
        Write-Warning "Server merespons tetapi tidak sesuai ekspektasi: $res"
    }
    # Cek bahwa method PUT tidak diblokir WebDAV (harus 404 dari API, bukan 405 dari IIS)
    try {
        Invoke-WebRequest -Uri "http://localhost:$Port/api/tasks/999999" -Method Put -ContentType "application/json" -Body '{"title":"check"}' -UseBasicParsing -TimeoutSec 5 | Out-Null
    } catch {
        $code = [int]$_.Exception.Response.StatusCode
        if ($code -eq 404) {
            Write-Host "  Method PUT/DELETE: OK (WebDAV berhasil dinonaktifkan)" -ForegroundColor Green
        } elseif ($code -eq 405) {
            Write-Warning "  Method PUT masih 405 Method Not Allowed. Cek modul WebDAV di IIS."
        }
    }
} catch {
    Write-Warning "Site sudah dibuat di IIS, tetapi verifikasi otomatis gagal: $($_.Exception.Message)"
    Write-Host "Cek log di: $DeployDir\logs\" -ForegroundColor Yellow
}
