<#
.SYNOPSIS
    Single-command launcher for NEMROAD (FastAPI ONNX Backend + Next.js Frontend).
.PARAMETER Dev
    Run Next.js in development mode (`npm run dev`) instead of production (`npm run start`).
.PARAMETER NoBrowser
    Do not automatically open http://localhost:3000 in the default browser.
#>
param(
    [switch]$Dev,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RootDir "backend"
$FrontendDir = Join-Path $RootDir "frontend"
$LogDir = Join-Path $env:TEMP "nemroad_logs"
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

$BackendOutLog = Join-Path $LogDir "backend.out.log"
$BackendErrLog = Join-Path $LogDir "backend.err.log"
$FrontendOutLog = Join-Path $LogDir "frontend.out.log"
$FrontendErrLog = Join-Path $LogDir "frontend.err.log"

function Test-PortOpen {
    param([int]$Port)
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $async = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
        $connected = $async.AsyncWaitHandle.WaitOne(250, $false)
        if ($connected -and $client.Connected) {
            $client.EndConnect($async)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

function Stop-ProcessTree {
    param([System.Diagnostics.Process]$Proc, [string]$Label)
    if ($null -eq $Proc) { return }
    try {
        if (-not $Proc.HasExited) {
            Write-Host "[STOP] Menghentikan $Label (PID $($Proc.Id))..." -ForegroundColor Yellow
            & taskkill /PID $Proc.Id /T /F 2>&1 | Out-Null
        }
    } catch {
        # Process already exited cleanly
    }
}

function Wait-HttpReady {
    param(
        [string]$Url,
        [System.Diagnostics.Process]$Proc,
        [int]$TimeoutSeconds = 35
    )
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if ($null -ne $Proc -and $Proc.HasExited) {
            return $false
        }
        try {
            $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 500) {
                return $true
            }
        } catch {
            Start-Sleep -Milliseconds 400
        }
    }
    return $false
}

Write-Host ""
Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "  NEMROAD - AI Road Inspection (FastAPI + Next.js)" -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan

# 1. Prerequisite checks
$PythonCmd = Get-Command python -ErrorAction SilentlyContinue
$NpmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $NpmCmd) { $NpmCmd = Get-Command npm -ErrorAction SilentlyContinue }

if (-not $PythonCmd) {
    Write-Host "[ERROR] Python tidak ditemukan di PATH. Instal Python 3.11+ terlebih dahulu." -ForegroundColor Red
    exit 1
}
if (-not $NpmCmd) {
    Write-Host "[ERROR] Node.js / npm tidak ditemukan di PATH. Instal Node.js terlebih dahulu." -ForegroundColor Red
    exit 1
}
if (-not (Test-Path (Join-Path $BackendDir "app\main.py"))) {
    Write-Host "[ERROR] Folder backend tidak lengkap: $BackendDir" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path (Join-Path $FrontendDir "package.json"))) {
    Write-Host "[ERROR] Folder frontend tidak lengkap: $FrontendDir" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    Write-Host "[INFO] node_modules belum ada, menjalankan npm install..." -ForegroundColor Yellow
    Push-Location $FrontendDir
    try { & $NpmCmd.Source install } finally { Pop-Location }
}

$BackendProc = $null
$FrontendProc = $null

try {
    # 2. Start Backend FastAPI (Port 8000)
    if (Test-PortOpen -Port 8000) {
        Write-Host "[INFO] Backend FastAPI sudah aktif di http://127.0.0.1:8000" -ForegroundColor Green
    } else {
        Write-Host "[1/2] Menyalakan Backend FastAPI (ONNX + K-Means) di port 8000..." -ForegroundColor White
        $BackendProc = Start-Process -FilePath $PythonCmd.Source `
            -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" `
            -WorkingDirectory $BackendDir `
            -NoNewWindow -PassThru `
            -RedirectStandardOutput $BackendOutLog `
            -RedirectStandardError $BackendErrLog

        if (-not (Wait-HttpReady -Url "http://127.0.0.1:8000/api/health" -Proc $BackendProc -TimeoutSeconds 45)) {
            Write-Host "[ERROR] Backend gagal menyala. Log terakhir:" -ForegroundColor Red
            if (Test-Path $BackendErrLog) { Get-Content $BackendErrLog -Tail 25 }
            if (Test-Path $BackendOutLog) { Get-Content $BackendOutLog -Tail 25 }
            exit 1
        }
        Write-Host "[ OK ] Backend FastAPI siap -> http://127.0.0.1:8000/api/health" -ForegroundColor Green
    }

    # 3. Start Frontend Next.js (Port 3000)
    if (Test-PortOpen -Port 3000) {
        Write-Host "[INFO] Frontend Web sudah aktif di http://localhost:3000" -ForegroundColor Green
    } else {
        $HasBuild = Test-Path (Join-Path $FrontendDir ".next\BUILD_ID")
        $UseProd = (-not $Dev) -and $HasBuild
        $FrontendArgs = if ($UseProd) {
            @("run", "start", "--", "--port", "3000")
        } else {
            @("run", "dev", "--", "--port", "3000")
        }
        $ModeLabel = if ($UseProd) { "Production (next start)" } else { "Development (next dev)" }

        Write-Host "[2/2] Menyalakan Frontend Next.js ($ModeLabel) di port 3000..." -ForegroundColor White
        $FrontendProc = Start-Process -FilePath $NpmCmd.Source `
            -ArgumentList $FrontendArgs `
            -WorkingDirectory $FrontendDir `
            -NoNewWindow -PassThru `
            -RedirectStandardOutput $FrontendOutLog `
            -RedirectStandardError $FrontendErrLog

        if (-not (Wait-HttpReady -Url "http://127.0.0.1:3000" -Proc $FrontendProc -TimeoutSeconds 45)) {
            Write-Host "[ERROR] Frontend gagal menyala. Log terakhir:" -ForegroundColor Red
            if (Test-Path $FrontendErrLog) { Get-Content $FrontendErrLog -Tail 25 }
            if (Test-Path $FrontendOutLog) { Get-Content $FrontendOutLog -Tail 25 }
            exit 1
        }
        Write-Host "[ OK ] Frontend Web siap    -> http://localhost:3000" -ForegroundColor Green
    }

    Write-Host ""
    Write-Host "----------------------------------------------------" -ForegroundColor DarkGray
    Write-Host "  Mode Sederhana : http://localhost:3000" -ForegroundColor Cyan
    Write-Host "  Mode Teknis    : http://localhost:3000/advance" -ForegroundColor Cyan
    Write-Host "  API Docs       : http://127.0.0.1:8000/docs" -ForegroundColor DarkCyan
    Write-Host "  Log Server     : $LogDir" -ForegroundColor DarkGray
    Write-Host "----------------------------------------------------" -ForegroundColor DarkGray

    if (-not $NoBrowser) {
        Start-Process "http://localhost:3000"
    }

    if ($null -eq $BackendProc -and $null -eq $FrontendProc) {
        Write-Host "[INFO] Kedua server sudah aktif sebelum launcher ini dijalankan." -ForegroundColor Yellow
        exit 0
    }

    Write-Host "Server aktif. Tekan Ctrl+C di jendela ini untuk menghentikan semuanya." -ForegroundColor Yellow
    Write-Host ""

    while ($true) {
        if ($null -ne $BackendProc -and $BackendProc.HasExited) {
            Write-Host "[WARN] Proses Backend berhenti (exit code $($BackendProc.ExitCode))." -ForegroundColor Red
            if (Test-Path $BackendErrLog) { Get-Content $BackendErrLog -Tail 15 }
            break
        }
        if ($null -ne $FrontendProc -and $FrontendProc.HasExited) {
            Write-Host "[WARN] Proses Frontend berhenti (exit code $($FrontendProc.ExitCode))." -ForegroundColor Red
            if (Test-Path $FrontendErrLog) { Get-Content $FrontendErrLog -Tail 15 }
            break
        }
        Start-Sleep -Milliseconds 600
    }
} finally {
    Stop-ProcessTree -Proc $FrontendProc -Label "Frontend Next.js"
    Stop-ProcessTree -Proc $BackendProc -Label "Backend FastAPI"
    Write-Host "[DONE] Semua server yang dijalankan launcher telah dihentikan." -ForegroundColor Cyan
}
