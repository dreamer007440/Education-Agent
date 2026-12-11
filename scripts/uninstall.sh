#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
PURGE=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --purge) PURGE=true; shift ;;
    *) echo "未知参数: $1"; exit 1 ;;
  esac
done

step() { echo ">> $1"; }

remove_if_exists() {
  if [[ -e "$1" ]]; then
    rm -rf "$1"
    echo "   已删除 $2"
  fi
}

echo
echo "A3 个性化学习系统 - 卸载"
echo

if [[ "$PURGE" == "true" ]]; then
  read -r -p "将删除虚拟环境、依赖、数据库与 .env，确认请输入 yes: " confirm
  if [[ "$confirm" != "yes" ]]; then
    echo "已取消。"
    exit 0
  fi
else
  echo "默认卸载：仅删除虚拟环境、node_modules、构建产物与运行缓存。"
  echo "若要同时删除数据库与 .env，请使用：./scripts/uninstall.sh --purge"
  echo
fi

"$(dirname "${BASH_SOURCE[0]}")/stop.sh"

step "清理安装产物..."
remove_if_exists "$BACKEND/.venv" "backend/.venv"
remove_if_exists "$FRONTEND/node_modules" "frontend/node_modules"
remove_if_exists "$FRONTEND/dist" "frontend/dist"
remove_if_exists "$FRONTEND/.vite" "frontend/.vite"
remove_if_exists "$ROOT/.runtime" ".runtime"

if [[ "$PURGE" == "true" ]]; then
  step "清理数据与配置..."
  remove_if_exists "$BACKEND/.env" "backend/.env"
  remove_if_exists "$BACKEND/a3_learning.db" "backend/a3_learning.db"
  remove_if_exists "$BACKEND/data/generated_assets" "backend/data/generated_assets"
fi

echo
echo "卸载完成。"
echo "重新安装请运行 ./scripts/install.sh"
echo
