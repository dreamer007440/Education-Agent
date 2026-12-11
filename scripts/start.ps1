#Requires -Version 5.1
param(
    [ValidateSet("Demo", "Dev")]
    [string]$Mode = "Demo",
    [int]$Port = 8000,
    [switch]$Background,
    [switch]$OpenBrowser
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root "backend"
$Frontend = Join-Path $Root "frontend"
$Venv = Join-Path $Backend ".venv"
$RuntimeDir = Join-Path $Root ".runtime"
$venvPython = Join-Path $Venv "Scripts\python.exe"
$frontendDist = Join-Path $Frontend "dist"

function Write-Step([string]$Message) {
    Write-Host ">> $Message" -ForegroundColor Cyan
}

function Ensure-Installed {
    if (-not (Test-Path $venvPython)) {
        throw "尚未安装。请先运行 install.cmd 或 .\scripts\install.ps1"
    }
}

function Save-Pid([string]$Name, [int]$ProcessId) {
    New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null
    Set-Content -Path (Join-Path $RuntimeDir "$Name.pid") -Value $ProcessId -Encoding ascii
}

function Start-Demo {
    if (-not (Test-Path $frontendDist)) {
        Write-Host "未找到 frontend/dist，正在构建前端..." -ForegroundColor Yellow
        Push-Location $Frontend
        try {
            npm run build
        } finally {
            Pop-Location
        }
    }

    $url = "http://127.0.0.1:$Port"
    Write-Host ""
    Write-Host "演示模式：$url" -ForegroundColor Green
    Write-Host "按 Ctrl+C 停止服务。"
    Write-Host ""

    if ($OpenBrowser) {
        Start-Process $url
    }

    Push-Location $Backend
    try {
        $env:SERVE_FRONTEND = "true"
        if ($Background) {
            $proc = Start-Process -FilePath $venvPython `
                -ArgumentList @("-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "$Port") `
                -WorkingDirectory $Backend `
                -PassThru `
                -WindowStyle Hidden
            Save-Pid "backend" $proc.Id
            Write-Host "已在后台启动（PID $($proc.Id)）。停止请运行 stop.cmd 或 .\scripts\stop.ps1"
            if ($OpenBrowser) { Start-Process $url }
            return
        }

        & $venvPython -m uvicorn app.main:app --host 127.0.0.1 --port $Port
    } finally {
        Pop-Location
        Remove-Item Env:SERVE_FRONTEND -ErrorAction SilentlyContinue
    }
}

function Start-Dev {
    $backendUrl = "http://127.0.0.1:$Port"
    $frontendUrl = "http://127.0.0.1:5173"

    Write-Host ""
    Write-Host "开发模式：" -ForegroundColor Green
    Write-Host "  后端：$backendUrl"
    Write-Host "  前端：$frontendUrl"
    Write-Host ""

    $backendArgs = "-NoExit -Command `"Set-Location '$Backend'; `$env:SERVE_FRONTEND='false'; & '$venvPython' -m uvicorn app.main:app --reload --host 127.0.0.1 --port $Port`""
    $frontendArgs = "-NoExit -Command `"Set-Location '$Frontend'; npm run dev`""

    $backendProc = Start-Process powershell -ArgumentList $backendArgs -PassThru
    Start-Sleep -Seconds 2
    $frontendProc = Start-Process powershell -ArgumentList $frontendArgs -PassThru

    Save-Pid "backend" $backendProc.Id
    Save-Pid "frontend" $frontendProc.Id

    Write-Host "已在新窗口启动前后端。"
    Write-Host "关闭对应 PowerShell 窗口，或运行 stop.cmd 停止。"
    Write-Host ""

    if ($OpenBrowser) {
        Start-Sleep -Seconds 2
        Start-Process $frontendUrl
    }
}

Ensure-Installed
New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null

if ($Mode -eq "Demo") {
    Start-Demo
} else {
    Start-Dev
}
