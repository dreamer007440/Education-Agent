#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNTIME_DIR="$ROOT/.runtime"

stop_pid_file() {
  local name="$1"
  local pid_file="$RUNTIME_DIR/$name.pid"
  if [[ ! -f "$pid_file" ]]; then
    return 1
  fi
  local pid
  pid="$(cat "$pid_file")"
  rm -f "$pid_file"
  if kill -0 "$pid" >/dev/null 2>&1; then
    kill "$pid" >/dev/null 2>&1 || true
    echo "[$name] 已停止进程 $pid。"
    return 0
  fi
  echo "[$name] 进程 $pid 已不存在。"
  return 1
}

echo
echo "A3 个性化学习系统 - 停止服务"
echo

if [[ ! -d "$RUNTIME_DIR" ]]; then
  echo "未发现运行记录（.runtime）。若在前台运行，请按 Ctrl+C。"
  exit 0
fi

stopped=()
if stop_pid_file backend; then stopped+=("backend"); fi
if stop_pid_file frontend; then stopped+=("frontend"); fi

if [[ ${#stopped[@]} -eq 0 ]]; then
  echo "没有通过脚本启动的后台进程。"
else
  echo
  echo "已停止：${stopped[*]}"
fi

echo
