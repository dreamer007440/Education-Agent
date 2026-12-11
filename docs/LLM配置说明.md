# LLM 配置说明

当前系统已经支持：

- 未配置大模型时：使用模板 + 知识检索生成内容
- 配置大模型后：优先使用真实大模型生成，失败时自动回退模板

## 环境变量

在 `backend/.env` 中配置：

```env
LLM_ENABLED=true
LLM_API_KEY=your_api_key
LLM_BASE_URL=https://your-provider.example.com/v1
LLM_MODEL=your-model-name
LLM_TIMEOUT_SECONDS=30
```

### 讯飞图片生成（用于图三/图四图解）

```env
IMAGE_GENERATION_ENABLED=true
IMAGE_GENERATION_APP_ID=your_app_id
IMAGE_GENERATION_API_KEY=your_api_key
IMAGE_GENERATION_API_SECRET=your_api_secret
IMAGE_GENERATION_BASE_URL=https://spark-api.cn-huabei-1.xf-yun.com/v2.1/tti
IMAGE_GENERATION_WIDTH=512
IMAGE_GENERATION_HEIGHT=512
```

说明：

- 图三（资源包中心“生成真实图解”）和图四（知识助理“图解说明”）共用该配置。

### HiDream 图片生成（用于学生端图解模型选择）

学生端“学习资源 → 生成图解”支持在管理端开放后选择不同图解模型。需要注意：页面是否显示模型选择框，不只取决于业务开关，还取决于后端是否判定模型真实可用。

在 `backend/.env` 中补充：

```env
HIDREAM_IMAGE_ENABLED=true
HIDREAM_CREATE_URL=https://cn-huadong-1.xf-yun.com/v1/private/s3fd61810/create
HIDREAM_QUERY_URL=https://cn-huadong-1.xf-yun.com/v1/private/s3fd61810/query
HIDREAM_ASPECT_RATIO=1:1
HIDREAM_RESOLUTION=2k
```

HiDream 复用 `IMAGE_GENERATION_APP_ID`、`IMAGE_GENERATION_API_KEY`、`IMAGE_GENERATION_API_SECRET`。如果讯飞控制台未开通 HiDream 能力，后端会将 `hidream_available` 判定为不可用，学生端会自动回退到默认稳定模型 Spark TTI。

管理端图解模型配置与后端数据文件对应：

```text
backend/data/diagram_model_config.json
```

其中：

- `spark_tti_enabled`：是否开放 Spark TTI。
- `hidream_enabled`：是否开放 HiDream。
- `allow_student_choice`：是否允许学生选择模型。
- `default_provider`：学生不可选择时使用的默认模型。

学生端出现模型选择框需要同时满足：

1. Spark TTI 已开放且可用。
2. HiDream 已开放且可用。
3. `allow_student_choice=true`。
- 当前后端已按讯飞文档使用 HMAC 签名头（`host/date/request-line`）发起请求。
- 若图像服务失败，系统会自动回退本地 SVG 卡片，页面会标注来源。

## 接口要求

当前实现采用 **OpenAI 风格 Chat Completions 接口**：

- 如果你的平台是 OpenAI 兼容接口，通常可直接使用
- `LLM_BASE_URL` 可以填写：
  - `https://xxx/v1`
  - 或直接填到 `/chat/completions`

系统内部会自动补齐 `/chat/completions`

## 当前接入点

已接入大模型优先生成的模块：

1. 学习路径生成
2. 5 类学习资源生成
3. 基于知识库的智能答疑
4. 图像 API 图解生成（资源中心 + 知识助理）

## 回退策略

如果以下任一条件不满足，会自动回退到模板逻辑：

- `LLM_ENABLED` 不为 `true`
- 没有配置 `LLM_API_KEY`
- 没有配置 `LLM_BASE_URL`
- 没有配置 `LLM_MODEL`
- 调用超时或返回格式异常

## 图像服务自检接口

新增接口：`GET /api/system/image-health`

- `probe=false`：仅检查配置完整性与网络连通，不触发真实出图请求。
- `probe=true`（默认）：会发起一次真实签名请求验证鉴权链路（可能消耗图点）。

返回内容包含：

- 是否启用图像服务
- 缺失配置项
- 网关可达性
- 签名探测是否通过与错误原因
- 建议处理动作

建议你在答辩前先执行一次（`probe=false`），确认配置后再执行 `probe=true` 做最终联调。
