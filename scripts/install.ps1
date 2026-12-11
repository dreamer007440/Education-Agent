#Requires -Version 5.1
param(
    [switch]$SkipFrontendBuild
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root "backend"
$Frontend = Join-Path $Root "frontend"
$Venv = Join-Path $Backend ".venv"
$EnvFile = Join-Path $Backend ".env"
$EnvExample = Join-Path $Backend ".env.example"
$RuntimeDir = Join-Path $Root ".runtime"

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

function Get-NodeCommand {
    try {
        $version = (& node --version 2>&1).Trim().TrimStart("v")
        $major = [int]($version.Split(".")[0])
        if ($major -lt 20) {
            throw "Node.js 版本过低：$version，需要 20.x 或更高。"
        }
        return "node"
    } catch {
        throw "未找到 Node.js 20+。请从 https://nodejs.org/ 安装 LTS 版本。"
    }
}

Write-Host ""
Write-Host "A3 个性化学习系统 - 安装" -ForegroundColor Green
Write-Host "项目目录: $Root"
Write-Host ""

Write-Step "检查 Python..."
$python = Get-PythonCommand
Write-Host "   使用: $($python.Cmd) $($python.Args -join ' ')"

Write-Step "检查 Node.js..."
Get-NodeCommand | Out-Null
Write-Host "   使用: node $(node --version)"

New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null

Write-Step "创建 Python 虚拟环境..."
if (-not (Test-Path $Venv)) {
    & $python.Cmd @($python.Args + "-m", "venv", $Venv)
} else {
    Write-Host "   虚拟环境已存在，跳过创建。"
}

$venvPython = Join-Path $Venv "Scripts\python.exe"
if (-not (Test-Path $venvPython)) {
    throw "虚拟环境创建失败：$venvPython"
}

Write-Step "安装 Python 依赖..."
& $venvPython -m pip install --upgrade pip | Out-Null
& $venvPython -m pip install -r (Join-Path $Backend "requirements.txt")

Write-Step "准备环境变量..."
if (-not (Test-Path $EnvFile)) {
    Copy-Item $EnvExample $EnvFile
    Write-Host "   已从 .env.example 复制 .env，可按需修改 LLM 等配置。"
} else {
    Write-Host "   .env 已存在，保留当前配置。"
}

Write-Step "安装前端依赖..."
Push-Location $Frontend
try {
    npm install
    if (-not $SkipFrontendBuild) {
        Write-Step "构建前端（单端口演示模式需要）..."
        npm run build
    } else {
        Write-Host "   已跳过前端构建（-SkipFrontendBuild）。"
    }
} finally {
    Pop-Location
}

Write-Host ""
Write-Host "安装完成。" -ForegroundColor Green
Write-Host ""
Write-Host "下一步："
Write-Host "  演示模式（推荐）：双击 start.cmd 或运行 .\scripts\start.ps1"
Write-Host "  开发模式：       .\scripts\start.ps1 -Mode Dev"
Write-Host "  卸载依赖：       .\scripts\uninstall.ps1"
Write-Host ""
