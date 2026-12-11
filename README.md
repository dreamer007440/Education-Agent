# A3 数据结构个性化学习多智能体系统

面向高校**《数据结构》**课程的 Web 应用：动态学生画像、学习路径、个性化资源、**FAISS + 关键词混合检索**的知识助理、学习评估与可调优、**可执行多智能体任务链**（启动 / 轮询 / 重试 / 历史），以及 **SSE 流式**资源生成与知识问答、**基础安全过滤**与**多模态资产**（真实图解 API、讲义短视频草稿 JSON/Markdown）。

**English:** A PC web stack (React + FastAPI) for personalized DS learning with RAG, streaming APIs, agent workflow tasks, and optional LLM / image generation via OpenAI-compatible endpoints.

## 功能概览（与仓库一致）

| 模块 | 说明 |
|------|------|
| 工作台 | 系统指标、画像联动、行为与评估摘要 |
| 学生画像 | 表单建档 + **对话解析**（**LLM 结构化 JSON 优先，失败则规则兜底**；返回字段级 **confidence**） |
| 学习路径 | 阶段规划、行为记录、行为驱动调优 |
| 资源中心 | 流式生成、导出 Markdown、**Markdown 富展示**（GFM 表格/代码块/引用）、图解与视频草稿接口 |
| 知识助理 | `ask/stream` 流式答疑、检索模式 |
| 知识库管理 | 上传 **md / txt / docx / pdf / pptx**、预览、删除、重建索引 |
| 智能体页 | 工作流状态 + **真实任务** start / get / retry / list |
| 评估页 | 报告、行为趋势、安全与多模态指标 |

## 仓库结构

- `backend/`：FastAPI、SQLAlchemy、业务服务与 `data/`（SQLite、知识块、FAISS 索引、生成资产）
- `frontend/`：React 18 + Vite + TypeScript + TailwindCSS；`react-markdown` + `remark-gfm` 用于正文/答复渲染
- `docs/`：系统说明、架构、测试、演示脚本、**开源与 AI 工具合规**、检索评测、性能与 SLA、P0/P1 证据页等

## 快速启动

### 一键安装 / 运行 / 卸载（推荐给别人用）

**环境要求：** Python 3.11+、Node.js 20+（仅安装阶段需要，演示运行时可不启 Node）

| 操作 | Windows（双击或 PowerShell） | macOS / Linux |
|------|------------------------------|---------------|
| 安装 | `install.cmd` 或 `.\scripts\install.ps1` | `./scripts/install.sh` |
| 运行（演示，单端口） | `start.cmd` → 浏览器打开 http://127.0.0.1:8000 | `./scripts/start.sh --open-browser` |
| 运行（开发，热更新） | `start-dev.cmd` 或 `.\scripts\start.ps1 -Mode Dev` | `./scripts/start.sh --dev --open-browser` |
| 停止 | `stop.cmd`（后台模式）或前台窗口 `Ctrl+C` | `./scripts/stop.sh` |
| 卸载 | `uninstall.cmd` 或 `.\scripts\uninstall.ps1` | `./scripts/uninstall.sh` |
| 彻底卸载（含数据库） | `.\scripts\uninstall.ps1 -Purge` | `./scripts/uninstall.sh --purge` |

演示模式由后端托管 `frontend/dist`，**只需一个端口 8000**，对方无需单独启动前端。

### 打包演示包（对方无需源码、保留你的数据）

在你本机执行一次打包，将生成的 zip 发给对方即可：

```powershell
# 双击或运行
pack-demo.cmd

# 若希望对方也能使用 AI 生成（会打包你的 API 密钥，请谨慎）
.\scripts\pack-demo.ps1 -KeepLlmKeys
```

输出在 `release/A3智学演示包-日期时间.zip`。对方解压后：**安装.cmd → 启动.cmd**，只需 Python，无需 Node.js 与源代码。

首次使用前请将整个项目文件夹拷贝到对方电脑（或 `git clone`），再运行安装脚本。

### 手动启动（开发调试）

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload
```

### 前端

```powershell
cd frontend
npm install
npm run dev
```

### 可选：LLM 与多模态

在 `backend/.env` 中配置 OpenAI 兼容网关（详见 `docs/LLM配置说明.md`）。图像图解与向量 embedding 依赖相应开关与模型名。

### 合规

见 **`docs/开源与AI工具合规说明.md`**（开源许可、外部 AI 服务、**AI Coding 工具**与人工复核说明）。

项目交付口径统一为：**人工审查、人工验收、人工测试**。AI 工具仅辅助研发，不替代最终责任判定。

本项目比赛演示默认采用**科大讯飞星火（XFYUN Spark）**作为大模型服务（通过 OpenAI 兼容接口接入），并保留可复现实验配置与人工复核证据。

### 测试

```powershell
cd backend
python -m unittest discover -s tests -p "test_*.py"
```

```powershell
cd frontend
npm run build
npm run test:e2e
```

## 数据库

默认 **SQLite**，便于开箱演示；生产可改为 PostgreSQL 并设置 `DATABASE_URL`。

## 更多文档

- `docs/系统功能说明.md` / `docs/系统功能说明-评委精简版.md`
- `docs/部署说明.md`、`docs/测试说明书.md`、`docs/演示脚本.md`
- `docs/检索评测报告.md`、`docs/性能指标与SLA.md`
