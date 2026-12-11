#Requires -Version 5.1
param(
    [switch]$Purge
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root "backend"
$Frontend = Join-Path $Root "frontend"
$StopScript = Join-Path $PSScriptRoot "stop.ps1"

function Write-Step([string]$Message) {
    Write-Host ">> $Message" -ForegroundColor Cyan
}

function Remove-IfExists([string]$Path, [string]$Label) {
    if (Test-Path $Path) {
        Remove-Item $Path -Recurse -Force
        Write-Host "   已删除 $Label"
    }
}

Write-Host ""
Write-Host "A3 个性化学习系统 - 卸载" -ForegroundColor Yellow
Write-Host ""

if ($Purge) {
    $confirm = Read-Host "将删除虚拟环境、依赖、数据库与 .env，确认请输入 yes"
    if ($confirm -ne "yes") {
        Write-Host "已取消。"
        exit 0
    }
} else {
    Write-Host "默认卸载：仅删除虚拟环境、node_modules、构建产物与运行缓存。"
    Write-Host "若要同时删除数据库与 .env，请使用：.\scripts\uninstall.ps1 -Purge"
    Write-Host ""
}

& $StopScript

Write-Step "清理安装产物..."
Remove-IfExists (Join-Path $Backend ".venv") "backend/.venv"
Remove-IfExists (Join-Path $Frontend "node_modules") "frontend/node_modules"
Remove-IfExists (Join-Path $Frontend "dist") "frontend/dist"
Remove-IfExists (Join-Path $Frontend ".vite") "frontend/.vite"
Remove-IfExists (Join-Path $Root ".runtime") ".runtime"

if ($Purge) {
    Write-Step "清理数据与配置..."
    Remove-IfExists (Join-Path $Backend ".env") "backend/.env"
    Remove-IfExists (Join-Path $Backend "a3_learning.db") "backend/a3_learning.db"
    Remove-IfExists (Join-Path $Backend "data\generated_assets") "backend/data/generated_assets"
}

Write-Host ""
Write-Host "卸载完成。" -ForegroundColor Green
Write-Host "重新安装请运行 install.cmd 或 .\scripts\install.ps1"
Write-Host ""
