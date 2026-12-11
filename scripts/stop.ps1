#Requires -Version 5.1
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$RuntimeDir = Join-Path $Root ".runtime"

function Stop-ByPidFile([string]$Name) {
    $pidFile = Join-Path $RuntimeDir "$Name.pid"
    if (-not (Test-Path $pidFile)) {
        return $false
    }

    $processId = [int](Get-Content $pidFile -Raw).Trim()
    Remove-Item $pidFile -Force

    $proc = Get-Process -Id $processId -ErrorAction SilentlyContinue
    if ($null -eq $proc) {
        Write-Host "[$Name] 进程 $processId 已不存在。"
        return $false
    }

    Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue
    Write-Host "[$Name] 已停止进程 $processId。"
    return $true
}

Write-Host ""
Write-Host "A3 个性化学习系统 - 停止服务" -ForegroundColor Yellow
Write-Host ""

if (-not (Test-Path $RuntimeDir)) {
    Write-Host "未发现运行记录（.runtime）。若在前台窗口运行，请在该窗口按 Ctrl+C。"
    exit 0
}

$stopped = @()
if (Stop-ByPidFile "backend") { $stopped += "backend" }
if (Stop-ByPidFile "frontend") { $stopped += "frontend" }

if ($stopped.Count -eq 0) {
    Write-Host "没有通过脚本启动的后台进程。"
    Write-Host "开发模式若开了独立窗口，请手动关闭对应 PowerShell 窗口。"
} else {
    Write-Host ""
    Write-Host "已停止：$($stopped -join ', ')" -ForegroundColor Green
}

Write-Host ""
