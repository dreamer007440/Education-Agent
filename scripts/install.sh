#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
VENV="$BACKEND/.venv"
ENV_FILE="$BACKEND/.env"
ENV_EXAMPLE="$BACKEND/.env.example"
RUNTIME_DIR="$ROOT/.runtime"
SKIP_FRONTEND_BUILD=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-frontend-build) SKIP_FRONTEND_BUILD=true; shift ;;
    *) echo "未知参数: $1"; exit 1 ;;
  esac
done

step() { echo ">> $1"; }

find_python() {
  for cmd in python3.11 python3 python; do
    if command -v "$cmd" >/dev/null 2>&1; then
      local ver
      ver="$("$cmd" --version 2>&1 | awk '{print $2}')"
      local major minor
      major="${ver%%.*}"
      minor="${ver#*.}"; minor="${minor%%.*}"
      if [[ "$major" -eq 3 && "$minor" -ge 11 ]]; then
        echo "$cmd"
        return 0
      fi
    fi
  done
  echo "未找到 Python 3.11+。" >&2
  exit 1
}

echo
echo "A3 个性化学习系统 - 安装"
echo "项目目录: $ROOT"
echo

step "检查 Python..."
PYTHON="$(find_python)"
echo "   使用: $PYTHON ($($PYTHON --version))"

step "检查 Node.js..."
if ! command -v node >/dev/null 2>&1; then
  echo "未找到 Node.js 20+。" >&2
  exit 1
fi
NODE_MAJOR="$(node --version | sed 's/^v//' | cut -d. -f1)"
if [[ "$NODE_MAJOR" -lt 20 ]]; then
  echo "Node.js 版本过低，需要 20.x 或更高。" >&2
  exit 1
fi
echo "   使用: node $(node --version)"

mkdir -p "$RUNTIME_DIR"

step "创建 Python 虚拟环境..."
if [[ ! -d "$VENV" ]]; then
  "$PYTHON" -m venv "$VENV"
else
  echo "   虚拟环境已存在，跳过创建。"
fi

step "安装 Python 依赖..."
"$VENV/bin/python" -m pip install --upgrade pip >/dev/null
"$VENV/bin/python" -m pip install -r "$BACKEND/requirements.txt"

step "准备环境变量..."
if [[ ! -f "$ENV_FILE" ]]; then
  cp "$ENV_EXAMPLE" "$ENV_FILE"
  echo "   已从 .env.example 复制 .env。"
else
  echo "   .env 已存在，保留当前配置。"
fi

step "安装前端依赖..."
(
  cd "$FRONTEND"
  npm install
  if [[ "$SKIP_FRONTEND_BUILD" == "false" ]]; then
    step "构建前端（单端口演示模式需要）..."
    npm run build
  else
    echo "   已跳过前端构建（--skip-frontend-build）。"
  fi
)

echo
echo "安装完成。"
echo
echo "下一步："
echo "  演示模式：./scripts/start.sh"
echo "  开发模式： ./scripts/start.sh --dev"
echo "  卸载：     ./scripts/uninstall.sh"
echo
