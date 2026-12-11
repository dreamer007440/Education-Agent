# 三端 UI 样式规范

> 版本：v1.1  
> 适用范围：学生端、教师端、管理员端（数据大屏暂不纳入）  
> 产品名称：**智学多体**（侧栏 Logo 等用户可见品牌位统一使用此名）  
> 布局参考：Studyx LMS Dashboard 布局结构（左侧导航 + 顶栏 + 卡片内容区，仅借鉴版式，不沿用其品牌名）  
> 技术栈：React + Tailwind CSS + TypeScript

---

## 1. 设计目标

1. **三端同构、三色区分**：共用布局与组件结构，通过角色主色区分身份。
2. **教师端对齐参考布局**：白底卡片、轻阴影、圆角、KPI 行 + 图表区。
3. **降低改造成本**：底层中性色与圆角体系统一，仅替换角色色 Token。
4. **状态色全局一致**：成功 / 警告 / 错误不随角色变化，避免语义混乱。
5. **界面纯中文**：用户可见区域仅展示中文（UTF-8），不出现英文单词、缩写或拉丁字母占位。

---

## 2. 文案与编码规范（强制）

### 2.1 基本原则

**用户可见界面**（页面、弹窗、按钮、导航、表格、图表图例、提示、空态、加载态）必须满足：

1. **仅显示中文**：不得出现英文字母、英文单词、英文缩写（如 `AI`、`API`、`Dashboard`、`Loading`）。
2. **统一 UTF-8 编码**：源码、导出文件、生成资源均按 UTF-8 管理（详见 `docs/UTF8专项检查说明.md`）。
3. **数字与符号允许**：阿拉伯数字、`%`、`+`、`-`、`/`、冒号、括号等纯符号可用于数据展示。
4. **品牌名固定**：侧栏 Logo、登录页标题、浏览器标签页等平台品牌位统一写作 **智学多体**，不使用 Studyx 或其他英文名。

> 本规范文档中的 Tailwind 类名、文件名、代码示例仅供开发阅读，不要求展示在页面上。

### 2.2 英文来源与处理方式

| 来源 | 处理方式 |
|------|----------|
| 后端 / 模型返回英文 | 展示前必须经过 `localizeEnglishText()` 或 `localizeProfileFieldValue()` 转中文 |
| 智能体名、日志字段 | 使用 `AdminDashboardPage` 中 `normalizeAdminText()` 同类替换规则 |
| 用户输入英文 | 允许输入，但界面标签、引导语仍用中文说明 |
| 图表原始字段名 | 映射为中文图例，如「结构一」「结构二」，不用 `Series A` |
| 日期时间 | 使用 `toLocaleString("zh-CN")` 中文格式 |

### 2.3 常用英文 → 中文对照（界面文案）

| 禁止出现 | 统一写法 |
|----------|----------|
| AI / AI Assistant | 智能助手 |
| Dashboard | 工作台 / 概览 |
| Loading... | 加载中… |
| Search | 搜索 |
| Submit / Save | 提交 / 保存 |
| Cancel | 取消 |
| Delete | 删除 |
| Edit | 编辑 |
| Settings | 设置 |
| Logout / Sign out | 退出登录 |
| Login / Register | 登录 / 注册 |
| Success / Failed / Error | 成功 / 失败 / 错误 |
| Pending / Running / Completed | 等待中 / 运行中 / 已完成 |
| Student / Teacher / Admin | 学生 / 教师 / 管理员 |
| Course | 课程 |
| Profile | 画像 |
| Agent | 智能体 |
| API | 接口 |
| Prompt | 提示词 |
| Trace ID | 链路编号 |
| vs last month | 较上月 |
| Weekly / Monthly | 按周 / 按月 |

### 2.4 组件文案示例（智学多体）

```
侧栏 Logo：智学多体
顶栏搜索占位：搜索课程、学生或资源
智能助手按钮：智能助手（不用 AI Assistant）
空态：暂无数据，请稍后再试
加载：页面加载中… / 数据加载中…
趋势：+3 较上月（不用 vs last Month）
图表筛选：按周 / 按月（不用 Weekly）
```

### 2.5 实现约束

1. 新增页面文案时，**先写中文常量**，禁止直接把英文设计稿文案贴进 JSX。
2. 动态内容渲染统一走本地化函数：

```tsx
import { localizeEnglishText, localizeProfileFieldValue } from "../localization";

// 展示后端文本前
localizeEnglishText(rawText)
localizeProfileFieldValue(fieldName, rawValue)
```

3. `placeholder`、`aria-label`、`title` 等无障碍属性同样只用中文。
4. 提交前执行 UTF-8 检查：

```powershell
cd backend
python scripts/check_utf8.py
```

5. 界面巡检：三端逐页检查是否存在 `[A-Za-z]{2,}` 形式的可见英文（品牌「智学多体」、数字、纯符号除外）。

---

## 3. 布局规范（参考布局结构）

### 3.1 整体框架

```
┌─────────────────────────────────────────────────────────────┐
│ AppShell（min-h-screen，角色背景渐变）                        │
│ ┌──────────┬──────────────────────────────────────────────┐ │
│ │ Sidebar  │ MainColumn                                    │ │
│ │ 240px    │ ┌──────────────────────────────────────────┐  │ │
│ │ 固定左侧  │ │ TopBar（搜索 / AI助手 / 通知 / 用户）    │  │ │
│ │          │ ├──────────────────────────────────────────┤  │ │
│ │ Logo     │ │ PageHeader（问候语 + 副标题 + 操作按钮）  │  │ │
│ │ Nav      │ ├──────────────────────────────────────────┤  │ │
│ │          │ │ Content                                   │  │ │
│ │          │ │  ├ KPI Row（3~4 列）                      │  │ │
│ │          │ │  ├ Chart Row（2 列）                      │  │ │
│ │          │ │  └ Detail Section（表格 / 列表 / 详情）    │  │ │
│ │          │ └──────────────────────────────────────────┘  │ │
│ └──────────┴──────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

### 3.2 尺寸与间距

| Token | 值 | 用途 |
|-------|-----|------|
| `--sidebar-width` | `240px` | 左侧导航展开宽度 |
| `--sidebar-collapsed` | `72px` | 折叠态（可选） |
| `--content-max` | `1280px`（`max-w-7xl`） | 主内容最大宽度 |
| `--radius-card` | `16px`（`rounded-2xl`） | 普通卡片 |
| `--radius-panel` | `24px`（`rounded-[1.5rem]`） | KPI / 图表卡片 |
| `--radius-shell` | `32px`（`rounded-[2rem]`） | 大面板 / 弹窗 |
| `--gap-section` | `24px`（`gap-6`） | 区块间距 |
| `--gap-card` | `16px`（`gap-4`） | 卡片网格间距 |
| `--pad-page` | `24px`（`p-6`） | 页面内边距 |

### 3.3 响应式断点

| 断点 | 行为 |
|------|------|
| `< 1024px` | 侧边栏改为抽屉（`fixed` + 遮罩），顶栏保留 |
| `≥ 1024px` | 侧边栏固定，主内容 `ml-[240px]` |
| `< 640px` | KPI 改 1 列，图表改 1 列，导航横向滚动 |

---

## 4. 角色色板

### 4.1 学生端 · 成长绿（Emerald）

| 用途 | Tailwind | 色值 |
|------|----------|------|
| 主色 | `emerald-600` | `#059669` |
| 主色悬停 | `emerald-500` | `#10b981` |
| 浅色背景 | `emerald-50` | `#ecfdf5` |
| 边框 | `emerald-100` | `#d1fae5` |
| 标签文字 | `emerald-700` | `#047857` |
| 页面渐变 | `from-slate-50 to-emerald-50/80` | 极浅绿雾 |

### 4.2 教师端 · 专业蓝（Blue）

| 用途 | Tailwind | 色值 |
|------|----------|------|
| 主色 | `blue-600` | `#2563eb` |
| 主色悬停 | `blue-500` | `#3b82f6` |
| 浅色背景 | `blue-50` | `#eff6ff` |
| 边框 | `blue-100` | `#dbeafe` |
| 标签文字 | `blue-700` | `#1d4ed8` |
| 页面渐变 | `from-slate-50 to-blue-50/80` | 极浅蓝雾 |

### 4.3 管理员端 · 系统紫（Violet）

| 用途 | Tailwind | 色值 |
|------|----------|------|
| 主色 | `violet-600` | `#7c3aed` |
| 主色悬停 | `violet-500` | `#8b5cf6` |
| 浅色背景 | `violet-50` | `#f5f3ff` |
| 边框 | `violet-100` | `#ede9fe` |
| 标签文字 | `violet-700` | `#6d28d9` |
| 页面渐变 | `from-slate-50 to-violet-50/80` | 极浅紫雾 |

### 4.4 全局共用色（三端不变）

| 语义 | Tailwind | 说明 |
|------|----------|------|
| 页面底 | `slate-50` | 中性浅灰 |
| 卡片底 | `white` / `white/92` | 半透明白 |
| 主文字 | `slate-900` | 标题、数字 |
| 次文字 | `slate-600` | 说明、副标题 |
| 弱文字 | `slate-500` | 标签、占位 |
| 分割线 | `slate-200` | 边框默认 |
| 成功 | `emerald-500` / `emerald-50` | 完成、通过、在线 |
| 警告 | `amber-500` / `amber-50` | 待审核、待处理 |
| 错误 | `rose-500` / `rose-50` | 失败、阻断、危险 |
| 信息 | `sky-500` / `sky-50` | 中性提示（非角色色） |

> **注意**：学生端品牌色为绿色时，「成功状态」仍用 `emerald-400/500` + 图标区分，品牌按钮用 `emerald-600`（更深）。

### 4.5 图表四色（参考布局同款，三端共用）

数据可视化不跟角色主色绑定，固定使用：

| 序号 | 颜色 | Tailwind | 用途示例 |
|------|------|----------|----------|
| 1 | 蓝 | `blue-500` | 课程 A / 指标 1 |
| 2 | 紫 | `violet-500` | 课程 B / 指标 2 |
| 3 | 绿 | `emerald-500` | 课程 C / 指标 3 |
| 4 | 橙 | `orange-500` | 课程 D / 指标 4 |

---

## 5. CSS 变量定义

在 `frontend/src/styles.css` 中按角色挂载变量（示例）：

```css
/* 学生端 */
[data-role="student"] {
  --role-50: 236 253 245;   /* emerald-50 */
  --role-100: 209 250 229;  /* emerald-100 */
  --role-500: 16 185 129;   /* emerald-500 */
  --role-600: 5 150 105;    /* emerald-600 */
  --role-700: 4 120 87;     /* emerald-700 */
}

/* 教师端 */
[data-role="teacher"] {
  --role-50: 239 246 255;
  --role-100: 219 234 254;
  --role-500: 59 130 246;
  --role-600: 37 99 235;
  --role-700: 29 78 216;
}

/* 管理员端 */
[data-role="admin"] {
  --role-50: 245 243 255;
  --role-100: 237 233 254;
  --role-500: 139 92 246;
  --role-600: 124 58 237;
  --role-700: 109 40 217;
}
```

配套工具类（可选）：

```css
@layer components {
  .role-surface { @apply bg-[rgb(var(--role-50))]; }
  .role-border { @apply border-[rgb(var(--role-100))]; }
  .role-text { @apply text-[rgb(var(--role-700))]; }
  .role-btn {
    @apply rounded-2xl bg-[rgb(var(--role-600))] px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90;
  }
  .role-nav-active {
    @apply bg-[rgb(var(--role-600))] text-white shadow-sm;
  }
}
```

各端根容器挂载方式：

```tsx
// 学生端 StudentWorkspace
<div data-role="student" className="min-h-screen bg-gradient-to-b from-slate-50 to-emerald-50/80">

// 教师端 TeacherDashboardPage
<div data-role="teacher" className="min-h-screen bg-gradient-to-b from-slate-50 to-blue-50/80">

// 管理员端 AdminDashboardPage
<div data-role="admin" className="min-h-screen bg-gradient-to-b from-slate-50 to-violet-50/80">
```

---

## 6. 组件规范

### 6.1 侧边栏 Sidebar

```
结构：
├── Logo 区（智学多体 + 图标，h-16）
├── 主导航（NavItem × N）
└── 底部（可选：帮助 / 设置）

NavItem 状态：
- 默认：text-slate-600，hover:bg-slate-100，rounded-xl，px-3 py-2.5
- 选中：role-nav-active（角色主色底 + 白字 + 左侧无额外条）
- 图标：20×20，line 风格，与文字 gap-3
```

**各端导航项映射：**

| 端 | 导航项 |
|----|--------|
| 学生端 | 学习、学习路径、学习资源、动画演示、我的画像、学习评估、学习助手 |
| 教师端 | 概览、学生管理、知识库、资源审核、评测结果 |
| 管理员端 | 系统监控、智能体监控、安全监控、模型配置、日志管理 |

> 当前学生端为顶部 Tab，改造时迁移为左侧 Sidebar；教师 / 管理员底部 Tab 迁移至 Sidebar。

### 6.2 顶栏 TopBar

```
高度：h-16
背景：white/92 + border-b border-slate-200
内容（左→右）：
├── 移动端菜单按钮（lg:hidden）
├── 搜索框（flex-1 max-w-md，rounded-xl，bg-slate-50，placeholder：搜索课程、学生或资源）
├── 智能助手按钮（渐变：from-violet-500 to-orange-400，文案固定「智能助手」，三端统一）
├── 通知铃铛（带红点角标）
└── 用户区（头像 + 姓名 + 下拉菜单）
```

搜索框焦点：`ring-2 ring-[rgb(var(--role-500))]/30`

### 6.3 页面头 PageHeader

```
间距：mb-6
结构：
├── Eyebrow：角色标签（如「教师工作台」），role-text，text-sm tracking-[0.25em]
├── Title：text-2xl~3xl font-semibold text-slate-900
│   └── 学生端可用问候语：「早上好，{name}」
└── Subtitle：text-sm text-slate-600，一行说明当前页面上下文
```

### 6.4 KPI 统计卡 StatCard

参照参考布局顶部三卡：

```
容器：rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm
结构：
├── 标题：text-sm text-slate-500
├── 数值：text-3xl font-semibold text-slate-900
├── 迷你图：h-10 简易柱状/折线（Recharts 或 CSS）
└── 趋势：text-xs，上升用 emerald-600，下降用 rose-600
         格式：「+3 较上月」
```

网格：`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4`

### 6.5 图表卡 ChartCard

```
容器：rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm
头部：flex justify-between
├── 标题：text-sm tracking-[0.2em] text-slate-500
└── 筛选：rounded-lg border border-slate-200 px-3 py-1.5 text-sm
内容区：
├── 环形图（左侧，min-h-[220px]）
└── 堆叠柱状图（右侧，min-h-[220px]）
图例：底部 flex gap-4 text-xs text-slate-600，色点 + 标签
```

### 6.6 内容卡片 Panel

```
默认：rounded-2xl border border-slate-200 bg-white p-6 shadow-sm
强调：border role-border bg-white/92
加载：rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500
空态：居中图标 + text-slate-500 + role-btn 引导操作
```

### 6.7 按钮 Button

| 类型 | 样式 |
|------|------|
| 主按钮 | `role-btn` |
| 次按钮 | `rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-sm text-slate-700 hover:bg-slate-50` |
| 幽灵 | `rounded-full border role-border role-text px-4 py-2 text-sm hover:role-surface` |
| 危险 | `rounded-2xl bg-rose-600 px-5 py-2.5 text-sm text-white` |
| 禁用 | `opacity-50 cursor-not-allowed` |

圆角统一：`rounded-2xl`（主操作）/ `rounded-full`（导航 Tab、小按钮）

### 6.8 表格 Table

```
容器：rounded-2xl border border-slate-200 bg-white overflow-hidden
表头：bg-slate-50 text-xs tracking-wider text-slate-500（列头文案用中文，不用 uppercase）
行：border-b border-slate-100，hover:bg-slate-50/80
状态徽章：
  - 完成：bg-emerald-100 text-emerald-700
  - 进行中：bg-[rgb(var(--role-50))] role-text
  - 失败：bg-rose-100 text-rose-700
  - 待审核：bg-amber-100 text-amber-700
```

### 6.9 弹窗 Modal

```
遮罩：fixed inset-0 bg-slate-950/45
内容：rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl max-w-3xl
标题区：PageHeader 缩小版
关闭：rounded-full border border-slate-200 px-3 py-1 text-sm
```

### 6.10 消息提示 Alert

| 类型 | 样式 |
|------|------|
| 成功 | `border-emerald-200 bg-emerald-50 text-emerald-700` |
| 信息 | `border-[rgb(var(--role-100))] bg-[rgb(var(--role-50))] role-text` |
| 警告 | `border-amber-200 bg-amber-50 text-amber-700` |
| 错误 | `border-rose-200 bg-rose-50 text-rose-700` |

---

## 7. 字体与排版

| 元素 | 规格 |
|------|------|
| 字体族 | `"Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif` |
| 大标题 | `text-3xl font-semibold tracking-tight` |
| 页面标题 | `text-2xl font-semibold` |
| 卡片标题 | `text-sm tracking-[0.2em]`（不用 `uppercase`，避免英文全大写风格） |
| 正文 | `text-sm leading-6 text-slate-700` |
| 辅助 | `text-xs text-slate-500` |
| KPI 数字 | `text-3xl font-semibold tabular-nums` |

**Eyebrow 标签**（三端统一格式，颜色跟角色）：

```html
<p class="text-sm tracking-[0.25em] role-text">学习工作台</p>
```

---

## 8. 阴影与层次

| 层级 | 样式 |
|------|------|
| 卡片默认 | `shadow-sm` |
| 顶栏 / 侧栏 | `shadow-[0_8px_30px_rgba(15,23,42,0.06)]` |
| 强调面板 | `shadow-[0_20px_60px_rgba(15,23,42,0.08)]` |
| 弹窗 | `shadow-2xl` |

避免过重阴影；靠留白和边框建立层次。

---

## 9. 图标与插图

- 图标库：推荐 Lucide React（线条风格，与参考布局一致；图标本身不向用户展示英文）
- 尺寸：导航 `20px`，按钮内 `16px`，空态 `48px`
- 插图：优先用数据图表代替装饰插画
- 智能助手按钮：保留紫橙渐变，文案固定「智能助手」，作为全平台智能能力视觉锚点

---

## 10. 各端页面落地方案

### 10.1 学生端

| 现有页面 | 改造要点 |
|----------|----------|
| `StudentWorkspace` | 顶 Tab → 左 Sidebar；`sky-*` → `emerald-*`；侧栏 Logo 显示「智学多体」 |
| `HomePage` | 增加 PageHeader 问候语；「继续学习」作 KPI 区；画像/任务作 Chart 区 |
| `LearningPathPage` | 阶段进度用环形图 + 步骤列表 |
| `ResourcesPage` | 资源卡片网格，边框 `emerald-100` |
| `ProfilePage` | 雷达图 / 维度条，主色绿 |
| `AnimationDemoPage` | 内容区白卡，导航仍绿 |
| `StudentOnboardingPage` | 对话气泡边框 `emerald-100`，主按钮 `emerald-600` |

### 10.2 教师端

| 现有页面 | 改造要点 |
|----------|----------|
| `TeacherDashboardPage` | 整体对齐参考布局；底部 Tab → Sidebar；侧栏 Logo 显示「智学多体」 |
| 概览 Tab | KPI：学生数 / 资源数 / 审核通过率 / 评测完成率 |
| 概览 Tab | 图表：班级分布环形图 + 学生活跃趋势柱图 |
| 学生 Tab | 表格 + 点击弹窗详情（保持现有逻辑） |
| 知识库 / 审核 | 左列表右详情分栏 |

### 10.3 管理员端

| 现有页面 | 改造要点 |
|----------|----------|
| `AdminDashboardPage` | 底部 Tab → Sidebar；`sky-*` → `violet-*`；日志级别用「信息 / 警告 / 严重」 |
| 系统监控 | KPI：服务状态 / 请求量 / 文档数 / 资源数 |
| 智能体监控 | 工作流时间线，状态色全局统一 |
| 模型配置 | 表单卡片，输入框 focus `ring-violet-500/30` |
| 日志管理 | 表格 + 级别徽章（信息 / 警告 / 严重） |

---

## 11. Tailwind 迁移对照表

将现有 `sky-*` 类按端替换：

| 原类名 | 学生端 | 教师端 | 管理员端 |
|--------|--------|--------|----------|
| `text-sky-600` | `text-emerald-700` | `text-blue-700` | `text-violet-700` |
| `text-sky-700` | `text-emerald-700` | `text-blue-700` | `text-violet-700` |
| `bg-sky-50` | `bg-emerald-50` | `bg-blue-50` | `bg-violet-50` |
| `bg-sky-600` | `bg-emerald-600` | `bg-blue-600` | `bg-violet-600` |
| `border-sky-100` | `border-emerald-100` | `border-blue-100` | `border-violet-100` |
| `border-sky-200` | `border-emerald-200` | `border-blue-200` | `border-violet-200` |
| `hover:bg-sky-50` | `hover:bg-emerald-50` | `hover:bg-blue-50` | `hover:bg-violet-50` |

**不要替换**的类：`text-slate-*`、`bg-white`、`rose-*`、`amber-*`、`emerald-*`（状态语义）。

---

## 12. 推荐目录结构（组件化改造）

```
frontend/src/
├── layouts/
│   ├── AppShell.tsx          # 侧栏 + 顶栏 + 内容槽
│   ├── Sidebar.tsx
│   ├── TopBar.tsx
│   └── PageHeader.tsx
├── components/
│   ├── ui/
│   │   ├── StatCard.tsx
│   │   ├── ChartCard.tsx
│   │   ├── Panel.tsx
│   │   ├── Alert.tsx
│   │   └── Badge.tsx
│   └── charts/
│       ├── DonutChart.tsx
│       └── StackedBarChart.tsx
└── theme/
    └── roleTokens.ts         # 三端色板常量
```

---

## 13. 验收清单

### 13.1 视觉与布局

- [ ] 三端根节点均设置 `data-role` 属性
- [ ] 学生 / 教师 / 管理员主色分别为绿 / 蓝 / 紫
- [ ] 布局为左导航 + 顶栏 + 内容区（参考布局结构）
- [ ] 侧栏 Logo 与各端品牌位显示 **智学多体**
- [ ] KPI 区 3~4 张白卡片，含数字 + 趋势
- [ ] 图表区使用四色数据配色，不随角色主色变化
- [ ] 成功 / 警告 / 错误色在三端表现一致
- [ ] 智能助手按钮保持紫橙渐变，文案为「智能助手」
- [ ] 移动端侧栏可收起，内容区不溢出
- [ ] 现有业务功能与路由不发生回归

### 13.2 中文与 UTF-8

- [ ] 用户可见界面无英文字母、英文单词、英文缩写
- [ ] 按钮、导航、占位符、提示、空态、加载态均为中文
- [ ] 后端动态文本均经 `localizeEnglishText()` 等函数处理后再展示
- [ ] 图表图例、表格列头、状态徽章均为中文
- [ ] `placeholder`、`aria-label`、`title` 等属性为中文
- [ ] 源码与导出文件通过 `python scripts/check_utf8.py` 检查
- [ ] 浏览器标签页标题为中文（如「智学多体 · 学生工作台」）

---

## 14. 参考

- 布局参考（仅版式，不沿用品牌名）：[Studyx LMS UI/UX](https://www.behance.net/gallery/242556385/Studyx-Learning-Management-System-LMS-UIUX)
- UTF-8 专项检查：`docs/UTF8专项检查说明.md`
- 英文转中文工具：`frontend/src/localization.ts`
- 图表组件：Recharts
- 图标库：Lucide React
