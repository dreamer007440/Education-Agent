# 开源与 AI 工具合规说明（显著专区）

> 本文档用于满足赛题要求：在提交材料显著位置标注开源项目、前沿 AI 工具/框架的名称、来源与协议，并说明用途。

## 1. 本仓库技术栈与开源许可（摘要）

| 组件 | 用途 | 来源 / 协议（常见） |
|------|------|---------------------|
| Python 3.x | 后端运行语言 | PSF License |
| FastAPI | Web API 框架 | MIT License |
| Uvicorn | ASGI 服务器 | BSD License |
| SQLAlchemy | ORM / 数据库访问 | MIT License |
| Pydantic / pydantic-settings | 配置与数据校验 | MIT License |
| NumPy | 数值与向量运算 | BSD License |
| FAISS (`faiss-cpu`) | 向量检索索引 | MIT License（以官方发布为准） |
| python-docx | 解析 `.docx` | MIT License |
| pypdf | 解析 `.pdf` | BSD License（以包元数据为准） |
| python-pptx | 解析 `.pptx` | MIT License |
| Node.js / npm | 前端构建与依赖管理 | 各包以 `package.json` 锁定的许可证为准 |
| React / Vite / TypeScript / TailwindCSS | 前端 UI 与构建 | MIT 等（以各依赖声明为准） |
| @playwright/test | 前端 E2E 测试（可选） | Apache-2.0 |

**说明**：最终以各依赖在 `backend/requirements.txt`、`frontend/package-lock.json`（若存在）或官方仓库声明的许可证为准；答辩材料中可附一页“依赖清单导出”作为佐证。

## 2. 大模型与外部 AI 服务（可选）

系统支持 **OpenAI 兼容** 的 HTTP API，用于：

- 对话补全（资源/路径/答疑等）
- 文本向量（embedding，用于检索）
- 图像生成（`/v1/images/generations`，用于「真实知识点图解」）

**比赛默认服务商**：科大讯飞星火（XFYUN Spark）。  
**配置项**（见 `backend/.env.example` 与本地 `backend/.env`）：

- `LLM_ENABLED`、`LLM_API_KEY`、`LLM_BASE_URL`、`LLM_MODEL`
- `LLM_EMBEDDING_MODEL`
- `IMAGE_GENERATION_ENABLED`、`LLM_IMAGE_MODEL`
- 如需网关透传参数：`LLM_EXTRA_HEADERS`（JSON 字符串）

**合规要点**：

1. 使用哪家云厂商或网关，须在答辩 PPT/说明书中写明 **服务提供方、账号归属、数据是否出境**（按学校/比赛要求填写）。
2. **不得**在仓库中提交真实 API Key；仅通过环境变量或本地 `.env`（已加入 `.gitignore`）注入。
3. 图像生成提示词已限制为教育场景、避免敏感内容；生成结果仍建议人工抽查。
4. 最终提交口径统一为：**人工审查、人工验收、人工测试**，并保留演示截图/录屏作为佐证。

## 3. AI Coding 工具使用说明（赛题要求）

本仓库在开发阶段 **实际使用** 的 AI 辅助编程工具如下（请与答辩报名表保持一致，如有增减请同步更新本表）：

| 工具名称 | 厂商 / 来源 | 主要用途 | 人工复核方式 |
|----------|-------------|----------|----------------|
| **Cursor**（含 Agent / 对话式编辑） | [https://cursor.com](https://cursor.com)（商业产品，以官网用户协议为准） | 代码生成与修改建议、跨文件重构、接口联调、测试与文档初稿起草 | 所有入库代码 **人工 diff 审查**；关键路径 **本地运行**（`npm run build`、`python -m unittest` 等）通过后方可提交 |

**未使用或可选**：若团队成员另使用 GitHub Copilot、通义灵码等，请在本表追加一行，并注明协议链接。

**人工复核原则**：

- 所有合并入主分支的代码均经过 **人工审查** 与 **本地/CI 可运行性验证**（如 `npm run build`、后端单测等）。
- 业务口径、赛题符合性、答辩表述由团队负责人最终审定。
- 线上/现场演示前执行 **人工验收**（按答辩脚本逐项走查），确保“赛题要求-页面演示-证据文件”三者一致。
- 关键链路（画像建档、路径推荐、资源推送、评估统计）执行 **人工测试** 并保留截图或录屏证据。

## 4. 数据集与课程资料

- 课程知识库由参赛队 **自行构造** 的高校课程文档（见 `data/raw/` 等目录说明）。
- 上传资料须保证 **版权与授权** 合规；演示用资料建议使用自有编写或明确授权的开源教材节选。

## 5. 变更记录

| 日期 | 说明 |
|------|------|
| 2026-04-17 | 增补图像生成 API 多模态最小闭环说明；整理开源与 AI 服务合规条目 |
| 2026-04-17 | 明确 AI Coding 工具为 Cursor 并表格化用途与复核方式 |
