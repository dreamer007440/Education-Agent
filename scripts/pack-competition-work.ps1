#Requires -Version 5.1
param(
    [string]$WorkId = "82018554"
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$ReleaseDir = Join-Path $Root "release"
$PackageName = "$WorkId`作品"
$StageDir = Join-Path $ReleaseDir $PackageName
$ZipPath = Join-Path $ReleaseDir "$PackageName.zip"

function Write-Step([string]$Message) {
    Write-Host ">> $Message" -ForegroundColor Cyan
}

function Ensure-Directory([string]$Path) {
    New-Item -ItemType Directory -Force -Path $Path | Out-Null
}

function Copy-Tree([string]$Source, [string]$Destination) {
    if (-not (Test-Path $Source)) {
        return
    }
    Ensure-Directory $Destination
    Get-ChildItem -Path $Source -Recurse -File | ForEach-Object {
        $relative = $_.FullName.Substring((Resolve-Path $Source).Path.Length).TrimStart("\", "/")
        $target = Join-Path $Destination $relative
        Ensure-Directory (Split-Path $target -Parent)
        Copy-Item -LiteralPath $_.FullName -Destination $target -Force
    }
}

function Copy-FileIfExists([string]$Source, [string]$Destination) {
    if (Test-Path $Source) {
        Ensure-Directory (Split-Path $Destination -Parent)
        Copy-Item -LiteralPath $Source -Destination $Destination -Force
    }
}

function Remove-Noise([string]$Path) {
    $patterns = @(
        ".git", ".venv", "node_modules", "__pycache__", "dist", "build", ".pytest_cache", "playwright-report",
        "test-results", ".runtime", "data", "generated_assets"
    )
    foreach ($pattern in $patterns) {
        Get-ChildItem -Path $Path -Recurse -Force -Directory -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -eq $pattern } |
            ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
    }
    $filePatterns = @("*.pyc", "*.pyo", "*.db", "*.sqlite", "*.faiss", "*.log", "*.zip", "*.pdf", "*.png", "*.docx", "*.xlsx")
    foreach ($pattern in $filePatterns) {
        Get-ChildItem -Path $Path -Recurse -Force -File -Filter $pattern -ErrorAction SilentlyContinue |
            ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue }
    }
    Get-ChildItem -Path $Path -Recurse -Force -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -like ".env*" -and $_.Name -ne ".env.example" } |
        ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue }
}

function Write-Utf8NoBom([string]$Path, [string]$Content) {
    Ensure-Directory (Split-Path $Path -Parent)
    $encoding = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, $Content, $encoding)
}

function Write-Batch([string]$Path, [string]$Content) {
    Write-Utf8NoBom $Path $Content
}

function Write-Text([string]$Path, [string]$Content) {
    Write-Utf8NoBom $Path $Content
}

Write-Host ""
Write-Host "中国软件杯作品包打包：$PackageName.zip" -ForegroundColor Green
Write-Host ""

Ensure-Directory $ReleaseDir
if (Test-Path $StageDir) {
    Remove-Item -LiteralPath $StageDir -Recurse -Force
}
if (Test-Path $ZipPath) {
    Remove-Item -LiteralPath $ZipPath -Force
}
Ensure-Directory $StageDir

Write-Step "复制后端源码"
Copy-Tree (Join-Path $Root "backend\app") (Join-Path $StageDir "backend\app")
Copy-Tree (Join-Path $Root "backend\scripts") (Join-Path $StageDir "backend\scripts")
Copy-Tree (Join-Path $Root "backend\tests") (Join-Path $StageDir "backend\tests")
Copy-FileIfExists (Join-Path $Root "backend\requirements.txt") (Join-Path $StageDir "backend\requirements.txt")
Copy-FileIfExists (Join-Path $Root "backend\.env.example") (Join-Path $StageDir "backend\.env.example")

Write-Step "复制前端源码"
Copy-Tree (Join-Path $Root "frontend\src") (Join-Path $StageDir "frontend\src")
foreach ($file in @(
    "package.json", "package-lock.json", "index.html", "vite.config.ts", "tsconfig.json",
    "tailwind.config.js", "postcss.config.js", "playwright.config.ts"
)) {
    Copy-FileIfExists (Join-Path $Root "frontend\$file") (Join-Path $StageDir "frontend\$file")
}

Write-Step "复制运行脚本"
Copy-Tree (Join-Path $Root "scripts") (Join-Path $StageDir "scripts")
Copy-FileIfExists (Join-Path $Root "install.cmd") (Join-Path $StageDir "install.cmd")
Copy-FileIfExists (Join-Path $Root "start.cmd") (Join-Path $StageDir "start.cmd")
Copy-FileIfExists (Join-Path $Root "stop.cmd") (Join-Path $StageDir "stop.cmd")
Copy-FileIfExists (Join-Path $Root "uninstall.cmd") (Join-Path $StageDir "uninstall.cmd")
Copy-FileIfExists (Join-Path $Root "README.md") (Join-Path $StageDir "README.md")
Copy-FileIfExists (Join-Path $Root ".gitignore") (Join-Path $StageDir ".gitignore")

Write-Step "复制评委必读文档"
Ensure-Directory (Join-Path $StageDir "docs")
foreach ($file in @(
    "部署说明.md",
    "系统功能说明-评委精简版.md",
    "答辩演示主线与截图表.md",
    "推荐算法与学习评估技术方案.md",
    "PPT答辩设计方案.md"
)) {
    Copy-FileIfExists (Join-Path $Root "docs\$file") (Join-Path $StageDir "docs\$file")
}

Write-Step "写入无密钥演示配置"
$demoEnv = @"
APP_ENV=demo
DEMO_MODE=true
SERVE_FRONTEND=true
SKIP_STARTUP_MAINTENANCE=true

LLM_ENABLED=false
LLM_API_KEY=
LLM_BASE_URL=
LLM_MODEL=demo

IMAGE_GENERATION_ENABLED=false
IMAGE_GENERATION_API_KEY=
IMAGE_GENERATION_API_SECRET=
HIDREAM_IMAGE_ENABLED=false
ALLOW_STUDENT_MODEL_CHOICE=false

PPT_GENERATION_ENABLED=false
PPT_GENERATION_APP_ID=
PPT_GENERATION_API_SECRET=

LANGFUSE_ENABLED=false
LANGFUSE_PUBLIC_KEY=
LANGFUSE_SECRET_KEY=
"@
Write-Text (Join-Path $StageDir "backend\.env.demo") $demoEnv

$aiEnv = @"
APP_ENV=production
DEMO_MODE=false
SERVE_FRONTEND=true
SKIP_STARTUP_MAINTENANCE=true

LLM_ENABLED=true
LLM_API_KEY=
LLM_BASE_URL=
LLM_MODEL=

IMAGE_GENERATION_ENABLED=false
IMAGE_GENERATION_API_KEY=
IMAGE_GENERATION_API_SECRET=
HIDREAM_IMAGE_ENABLED=false
HIDREAM_API_KEY=
ALLOW_STUDENT_MODEL_CHOICE=true

PPT_GENERATION_ENABLED=false
PPT_GENERATION_APP_ID=
PPT_GENERATION_API_SECRET=

LANGFUSE_ENABLED=false
LANGFUSE_PUBLIC_KEY=
LANGFUSE_SECRET_KEY=
"@
Write-Text (Join-Path $StageDir "backend\.env.ai.example") $aiEnv

Write-Step "写入评委一键入口"
Write-Batch (Join-Path $StageDir "1-启动演示模式.cmd") @"
@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo.
echo 正在启动【无密钥演示模式】...
echo 第一次运行会自动安装 Python/Node 依赖，耗时较长，请耐心等待。
echo.
if exist "backend\.env" (
  echo 已检测到 backend\.env，保留现有配置。
) else (
  copy /Y "backend\.env.demo" "backend\.env" >nul
  echo 已生成演示配置 backend\.env。
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install.ps1"
if errorlevel 1 pause & exit /b 1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1" -Mode Demo -OpenBrowser
if errorlevel 1 pause
"@

Write-Batch (Join-Path $StageDir "2-配置完整AI能力.cmd") @"
@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo.
echo 正在准备【完整 AI 能力模式】配置文件...
copy /Y "backend\.env.ai.example" "backend\.env" >nul
echo.
echo 已生成 backend\.env。
echo 请在打开的记事本中填写 LLM / Spark TTI / HiDream 等密钥。
echo 保存关闭后，再双击【3-启动完整AI模式.cmd】。
echo.
notepad "backend\.env"
pause
"@

Write-Batch (Join-Path $StageDir "3-启动完整AI模式.cmd") @"
@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo.
echo 正在启动【完整 AI 能力模式】...
echo 请确认 backend\.env 已填写真实模型配置。
echo.
if not exist "backend\.env" (
  echo 未找到 backend\.env，请先双击【2-配置完整AI能力.cmd】。
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install.ps1"
if errorlevel 1 pause & exit /b 1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1" -Mode Demo -OpenBrowser
if errorlevel 1 pause
"@

Write-Batch (Join-Path $StageDir "停止服务.cmd") @"
@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop.ps1"
pause
"@

Write-Batch (Join-Path $StageDir "卸载运行环境.cmd") @"
@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\uninstall.ps1"
pause
"@

Write-Text (Join-Path $StageDir "README-请先看.txt") @"
智学多体：面向《数据结构》的个性化学习多智能体平台
中国软件杯作品安装/可执行文件包

推荐运行方式
1. 解压 82018554作品.zip。
2. 双击【1-启动演示模式.cmd】。
3. 等待自动安装依赖并启动服务。
4. 浏览器会自动打开：http://127.0.0.1:8000

模式一：无密钥演示模式（推荐评委快速查看）
- 不需要任何 API Key。
- 推荐、测评、错题本、教师干预、管理端业务治理可正常演示。
- AI 生成类功能使用默认示例或降级提示。
- 首次启动会自动创建 backend\.env，内容来自 backend\.env.demo。

模式二：完整 AI 能力模式（适合答辩现场）
1. 双击【2-配置完整AI能力.cmd】。
2. 在打开的 backend\.env 中填写 LLM / Spark TTI / HiDream 等密钥。
3. 保存后双击【3-启动完整AI模式.cmd】。
4. 学习助手、AI 分析建议、图解生成可调用真实模型。

运行环境要求
- Windows 10/11。
- Python 3.11 或更高版本。
- Node.js 20 或更高版本。
- 首次安装依赖需要联网。

常用入口
- 1-启动演示模式.cmd：最简单，一键运行。
- 2-配置完整AI能力.cmd：生成并编辑完整 AI 配置。
- 3-启动完整AI模式.cmd：使用真实模型配置运行。
- 停止服务.cmd：停止脚本启动的服务。
- 卸载运行环境.cmd：清理本地虚拟环境和运行产物。

注意事项
- 包内不包含真实 .env、API Key、.git、.venv、node_modules、数据库、索引和生成缓存。
- 如果外部模型不可用，不影响核心演示流程。
- 如浏览器未自动打开，请手动访问：http://127.0.0.1:8000
"@

Write-Text (Join-Path $StageDir "release-info.txt") @"
作品编号：$WorkId
作品名称：智学多体：面向《数据结构》的个性化学习多智能体平台
包类型：作品安装/可执行文件包
默认入口：1-启动演示模式.cmd
默认访问地址：http://127.0.0.1:8000
敏感信息：未包含真实 .env 或 API Key
打包时间：$(Get-Date -Format "yyyy-MM-dd HH:mm:ss")
"@

Write-Step "清理敏感和冗余文件"
Remove-Noise $StageDir

Write-Step "压缩为平台要求文件名"
Compress-Archive -Path (Join-Path $StageDir "*") -DestinationPath $ZipPath -CompressionLevel Optimal

Write-Host ""
Write-Host "打包完成：$ZipPath" -ForegroundColor Green
Write-Host ""
