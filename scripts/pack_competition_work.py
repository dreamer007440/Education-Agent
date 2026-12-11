from __future__ import annotations

import shutil
import zipfile
from datetime import datetime
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
RELEASE_DIR = ROOT / "release"
WORK_ID = "82018554"
PACKAGE_NAME = f"{WORK_ID}作品"
STAGE_DIR = RELEASE_DIR / PACKAGE_NAME
ZIP_PATH = RELEASE_DIR / f"{PACKAGE_NAME}.zip"


EXCLUDE_DIR_NAMES = {
    ".git",
    ".venv",
    "node_modules",
    "__pycache__",
    "dist",
    "build",
    ".pytest_cache",
    "playwright-report",
    "test-results",
    ".runtime",
    "data",
    "generated_assets",
}

EXCLUDE_SUFFIXES = {
    ".pyc",
    ".pyo",
    ".db",
    ".sqlite",
    ".faiss",
    ".log",
    ".zip",
    ".pdf",
    ".png",
    ".docx",
    ".xlsx",
}

KEEP_ENV_NAMES = {".env.example", ".env.demo", ".env.ai.example"}


def should_skip(path: Path) -> bool:
    parts = set(path.parts)
    if parts & EXCLUDE_DIR_NAMES:
        return True
    name = path.name
    if name.startswith(".env") and name not in KEEP_ENV_NAMES:
        return True
    return path.suffix.lower() in EXCLUDE_SUFFIXES


def copy_file(src: Path, dst: Path) -> None:
    if not src.exists() or should_skip(src):
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dst)


def copy_tree(src: Path, dst: Path) -> None:
    if not src.exists():
        return
    for file in src.rglob("*"):
        if not file.is_file():
            continue
        rel = file.relative_to(src)
        if should_skip(rel) or should_skip(file):
            continue
        copy_file(file, dst / rel)


def write_text(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8", newline="\r\n")


def write_cmd(path: Path, content: str) -> None:
    write_text(path, content.strip() + "\r\n")


def build_stage() -> None:
    if STAGE_DIR.exists():
        shutil.rmtree(STAGE_DIR)
    if ZIP_PATH.exists():
        ZIP_PATH.unlink()
    STAGE_DIR.mkdir(parents=True, exist_ok=True)

    copy_tree(ROOT / "backend" / "app", STAGE_DIR / "backend" / "app")
    copy_tree(ROOT / "backend" / "scripts", STAGE_DIR / "backend" / "scripts")
    copy_tree(ROOT / "backend" / "tests", STAGE_DIR / "backend" / "tests")
    copy_file(ROOT / "backend" / "requirements.txt", STAGE_DIR / "backend" / "requirements.txt")
    copy_file(ROOT / "backend" / ".env.example", STAGE_DIR / "backend" / ".env.example")

    copy_tree(ROOT / "frontend" / "src", STAGE_DIR / "frontend" / "src")
    for name in [
        "package.json",
        "package-lock.json",
        "index.html",
        "vite.config.ts",
        "tsconfig.json",
        "tailwind.config.js",
        "postcss.config.js",
        "playwright.config.ts",
    ]:
        copy_file(ROOT / "frontend" / name, STAGE_DIR / "frontend" / name)

    copy_tree(ROOT / "scripts", STAGE_DIR / "scripts")
    for name in ["install.cmd", "start.cmd", "stop.cmd", "uninstall.cmd", "README.md", ".gitignore"]:
        copy_file(ROOT / name, STAGE_DIR / name)

    docs_dir = STAGE_DIR / "docs"
    docs_dir.mkdir(parents=True, exist_ok=True)
    for name in [
        "部署说明.md",
        "系统功能说明-评委精简版.md",
        "答辩演示主线与截图表.md",
        "推荐算法与学习评估技术方案.md",
        "PPT答辩设计方案.md",
    ]:
        copy_file(ROOT / "docs" / name, docs_dir / name)

    write_runtime_files()


def write_runtime_files() -> None:
    write_text(
        STAGE_DIR / "backend" / ".env.demo",
        """APP_ENV=demo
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
""",
    )
    write_text(
        STAGE_DIR / "backend" / ".env.ai.example",
        """APP_ENV=production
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
""",
    )

    write_cmd(
        STAGE_DIR / "1-启动演示模式.cmd",
        r"""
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
""",
    )
    write_cmd(
        STAGE_DIR / "2-配置完整AI能力.cmd",
        r"""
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
""",
    )
    write_cmd(
        STAGE_DIR / "3-启动完整AI模式.cmd",
        r"""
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
""",
    )
    write_cmd(
        STAGE_DIR / "停止服务.cmd",
        r"""
@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop.ps1"
pause
""",
    )
    write_cmd(
        STAGE_DIR / "卸载运行环境.cmd",
        r"""
@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\uninstall.ps1"
pause
""",
    )
    write_text(
        STAGE_DIR / "README-请先看.txt",
        """智学多体：面向《数据结构》的个性化学习多智能体平台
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
- 首次启动会自动创建 backend\\.env，内容来自 backend\\.env.demo。

模式二：完整 AI 能力模式（适合答辩现场）
1. 双击【2-配置完整AI能力.cmd】。
2. 在打开的 backend\\.env 中填写 LLM / Spark TTI / HiDream 等密钥。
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
""",
    )
    write_text(
        STAGE_DIR / "release-info.txt",
        f"""作品编号：{WORK_ID}
作品名称：智学多体：面向《数据结构》的个性化学习多智能体平台
包类型：作品安装/可执行文件包
默认入口：1-启动演示模式.cmd
默认访问地址：http://127.0.0.1:8000
敏感信息：未包含真实 .env 或 API Key
打包时间：{datetime.now().strftime("%Y-%m-%d %H:%M:%S")}
""",
    )


def make_zip() -> None:
    if ZIP_PATH.exists():
        ZIP_PATH.unlink()
    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file in sorted(STAGE_DIR.rglob("*")):
            if not file.is_file():
                continue
            rel = file.relative_to(STAGE_DIR)
            if should_skip(rel):
                continue
            zf.write(file, rel.as_posix())


def audit_zip() -> list[str]:
    problems: list[str] = []
    required = {
        "1-启动演示模式.cmd",
        "2-配置完整AI能力.cmd",
        "3-启动完整AI模式.cmd",
        "停止服务.cmd",
        "README-请先看.txt",
        "backend/app/main.py",
        "frontend/package.json",
        "backend/.env.demo",
        "backend/.env.ai.example",
    }
    forbidden_substrings = [
        ".git/",
        ".venv/",
        "node_modules/",
        "__pycache__/",
        "generated_assets/",
        "backend/.env",
    ]
    forbidden_suffixes = [".db", ".sqlite", ".faiss", ".pyc", ".zip", ".pdf", ".docx", ".xlsx"]
    with zipfile.ZipFile(ZIP_PATH, "r") as zf:
        names = set(zf.namelist())
        for item in required:
            if item not in names:
                problems.append(f"缺少必要文件：{item}")
        for name in names:
            if name in {"backend/.env.demo", "backend/.env.ai.example", "backend/.env.example"}:
                continue
            if any(part in name for part in forbidden_substrings):
                problems.append(f"疑似敏感/冗余路径：{name}")
            if any(name.lower().endswith(suffix) for suffix in forbidden_suffixes):
                problems.append(f"疑似非源码文件：{name}")
    return problems


def main() -> None:
    RELEASE_DIR.mkdir(parents=True, exist_ok=True)
    build_stage()
    make_zip()
    problems = audit_zip()
    print(ZIP_PATH)
    print(f"size={ZIP_PATH.stat().st_size}")
    if problems:
        print("audit=failed")
        for problem in problems:
            print(problem)
        raise SystemExit(1)
    print("audit=passed")


if __name__ == "__main__":
    main()
