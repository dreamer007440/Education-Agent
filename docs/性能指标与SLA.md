# 性能指标与 SLA（答辩版）

## 1. 适用范围

本页覆盖与答辩演示强相关的核心接口：

| 接口 | 方法 | 说明 |
|------|------|------|
| `/api/knowledge/ask/stream` | POST | 流式知识问答 |
| `/api/resources/generate-stream` | POST | 流式资源生成 |
| `/api/agents/tasks/start` | POST | 启动多智能体任务 |
| `/api/agents/tasks/{task_id}` | GET | 查询任务状态 |

## 2. SLA 目标

以下为“课堂演示级”目标，不等同于生产级云服务 SLA，可根据学校网络环境微调：

| 接口 | P95 目标 | P99 目标 | 超时建议 |
|------|----------|----------|----------|
| `ask/stream` 首个 `progress` | ≤ 800 ms | ≤ 1500 ms | 客户端 60s |
| `ask/stream` 最终 `done` | ≤ 25 s | ≤ 40 s | 依赖模型服务 |
| `generate-stream` 首包 | ≤ 500 ms | ≤ 1200 ms | 客户端 120s |
| `generate-stream` 完成 | ≤ 45 s | ≤ 90 s | 依赖生成链路 |
| `agents/tasks/start` | ≤ 200 ms | ≤ 500 ms | 仅任务入队 |
| `agents/tasks/{id}` | ≤ 150 ms | ≤ 400 ms | 以内存读取为主 |

## 3. 采集方法

### 3.1 浏览器与开发者工具

- 使用浏览器 `Network` 面板记录 `TTFB` 与总耗时。
- 对 SSE 接口重点记录：
  首条 `progress` 到达时间
  `done` 到达时间

### 3.2 命令行采样

建议通过环境变量传入服务地址，而不是写死本地地址：

```powershell
$env:A3_API_BASE_URL="http://your-backend-host:8000/api"
```

示例：

```bash
curl -o /dev/null -s -w "time_total=%{time_total}\n" \
  -X POST ${A3_API_BASE_URL}/agents/tasks/start \
  -H "Content-Type: application/json" \
  -d '{"profile_id":1}'
```

## 4. 统计模板

建议每个接口采集 `n >= 20` 次，混合不同时段，用 Excel 或脚本计算 P50 / P95 / P99。

| 接口 | n | P50 | P95 | P99 | 备注 |
|------|---|-----|-----|-----|------|
| ask/stream 首包 | | | | | |
| ask/stream 总耗时 | | | | | |
| generate-stream 首包 | | | | | |
| generate-stream 总耗时 | | | | | |
| tasks/start | | | | | |
| tasks/get | | | | | |

## 5. 与系统配置的关联

- `LLM_TIMEOUT_SECONDS`：模型调用超时
- SSE 阶段事件：支持前端展示“非白屏等待”
- 智能体任务轮询：支持答辩时展示任务状态与重试机制

## 6. 可观测性建议

- 增加统一 Request ID
- 为 SSE 阶段添加服务端耗时埋点
- 在答辩时强调：
  系统不仅能生成内容，还能观测生成过程与关键性能节点
