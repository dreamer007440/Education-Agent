#Requires -Version 5.1
param(
    [int]$Port = 8000
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root "backend"
$Venv = Join-Path $Backend ".venv"
$venvPython = Join-Path $Venv "Scripts\python.exe"
$Url = "http://127.0.0.1:$Port"

if (-not (Test-Path $venvPython)) {
    Write-Host "请先运行「安装.cmd」。" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "正在启动 A3 智学系统..." -ForegroundColor Green
Write-Host "访问地址: $Url"
Write-Host "按 Ctrl+C 可停止"
Write-Host ""

Start-Process $Url

Push-Location $Backend
try {
    & $venvPython -m uvicorn app.main:app --host 127.0.0.1 --port $Port
} finally {
    Pop-Location
}
