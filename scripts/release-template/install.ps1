#Requires -Version 5.1
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root "backend"
$Venv = Join-Path $Backend ".venv"
$venvPython = Join-Path $Venv "Scripts\python.exe"

function Write-Step([string]$Message) {
    Write-Host ">> $Message" -ForegroundColor Cyan
}

function Get-PythonCommand {
    $candidates = @(
        @{ Cmd = "py"; Args = @("-3.11") },
        @{ Cmd = "py"; Args = @("-3") },
        @{ Cmd = "python"; Args = @() },
        @{ Cmd = "python3"; Args = @() }
    )
    foreach ($item in $candidates) {
        try {
            $output = & $item.Cmd @($item.Args + "--version") 2>&1 | Out-String
            if ($output -match "Python 3\.(1[1-9]|[2-9]\d)") {
                return @{ Cmd = $item.Cmd; Args = $item.Args }
            }
        } catch {}
    }
    throw "未找到 Python 3.11+。请从 https://www.python.org/downloads/ 安装，并勾选 Add to PATH。"
}

Write-Host ""
Write-Host "A3 智学系统 - 演示包安装" -ForegroundColor Green
Write-Host "（无需 Node.js，无需查看源代码）"
Write-Host ""

Write-Step "检查 Python..."
$python = Get-PythonCommand
Write-Host "   使用: $($python.Cmd) $($python.Args -join ' ')"

Write-Step "创建 Python 虚拟环境..."
if (-not (Test-Path $Venv)) {
    & $python.Cmd @($python.Args + "-m", "venv", $Venv)
} else {
    Write-Host "   虚拟环境已存在，跳过创建。"
}

if (-not (Test-Path $venvPython)) {
    throw "虚拟环境创建失败。"
}

Write-Step "安装运行依赖（首次约 1-3 分钟）..."
& $venvPython -m pip install --upgrade pip | Out-Null
& $venvPython -m pip install -r (Join-Path $Backend "requirements.txt")

Write-Host ""
Write-Host "安装完成。请双击「启动.cmd」打开系统。" -ForegroundColor Green
Write-Host ""
Write-Host "演示账号（如已打包）："
Write-Host "  学生 student01 / 123456"
Write-Host "  教师 teacher01 / 123456"
Write-Host "  管理员 admin01 / 123456"
Write-Host ""
