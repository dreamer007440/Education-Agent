#Requires -Version 5.1
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root "backend"

function Remove-IfExists([string]$Path, [string]$Label) {
    if (Test-Path $Path) {
        Remove-Item $Path -Recurse -Force
        Write-Host "   已删除 $Label"
    }
}

Write-Host ""
Write-Host "A3 智学系统 - 卸载运行环境" -ForegroundColor Yellow
Write-Host "（演示数据与数据库会保留，仅删除 Python 虚拟环境）"
Write-Host ""

Remove-IfExists (Join-Path $Backend ".venv") "backend/.venv"

Write-Host ""
Write-Host "卸载完成。再次使用请运行「安装.cmd」。" -ForegroundColor Green
Write-Host ""
