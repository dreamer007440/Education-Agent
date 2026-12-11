# 赛题要求映射表-PPT版

| 赛题要求 | 页面 | 接口 | 代码位置 | 证据/截图建议 |
|---|---|---|---|---|
| 对话式学习画像 | 学生画像 | `/api/profile-ai/conversation` `/api/profile-ai/conversation/create` | `ProfilePage.tsx` `routes_profile_ai.py` | 对话输入、字段置信度、更新日志 |
| 多智能体协同资源生成 | 智能体协同 / 资源中心 | `/api/agents/tasks/*` `/api/resources/generate-stream` | `AgentsPage.tsx` `ResourcesPage.tsx` | 智能体步骤、进度流、资源矩阵 |
| 个性化学习路径 | 学习路径 | `/api/learning-paths` `/api/learning-paths/adjust` | `LearningPathPage.tsx` | 阶段卡片、推荐资源、周计划 |
| 多模态资源 | 资源中心 | `/api/resources/{id}/knowledge-diagram` `/api/resources/{id}/video-draft` | `generation_service.py` `ResourcesPage.tsx` | 图解、视频分镜、PPT 大纲 |
| 智能辅导 | 知识助理 | `/api/knowledge/ask` `/api/knowledge/ask/stream` `/api/knowledge/diagram` | `KnowledgePage.tsx` | 引用来源、证据映射、图解说明 |
| 学习效果评估 | 学习评估 | `/api/evaluation/report` | `EvaluationPage.tsx` | 前后测对比、闭环状态、调优建议 |
| 防幻觉与内容安全 | 知识助理 / 资源中心 / 学习评估 | `/api/knowledge/*` `/api/resources/*` | `safety_service.py` | 安全策略、降级原因、拦截统计 |
| 知识库管理 | 知识库管理 | `/api/knowledge/upload` `/api/knowledge/reindex` | `AdminKnowledgePage.tsx` | 上传、预览、重建索引 |
