#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
VENV="$BACKEND/.venv"
RUNTIME_DIR="$ROOT/.runtime"
MODE="demo"
PORT=8000
BACKGROUND=false
OPEN_BROWSER=false

usage() {
  cat <<'EOF'
用法: ./scripts/start.sh [--demo|--dev] [--port 8000] [--background] [--open-browser]
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --demo) MODE="demo"; shift ;;
    --dev) MODE="dev"; shift ;;
    --port) PORT="$2"; shift 2 ;;
    --background) BACKGROUND=true; shift ;;
    --open-browser) OPEN_BROWSER=true; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知参数: $1"; usage; exit 1 ;;
  esac
done

save_pid() {
  mkdir -p "$RUNTIME_DIR"
  echo "$2" >"$RUNTIME_DIR/$1.pid"
}

if [[ ! -x "$VENV/bin/python" ]]; then
  echo "尚未安装。请先运行 ./scripts/install.sh" >&2
  exit 1
fi

mkdir -p "$RUNTIME_DIR"

if [[ "$MODE" == "demo" ]]; then
  if [[ ! -d "$FRONTEND/dist" ]]; then
    echo "未找到 frontend/dist，正在构建前端..."
    (cd "$FRONTEND" && npm run build)
  fi

  URL="http://127.0.0.1:$PORT"
  echo
  echo "演示模式：$URL"
  echo "按 Ctrl+C 停止服务。"
  echo

  if [[ "$OPEN_BROWSER" == "true" ]] && command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 || true
  fi

  (
    cd "$BACKEND"
    export SERVE_FRONTEND=true
    if [[ "$BACKGROUND" == "true" ]]; then
      nohup "$VENV/bin/python" -m uvicorn app.main:app --host 127.0.0.1 --port "$PORT" \
        >"$RUNTIME_DIR/backend.log" 2>&1 &
      save_pid backend $!
      echo "已在后台启动（PID $(cat "$RUNTIME_DIR/backend.pid")）。"
      echo "日志: $RUNTIME_DIR/backend.log"
      echo "停止: ./scripts/stop.sh"
    else
      exec "$VENV/bin/python" -m uvicorn app.main:app --host 127.0.0.1 --port "$PORT"
    fi
  )
else
  echo
  echo "开发模式："
  echo "  后端：http://127.0.0.1:$PORT"
  echo "  前端：http://127.0.0.1:5173"
  echo

  (
    cd "$BACKEND"
    export SERVE_FRONTEND=false
    "$VENV/bin/python" -m uvicorn app.main:app --reload --host 127.0.0.1 --port "$PORT" \
      >"$RUNTIME_DIR/backend.log" 2>&1 &
    save_pid backend $!
  )

  sleep 2

  (
    cd "$FRONTEND"
    npm run dev >"$RUNTIME_DIR/frontend.log" 2>&1 &
    save_pid frontend $!
  )

  echo "已在后台启动前后端。"
  echo "日志: $RUNTIME_DIR/backend.log , $RUNTIME_DIR/frontend.log"
  echo "停止: ./scripts/stop.sh"
  echo

  if [[ "$OPEN_BROWSER" == "true" ]] && command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://127.0.0.1:5173" >/dev/null 2>&1 || true
  fi
fi
