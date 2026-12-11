import { useEffect, useMemo, useState } from "react";

import { api } from "../api";
import { ZhixueLogo } from "../components/brand/ZhixueLogo";
import { FeedbackEntry } from "../components/FeedbackEntry";
import { localizeEnglishText } from "../localization";
import type {
  AgentStatus,
  AgentWorkflowTask,
  WorkflowTraceEvent,
  WorkflowTraceTimeline,
  AssessmentQuality,
  Course,
  DiagramModelConfig,
  FixedEvalSummary,
  GovernanceDashboard,
  KnowledgeDocument,
  KnowledgeDocumentDetail,
  LearningResource,
  Profile,
  SystemStatus,
  UserAccount,
} from "../types";

type AdminTab = "system" | "agents" | "security" | "business" | "config" | "logs";

type AdminLogEntry = {
  id: string;
  level: "info" | "warning" | "critical";
  module: string;
  title: string;
  detail: string;
  time: string;
};

const tabs: Array<{ key: AdminTab; label: string }> = [
  { key: "system", label: "系统监控" },
  { key: "agents", label: "智能体监控" },
  { key: "security", label: "安全监控" },
  { key: "business", label: "业务治理" },
  { key: "config", label: "模型配置" },
  { key: "logs", label: "日志管理" },
];

function formatDateTime(value?: string | null) {
  if (!value) return "暂无";
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return value;
  return new Date(timestamp).toLocaleString("zh-CN", { hour12: false });
}

function normalizeAdminText(value: string) {
  return localizeEnglishText(value || "")
    .replace(/GPT-4o/gi, "实验模型")
    .replace(/Spark\s*4\.0/gi, "通用模型")
    .replace(/Trace ID/gi, "链路编号")
    .replace(/Prompt/gi, "提示词")
    .replace(/\bRAG\b/gi, "知识增强")
    .replace(/Learner Portrait Agent/gi, "画像构建智能体")
    .replace(/Knowledge Grounding Agent/gi, "知识检索智能体")
    .replace(/Learning Path Agent/gi, "路径规划智能体")
    .replace(/Resource Generation Agent/gi, "资源生成智能体")
    .replace(/Evaluation Adjustment Agent/gi, "质量审核智能体")
    .replace(/Portrait Extraction Agent/gi, "画像抽取智能体")
    .replace(/Grounding Agent/gi, "知识依据智能体")
    .replace(/Path Planning Agent/gi, "学习路径规划智能体")
    .replace(/Resource Agent/gi, "学习资源生成智能体")
    .replace(/Evaluation Agent/gi, "学习评估调优智能体")
    .replace(/Agent/gi, "智能体")
    .replace(/\bprofile\b/gi, "画像")
    .replace(/\bretrieval\b/gi, "检索")
    .replace(/\bresource\b/gi, "资源")
    .replace(/\breview\b/gi, "审核")
    .replace(/\bplan\b/gi, "规划");
}

function previewText(value: string, limit = 180) {
  const text = normalizeAdminText(value).replace(/\s+/g, " ").trim();
  if (!text) return "暂无";
  return text.length > limit ? `${text.slice(0, limit)}...` : text;
}

function getAgentTone(status: string) {
  if (status === "completed") return "bg-emerald-100 text-emerald-700";
  if (status === "running") return "bg-violet-50 text-violet-700";
  if (status === "failed") return "bg-rose-100 text-rose-700";
  return "bg-slate-100 text-slate-600";
}

function getStatusTone(ok: boolean) {
  return ok ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700";
}

function getLogTone(level: AdminLogEntry["level"]) {
  if (level === "critical") return "bg-rose-100 text-rose-700";
  if (level === "warning") return "bg-amber-100 text-amber-700";
  return "bg-violet-50 text-violet-700";
}

function getLogLabel(level: AdminLogEntry["level"]) {
  if (level === "critical") return "严重";
  if (level === "warning") return "警告";
  return "信息";
}

export function AdminDashboardPage({ user, onLogout }: { user: UserAccount; onLogout: () => void }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>("system");
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [agentStatus, setAgentStatus] = useState<AgentStatus | null>(null);
  const [workflowTasks, setWorkflowTasks] = useState<AgentWorkflowTask[]>([]);
  const [workflowTraces, setWorkflowTraces] = useState<WorkflowTraceEvent[]>([]);
  const [traceTimeline, setTraceTimeline] = useState<WorkflowTraceTimeline[]>([]);
  const [workflowBusy, setWorkflowBusy] = useState(false);
  const [fixedEval, setFixedEval] = useState<FixedEvalSummary | null>(null);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [governance, setGovernance] = useState<GovernanceDashboard | null>(null);
  const [assessmentQuality, setAssessmentQuality] = useState<AssessmentQuality | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [documentFilter, setDocumentFilter] = useState("");
  const [documentPreviewId, setDocumentPreviewId] = useState<number | null>(null);
  const [documentPreview, setDocumentPreview] = useState<KnowledgeDocumentDetail | null>(null);
  const [documentPreviewLoading, setDocumentPreviewLoading] = useState(false);

  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [selectedTraceTaskId, setSelectedTraceTaskId] = useState<string | null>(null);

  const [configForm, setConfigForm] = useState({
    modelName: "通用推理模型",
    defaultStrategy: "知识增强 + 多节点协同",
    safetyThreshold: "严格",
    streamEnabled: true,
    multimodalEnabled: true,
  });

  const [alertRules, setAlertRules] = useState({
    successRateThreshold: 90,
    responseTimeThreshold: 5,
    dailySafetyLimit: 10,
    emailEnabled: true,
    webhookEnabled: true,
    manualReviewEnabled: true,
  });
  const [diagramConfig, setDiagramConfig] = useState<DiagramModelConfig | null>(null);
  const [savingDiagramConfig, setSavingDiagramConfig] = useState(false);
  const [strategyWeightDraft, setStrategyWeightDraft] = useState<Record<string, number>>({});
  const [savingStrategyWeights, setSavingStrategyWeights] = useState(false);

  async function loadAll() {
    try {
      setLoading(true);
      const [statusData, agentData, workflowData, traceData, timelineData, fixedEvalData, documentData, resourceData, courseData, profileData, diagramData, governanceData, qualityData] =
        await Promise.all([
        api.getSystemStatus(),
        api.getAgentStatus(),
        api.listAgentWorkflowTasks(undefined, 10),
        api.listWorkflowTraces(undefined, 30),
        api.listWorkflowTraceTimeline(10),
        api.getFixedEvalSummary(),
        api.listKnowledgeDocuments(),
        api.listResources(),
        api.listCourses(),
        api.listProfiles(),
        api.getDiagramModelConfig(),
        api.getGovernanceDashboard(),
        api.getAssessmentQuality(),
      ]);
      setSystemStatus(statusData);
      setAgentStatus(agentData);
      setWorkflowTasks(workflowData);
      setWorkflowTraces(traceData);
      setTraceTimeline(timelineData);
      setFixedEval(fixedEvalData);
      setDocuments(documentData);
      setResources(resourceData);
      setCourses(courseData);
      setProfiles(profileData);
      setDiagramConfig(diagramData);
      setGovernance(governanceData);
      setStrategyWeightDraft(governanceData.strategy.weights);
      setAssessmentQuality(qualityData);
      setConfigForm((current) => ({
        ...current,
        streamEnabled: statusData.stream_enabled,
        multimodalEnabled: (statusData.multimodal_asset_total ?? 0) > 0,
      }));
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "管理员端数据加载失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    const hasRunningTask = workflowTasks.some((item) => item.status === "running" || item.status === "pending");
    if (activeTab !== "agents" || !hasRunningTask) {
      return;
    }
    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const refreshed = await api.listAgentWorkflowTasks(undefined, 10);
          setWorkflowTasks(refreshed);
        } catch {
          // 轮询失败时静默
        }
      })();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [activeTab, workflowTasks]);

  const courseMap = useMemo(() => new Map(courses.map((item) => [item.id, item.name])), [courses]);

  const verifiedDocuments = useMemo(
    () => documents.filter((item) => item.review_status.includes("verified")).length,
    [documents]
  );
  const blockedResources = useMemo(
    () => resources.filter((item) => ["blocked_by_safety", "blocked_by_safety_output"].includes(item.review_status)).length,
    [resources]
  );
  const fixedEvalWarnings = useMemo(
    () =>
      fixedEval?.items.filter(
        (item) => !item.grounded || !item.cited || item.result.includes("错误") || item.result.includes("未命中")
      ).length ?? 0,
    [fixedEval]
  );

  const serviceCards = useMemo(
    () => [
      {
        title: "模型服务",
        ok: systemStatus?.llm_available ?? false,
        desc: systemStatus?.llm_enabled ? "大模型服务已启用，可支撑画像、资源与问答生成。" : "当前处于模板兜底模式。",
      },
      {
        title: "知识库索引",
        ok: (systemStatus?.knowledge_chunk_count ?? 0) > 0,
        desc: `文档 ${systemStatus?.knowledge_document_count ?? 0} 份，切块 ${systemStatus?.knowledge_chunk_count ?? 0} 条。`,
      },
      {
        title: "流式输出",
        ok: systemStatus?.stream_enabled ?? false,
        desc: systemStatus?.stream_enabled ? "前端支持流式反馈与生成过程展示。" : "当前未启用流式输出。",
      },
      {
        title: "多模态资产",
        ok: (systemStatus?.multimodal_asset_total ?? 0) > 0,
        desc: `累计 ${systemStatus?.multimodal_asset_total ?? 0} 个，近 7 天新增 ${systemStatus?.multimodal_asset_new_7d ?? 0} 个。`,
      },
      {
        title: "工作流断点续跑",
        ok: systemStatus?.workflow_checkpoint_enabled ?? false,
        desc: systemStatus?.workflow_checkpoint_enabled
          ? `已启用断点续跑，最近任务 ${workflowTasks[0]?.task_id.slice(0, 8) ?? "无"}…`
          : "未启用工作流断点续跑持久化。",
      },
      {
        title: "链路追踪",
        ok: systemStatus?.workflow_trace_enabled ?? false,
        desc: systemStatus?.workflow_trace_enabled
          ? `已记录 ${systemStatus?.workflow_trace_count ?? workflowTraces.length} 条事件${
              systemStatus?.langfuse_configured ? "，链路分析已配置" : ""
            }`
          : "未启用工作流链路追踪记录。",
      },
    ],
    [systemStatus, workflowTasks, workflowTraces.length]
  );

  const agentOverview = useMemo(() => {
    const agents = agentStatus?.agents ?? [];
    return {
      total: agents.length,
      running: agents.filter((item) => item.status === "running").length,
      completed: agents.filter((item) => item.status === "completed").length,
      failed: agents.filter((item) => item.status === "failed").length,
    };
  }, [agentStatus]);

  const courseOverview = useMemo(() => {
    return courses.map((course) => {
      const courseDocuments = documents.filter((item) => item.course_id === course.id);
      const courseProfiles = profiles.filter((item) => item.course_id === course.id);
      return {
        id: course.id,
        name: course.name,
        documentCount: courseDocuments.length,
        verifiedCount: courseDocuments.filter((item) => item.review_status.includes("verified")).length,
        chapterCount: new Set(courseDocuments.map((item) => item.chapter).filter(Boolean)).size,
        profileCount: courseProfiles.length,
        avgWeeklyHours:
          courseProfiles.length > 0
            ? Math.round((courseProfiles.reduce((sum, item) => sum + item.weekly_hours, 0) / courseProfiles.length) * 10) / 10
            : 0,
      };
    });
  }, [courses, documents, profiles]);

  const filteredDocuments = useMemo(() => {
    const keyword = documentFilter.trim().toLowerCase();
    if (!keyword) return documents;
    return documents.filter((item) =>
      [item.title, item.chapter, item.source_path, item.source_type, courseMap.get(item.course_id) ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(keyword)
    );
  }, [courseMap, documentFilter, documents]);

  const adminLogs = useMemo<AdminLogEntry[]>(() => {
    const items: AdminLogEntry[] = [];

    if (fixedEval) {
      items.push({
        id: "fixed-eval",
        level: fixedEvalWarnings > 0 ? "warning" : "info",
        module: "安全评测",
        title: "固定评测结果更新",
        detail: `本次评测共 ${fixedEval.total_questions} 题，命中率 ${fixedEval.hit_rate}% ，引用正确率 ${fixedEval.citation_rate}% ，异常项 ${fixedEvalWarnings} 条。`,
        time: fixedEval.generated_at ?? new Date().toISOString(),
      });
    }

    if ((systemStatus?.safety_blocked_resource_count ?? 0) > 0) {
      items.push({
        id: "blocked-resource",
        level: "critical",
        module: "安全监控",
        title: "检测到资源安全拦截",
        detail: `当前累计拦截资源 ${systemStatus?.safety_blocked_resource_count ?? 0} 次，建议复核生成链路和内容过滤策略。`,
        time: new Date().toISOString(),
      });
    }

    const latestWorkflowSteps = workflowTasks[0]?.steps ?? [];
    if (latestWorkflowSteps.length > 0) {
      latestWorkflowSteps.slice(0, 5).forEach((step, index) => {
        items.push({
          id: `agent-${step.key}-${index}`,
          level: step.status === "failed" ? "critical" : step.status === "running" ? "warning" : "info",
          module: "智能体流程",
          title: `${normalizeAdminText(step.name)} 步骤更新`,
          detail: normalizeAdminText(
            [step.message, step.output_summary].filter(Boolean).join(" · ") || "执行协作步骤"
          ),
          time: new Date(workflowTasks[0]?.updated_at_ms ?? Date.now()).toISOString(),
        });
      });
    } else {
      (agentStatus?.steps ?? []).slice(0, 5).forEach((step) => {
        items.push({
          id: `agent-${step.step}`,
          level: step.status === "failed" ? "critical" : step.status === "running" ? "warning" : "info",
          module: "智能体流程",
          title: `${normalizeAdminText(step.agent_name)} 步骤更新`,
          detail: normalizeAdminText(step.description),
          time: new Date().toISOString(),
        });
      });
    }

    courseOverview.slice(0, 4).forEach((item) => {
      items.push({
        id: `course-${item.id}`,
        level: item.documentCount === 0 ? "warning" : "info",
        module: "知识库",
        title: `${item.name} 数据同步`,
        detail: `文档 ${item.documentCount} 份，已校验 ${item.verifiedCount} 份，章节 ${item.chapterCount} 个，画像 ${item.profileCount} 份。`,
        time: new Date().toISOString(),
      });
    });

    return items.slice(0, 12);
  }, [agentStatus?.steps, courseOverview, fixedEval, fixedEvalWarnings, systemStatus?.safety_blocked_resource_count, workflowTasks]);

  async function handleRetryWorkflowTask(taskId: string, fromStep?: string) {
    try {
      setWorkflowBusy(true);
      const task = await api.retryAgentWorkflowTask(taskId, { from_step: fromStep });
      setWorkflowTasks((current) => [task, ...current.filter((item) => item.task_id !== task.task_id)].slice(0, 10));
      setActionMessage(`已触发任务续跑：${task.task_id.slice(0, 8)}…`);
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "工作流续跑失败");
    } finally {
      setWorkflowBusy(false);
    }
  }

  const selectedLog = adminLogs.find((item) => item.id === selectedLogId) ?? null;

  async function handleUpload() {
    if (!selectedFile) {
      setActionMessage("请先选择要上传的知识库文件。");
      return;
    }
    try {
      setUploading(true);
      const result = await api.uploadKnowledgeFile(selectedFile, courses[0]?.name ?? "当前课程");
      setActionMessage(`上传成功：${result.filename}，已导入 ${result.imported_documents} 份文档 / ${result.imported_chunks} 个切块。`);
      setSelectedFile(null);
      await loadAll();
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "知识库文件上传失败");
    } finally {
      setUploading(false);
    }
  }

  async function handleReindex() {
    try {
      setReindexing(true);
      const result = await api.reindexKnowledge();
      setActionMessage(`索引重建完成，当前总文档 ${result.total_documents} 份，总切块 ${result.total_chunks} 条。`);
      await loadAll();
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "知识库索引重建失败");
    } finally {
      setReindexing(false);
    }
  }

  async function handlePreviewDocument(documentId: number) {
    try {
      setDocumentPreviewId(documentId);
      setDocumentPreviewLoading(true);
      const result = await api.getKnowledgeDocument(documentId);
      setDocumentPreview(result);
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "文档预览加载失败");
    } finally {
      setDocumentPreviewLoading(false);
    }
  }

  async function handleDeleteDocument(documentId: number) {
    try {
      const result = await api.deleteKnowledgeDocument(documentId);
      setActionMessage(`已删除文档：${result.title}`);
      if (documentPreviewId === documentId) {
        setDocumentPreviewId(null);
        setDocumentPreview(null);
      }
      await loadAll();
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "文档删除失败");
    }
  }

  function handleSaveConfig() {
    setActionMessage(`模型配置已更新：${configForm.modelName} / ${configForm.defaultStrategy} / 安全阈值 ${configForm.safetyThreshold}`);
  }

  async function handleSaveDiagramConfig() {
    if (!diagramConfig) {
      return;
    }
    try {
      setSavingDiagramConfig(true);
      const saved = await api.updateDiagramModelConfig({
        spark_tti_enabled: diagramConfig.spark_tti_enabled,
        hidream_enabled: diagramConfig.hidream_enabled,
        allow_student_choice: diagramConfig.allow_student_choice,
        default_provider: diagramConfig.default_provider,
        primary_mode: diagramConfig.primary_mode ?? "structured",
        tti_enhance: diagramConfig.tti_enhance ?? false,
        prompt_version: diagramConfig.prompt_version ?? "v1",
      });
      setDiagramConfig(saved);
      setActionMessage("图解生成模型配置已保存。");
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "图解模型配置保存失败");
    } finally {
      setSavingDiagramConfig(false);
    }
  }

  function handleChangeStrategyWeight(key: string, percent: number) {
    setStrategyWeightDraft((current) => ({
      ...current,
      [key]: Math.max(0, Math.min(percent, 100)) / 100,
    }));
  }

  function handleResetStrategyWeights() {
    if (!governance) {
      return;
    }
    setStrategyWeightDraft(governance.strategy.weights);
    setActionMessage("推荐权重已恢复为当前生效配置。");
  }

  async function handleSaveStrategyWeights() {
    if (!governance) {
      return;
    }
    try {
      setSavingStrategyWeights(true);
      const saved = await api.updateRecommendationStrategy({ weights: strategyWeightDraft });
      setGovernance((current) => (current ? { ...current, strategy: saved } : current));
      setStrategyWeightDraft(saved.weights);
      setActionMessage("推荐权重配置已保存，后续学生端推荐会按新权重生效。");
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "推荐权重保存失败");
    } finally {
      setSavingStrategyWeights(false);
    }
  }

  /* ──────────────── 系统监控 Tab ──────────────── */
  function renderSystemTab() {
    const okCount = serviceCards.filter((c) => c.ok).length;
    const totalRequests = (systemStatus?.workflow_trace_count ?? workflowTraces.length);
    const docCount = documents.length;

    const kpiCards: Array<{ label: string; value: string; trend: string; trendUp: boolean; bars: number[] }> = [
      {
        label: "服务状态",
        value: `${okCount} / ${serviceCards.length}`,
        trend: okCount === serviceCards.length ? "全部正常" : `${serviceCards.length - okCount} 项需关注`,
        trendUp: okCount === serviceCards.length,
        bars: [40, 65, 50, 80, 70, 55, Math.min(okCount / Math.max(serviceCards.length, 1) * 100, 100)],
      },
      {
        label: "请求量",
        value: `${totalRequests}`,
        trend: totalRequests > 0 ? `累计 ${totalRequests} 条链路事件` : "暂无请求记录",
        trendUp: totalRequests > 0,
        bars: [30, 50, 45, 70, 60, 80, Math.min(totalRequests * 5, 100)],
      },
      {
        label: "知识文档数",
        value: `${docCount}`,
        trend: `已校验 ${verifiedDocuments} 份`,
        trendUp: verifiedDocuments > 0,
        bars: [35, 55, 40, 65, 75, 50, Math.min(docCount * 8, 100)],
      },
    ];

    const serviceDistribution = (() => {
      const ok = serviceCards.filter((c) => c.ok).length;
      const warn = serviceCards.length - ok;
      return [
        { label: "正常服务", count: ok, color: "#10b981" },
        { label: "需关注", count: warn, color: "#f59e0b" },
      ];
    })();

    const activityBars = (() => {
      const labels = ["文档", "切块", "资源", "画像", "课程"];
      const values = [
        documents.length,
        systemStatus?.knowledge_chunk_count ?? 0,
        resources.length,
        profiles.length,
        courses.length,
      ];
      const max = Math.max(...values, 1);
      return labels.map((label, i) => ({ label, value: values[i], pct: (values[i] / max) * 100 }));
    })();

    return (
      <>
        <section className="grid gap-4 lg:grid-cols-3">
          {kpiCards.map((card) => (
            <div key={card.label} className="rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">{card.label}</p>
              <div className="mt-3 flex items-end justify-between gap-4">
                <p className="text-3xl font-semibold tabular-nums text-slate-900">{card.value}</p>
                <div className="flex items-end gap-[3px]">
                  {card.bars.map((h, i) => (
                    <div
                      key={i}
                      className="w-[5px] rounded-full bg-violet-500/70"
                      style={{ height: `${Math.max(h * 0.36, 4)}px` }}
                    />
                  ))}
                </div>
              </div>
              <p className={`mt-3 text-xs ${card.trendUp ? "text-emerald-600" : "text-rose-600"}`}>
                {card.trendUp ? "↗ " : "↘ "}{card.trend}
              </p>
            </div>
          ))}
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-[1fr_1fr]">
          {/* 环形图：服务 / 资源分布 */}
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm tracking-[0.2em] text-slate-500">服务分布</p>
              <span className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-500">按状态</span>
            </div>
            <div className="mt-5 flex items-center gap-6">
              <div className="relative flex-shrink-0">
                <svg viewBox="0 0 120 120" width="140" height="140">
                  {(() => {
                    const total = Math.max(serviceDistribution.reduce((s, d) => s + d.count, 0), 1);
                    let offset = 0;
                    return serviceDistribution.map((slice, i) => {
                      const dash = (slice.count / total) * 283;
                      const gap = 283 - dash;
                      const el = (
                        <circle
                          key={i}
                          cx="60" cy="60" r="45"
                          fill="none"
                          stroke={slice.color}
                          strokeWidth="14"
                          strokeDasharray={`${dash} ${gap}`}
                          strokeDashoffset={-offset}
                          strokeLinecap="round"
                          transform="rotate(-90 60 60)"
                        />
                      );
                      offset += dash;
                      return el;
                    });
                  })()}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <p className="text-2xl font-semibold text-slate-900">{serviceCards.length}</p>
                  <p className="text-xs text-slate-500">总服务</p>
                </div>
              </div>
              <div className="flex-1 space-y-3">
                {serviceDistribution.map((item) => (
                  <div key={item.label} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                      <span className="text-slate-600">{item.label}</span>
                    </div>
                    <span className="font-medium text-slate-900">{item.count} 项</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 柱状图：资源活动趋势 */}
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm tracking-[0.2em] text-slate-500">数据资产分布</p>
              <span className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-500">按类型</span>
            </div>
            <div className="mt-5 flex items-end gap-3" style={{ minHeight: 160 }}>
              {activityBars.map((bar, index) => {
                const barColors = ["bg-blue-500", "bg-violet-500", "bg-emerald-500", "bg-orange-500", "bg-blue-400"];
                return (
                  <div key={bar.label} className="flex flex-1 flex-col items-center gap-2">
                    <span className="text-xs font-medium text-slate-900">{bar.value}</span>
                    <div className="w-full max-w-[48px] rounded-t-lg bg-slate-100" style={{ height: 120 }}>
                      <div
                        className={`rounded-t-lg ${barColors[index]} transition-all`}
                        style={{ height: `${Math.max(bar.pct, 8)}%`, marginTop: `${100 - Math.max(bar.pct, 8)}%` }}
                      />
                    </div>
                    <span className="text-center text-xs text-slate-600 leading-tight">{bar.label}</span>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap gap-4">
              {activityBars.map((bar, index) => {
                const dotColors = ["bg-blue-500", "bg-violet-500", "bg-emerald-500", "bg-orange-500", "bg-blue-400"];
                return (
                  <div key={bar.label} className="flex items-center gap-1.5 text-xs text-slate-600">
                    <span className={`inline-block h-2 w-2 rounded-full ${dotColors[index]}`} />
                    {bar.label}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm tracking-[0.25em] text-slate-500">系统监控</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">基础服务与运行状态</h2>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {serviceCards.map((item) => (
                <div key={item.title} className="rounded-[1.5rem] bg-slate-50 p-5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-semibold text-slate-900">{item.title}</p>
                    <span className={`rounded-full px-3 py-1 text-xs ${getStatusTone(item.ok)}`}>{item.ok ? "正常" : "需关注"}</span>
                  </div>
                  <p className="mt-3 text-sm text-slate-600">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm tracking-[0.25em] text-slate-500">课程总览</p>
            <div className="mt-5 space-y-3">
              {courseOverview.map((item) => (
                <div key={item.id} className="rounded-[1.5rem] bg-slate-50 p-4 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-medium text-slate-900">{item.name}</p>
                    <span className="rounded-full bg-white px-3 py-1 text-xs text-slate-600">画像 {item.profileCount}</span>
                  </div>
                  <div className="mt-3 grid gap-3 md:grid-cols-4 text-slate-600">
                    <div>文档 {item.documentCount}</div>
                    <div>已校验 {item.verifiedCount}</div>
                    <div>章节 {item.chapterCount}</div>
                    <div>周学时 {item.avgWeeklyHours}</div>
                  </div>
                </div>
              ))}
              {courseOverview.length === 0 ? <p className="text-sm text-slate-500">当前暂无课程数据。</p> : null}
            </div>
          </div>
        </section>
      </>
    );
  }

  /* ──────────────── 智能体监控 Tab ──────────────── */
  function renderAgentsTab() {
    const rawAgents = agentStatus?.agents ?? [];
    const latestTask = workflowTasks[0] ?? agentStatus?.latest_workflow_task ?? null;
    const modules = [
      { key: "profile", agentKey: "profile", label: "画像构建节点" },
      { key: "retrieval", agentKey: "knowledge", label: "知识检索节点" },
      { key: "path", agentKey: "planner", label: "路径规划节点" },
      { key: "resource", agentKey: "resource", label: "资源生成节点" },
      { key: "review", agentKey: "evaluation", label: "质量审核节点" },
    ];

    const getStatusLabel = (status?: string) => {
      if (status === "running") return "运行中";
      if (status === "failed") return "失败";
      if (status === "completed") return "已完成";
      if (status === "waiting") return "等待中";
      return "待调度";
    };

    const displayAgents = modules.map((module, index) => {
      const matchedAgent = rawAgents.find((agent) => agent.key === module.agentKey) ?? rawAgents[index];
      const taskStep = latestTask?.steps.find((step) => step.key === module.agentKey);
      const status = taskStep?.status ?? matchedAgent?.status ?? "waiting";
      const completedRuns = workflowTasks.filter((task) =>
        task.steps.some((step) => step.key === module.agentKey && step.status === "completed")
      ).length;
      const failedRuns = workflowTasks.filter((task) =>
        task.steps.some((step) => step.key === module.agentKey && step.status === "failed")
      ).length;
      const callCount = completedRuns + failedRuns;
      const successRate =
        callCount > 0 ? Math.round((completedRuns / callCount) * 100) : status === "completed" ? 100 : 0;
      const responseMs = taskStep?.elapsed_ms ?? 0;
      const hasCheckpoint = Boolean(latestTask?.checkpoints[module.agentKey]);
      const logId =
        adminLogs.find((item) => item.module.includes("智能体") && item.title.includes(module.label.replace("节点", "")))?.id ??
        adminLogs.find((item) => item.module.includes("智能体"))?.id ??
        null;

      return {
        key: module.key,
        label: module.label,
        status,
        statusLabel: getStatusLabel(status),
        callCount,
        successRate,
        responseMs,
        hasCheckpoint,
        summary: previewText(
          taskStep?.output_summary || matchedAgent?.output_summary || matchedAgent?.responsibility || "等待任务执行。",
          90
        ),
        logId,
      };
    });

    const activeAgents = displayAgents.filter((item) => item.status === "running" || item.status === "completed").length;
    const totalCalls = workflowTasks.length;
    const completedTasks = workflowTasks.filter((item) => item.status === "completed").length;
    const averageSuccess =
      totalCalls > 0 ? ((completedTasks / totalCalls) * 100).toFixed(1) : displayAgents.length > 0 ? "—" : "0";
    const totalElapsedMs = latestTask?.steps.reduce((sum, step) => sum + step.elapsed_ms, 0) ?? 0;

    const chainItems =
      latestTask && latestTask.steps.length > 0
        ? latestTask.steps.map((step) => ({
            id: step.key,
            text: `${normalizeAdminText(step.name)} → ${normalizeAdminText(step.output_summary || step.message || "执行协作步骤")}（${(step.elapsed_ms / 1000).toFixed(1)}秒）`,
            checkpoint: Boolean(latestTask.checkpoints[step.key]),
          }))
        : [];

    return (
      <>
        <section className="grid gap-4 lg:grid-cols-4">
          {[
            ["活跃智能体", `${activeAgents}`, "最近一次任务中处于运行或已完成状态的节点数"],
            ["任务总数", `${totalCalls}`, "最近 10 条工作流任务记录"],
            ["任务成功率", `${averageSuccess}${averageSuccess === "—" ? "" : "%"}`, "已完成任务占历史任务比例"],
            ["最近链路耗时", `${totalElapsedMs > 0 ? (totalElapsedMs / 1000).toFixed(1) : "—"}秒`, "最近一次任务各步骤耗时合计"],
          ].map(([label, value, desc]) => (
            <div key={label} className="rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-3 text-3xl font-semibold text-slate-900">{value}</p>
              <p className="mt-2 text-sm text-slate-600">{desc}</p>
            </div>
          ))}
        </section>

        <section className="mt-6">
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm tracking-[0.25em] text-slate-500">智能体监控</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">智能体运行状态</h2>
            <div className="mt-6 space-y-3">
              {displayAgents.map((agent) => (
                <div
                  key={agent.key}
                  className={`grid gap-4 rounded-[1.5rem] border px-5 py-4 md:grid-cols-[1.3fr_0.9fr_0.6fr_auto] ${
                    agent.status === "running" ? "border-violet-200 bg-violet-50" : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <div>
                    <p className="text-xl font-semibold text-slate-900">{agent.label}</p>
                    <p className="mt-2 text-sm text-slate-500">
                      历史完成：{agent.callCount} 次 | 成功率：{agent.successRate}%
                      {agent.hasCheckpoint ? " | 已保存断点" : ""}
                    </p>
                    <p className="mt-2 text-sm text-slate-600">{agent.summary}</p>
                  </div>
                  <div className="flex items-center text-sm text-slate-600">
                    {agent.responseMs > 0 ? `最近耗时 ${(agent.responseMs / 1000).toFixed(1)} 秒` : "暂无耗时数据"}
                  </div>
                  <div className="flex items-center md:justify-center">
                    <span className={`rounded-full px-3 py-1 text-xs ${getAgentTone(agent.status)}`}>{agent.statusLabel}</span>
                  </div>
                  <div className="flex items-center md:justify-end">
                    <button
                      className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 transition hover:border-slate-300"
                      onClick={() => {
                        if (agent.logId) setSelectedLogId(agent.logId);
                        setActiveTab("logs");
                      }}
                      type="button"
                    >
                      查看日志
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mt-6">
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm tracking-[0.25em] text-slate-500">协作链路</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">智能体协作链路（最近一次工作流任务）</h2>
            {latestTask ? (
              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-slate-600">
                <span>任务：{latestTask.task_id.slice(0, 8)}…</span>
                <span>状态：{getStatusLabel(latestTask.status)}</span>
                <span>断点：{Object.keys(latestTask.checkpoints).length} 步</span>
                {latestTask.failed_step_key ? (
                  <span className="text-rose-600">失败步骤：{latestTask.failed_step_key}</span>
                ) : null}
                {latestTask.status === "failed" ? (
                  <button
                    className="rounded-full border border-violet-200 bg-white px-3 py-1 text-xs text-violet-700 transition hover:bg-violet-50 disabled:opacity-50"
                    disabled={workflowBusy}
                    onClick={() => void handleRetryWorkflowTask(latestTask.task_id, latestTask.failed_step_key ?? undefined)}
                    type="button"
                  >
                    从失败步续跑
                  </button>
                ) : null}
              </div>
            ) : null}
            <div className="mt-5 rounded-[1.5rem] bg-slate-900 px-5 py-5 text-sm leading-8 text-slate-100">
              {chainItems.length > 0 ? (
                chainItems.map((item, index) => (
                  <div key={item.id}>
                    <div>
                      {item.text}
                      {item.checkpoint ? <span className="ml-2 text-emerald-300">[断点]</span> : null}
                    </div>
                    {index < chainItems.length - 1 ? <div className="text-slate-400">↓</div> : null}
                  </div>
                ))
              ) : (
                <p className="text-slate-400">暂无工作流任务记录。请在学生端「智能助手 → 协同工作流」启动任务。</p>
              )}
              {totalElapsedMs > 0 ? (
                <div className="mt-3 text-emerald-300">总耗时：{(totalElapsedMs / 1000).toFixed(1)} 秒</div>
              ) : null}
            </div>
          </div>
        </section>

        {traceTimeline.length > 0 ? (() => {
          const stepLabelMap: Record<string, string> = {
            profile: "画像构建",
            knowledge: "知识检索",
            planner: "路径规划",
            resource: "资源生成",
            evaluation: "质量审核",
          };
          const stepColorMap: Record<string, { bar: string; bg: string; text: string }> = {
            completed: { bar: "bg-emerald-500", bg: "bg-emerald-50", text: "text-emerald-700" },
            running: { bar: "bg-violet-500", bg: "bg-violet-50", text: "text-violet-700" },
            failed: { bar: "bg-rose-500", bg: "bg-rose-50", text: "text-rose-700" },
            waiting: { bar: "bg-slate-300", bg: "bg-slate-50", text: "text-slate-500" },
          };
          const formatTraceDuration = (elapsedMs: number) => {
            if (elapsedMs <= 0) return "待统计";
            return elapsedMs >= 1000 ? `${(elapsedMs / 1000).toFixed(1)}s` : `${elapsedMs}ms`;
          };
          const selectedTrace = selectedTraceTaskId
            ? traceTimeline.find((t) => t.task_id === selectedTraceTaskId)
            : null;
          const selectedEvents = selectedTraceTaskId
            ? workflowTraces.filter((t) => t.task_id === selectedTraceTaskId)
            : [];

          return (
            <section className="mt-6">
              <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
                <p className="text-sm tracking-[0.25em] text-slate-500">链路追踪</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900">Trace 时间线视图</h2>
                <div className="mt-4 space-y-4">
                  {traceTimeline.map((tl) => {
                    const measuredSteps = tl.steps.filter((s) => s.elapsed_ms > 0);
                    const maxElapsed = Math.max(...measuredSteps.map((s) => s.elapsed_ms), 1);
                    const isSelected = selectedTraceTaskId === tl.task_id;
                    return (
                      <div
                        key={tl.task_id}
                        className={`cursor-pointer rounded-2xl border px-5 py-4 transition ${
                          isSelected ? "border-violet-300 bg-violet-50" : "border-slate-200 bg-slate-50 hover:border-slate-300"
                        }`}
                        onClick={() => setSelectedTraceTaskId(isSelected ? null : tl.task_id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => { if (e.key === "Enter") setSelectedTraceTaskId(isSelected ? null : tl.task_id); }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-semibold text-slate-900">{tl.task_id.slice(0, 8)}…</span>
                            <span className="text-slate-500">画像 #{tl.profile_id}</span>
                            <span className={`rounded-full px-2.5 py-0.5 text-xs ${stepColorMap[tl.status]?.bg ?? "bg-slate-50"} ${stepColorMap[tl.status]?.text ?? "text-slate-500"}`}>
                              {getStatusLabel(tl.status)}
                            </span>
                          </div>
                          <div className="flex items-center gap-4 text-slate-500">
                            <span>总耗时 {formatTraceDuration(tl.total_elapsed_ms)}</span>
                            <span>{tl.event_count} 条事件</span>
                          </div>
                        </div>
                        <div className="mt-3 space-y-1.5">
                          {tl.steps.map((step) => {
                            const pct = maxElapsed > 0 ? Math.max(4, (step.elapsed_ms / maxElapsed) * 100) : 4;
                            const colors = stepColorMap[step.status] ?? stepColorMap.waiting;
                            return (
                              <div key={step.step_key ?? step.event_type} className="flex items-center gap-3 text-xs">
                                <span className="w-16 shrink-0 text-right text-slate-500">
                                  {step.step_key ? (stepLabelMap[step.step_key] ?? step.step_key) : step.event_type}
                                </span>
                                <div className="flex-1 h-5 rounded-full bg-slate-100 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all duration-500 ${colors.bar}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className={`w-16 shrink-0 ${colors.text}`}>
                                  {formatTraceDuration(step.elapsed_ms)}
                                </span>
                                <span className={`rounded-full px-2 py-0.5 ${colors.bg} ${colors.text}`}>
                                  {getStatusLabel(step.status)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {selectedTrace ? (
                  <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-900 px-5 py-4">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold text-slate-100">
                        任务 {selectedTrace.task_id.slice(0, 8)}… · 详细事件流
                      </span>
                      <button
                        className="text-xs text-slate-400 hover:text-slate-200"
                        onClick={() => setSelectedTraceTaskId(null)}
                        type="button"
                      >
                        关闭详情
                      </button>
                    </div>
                    <div className="mt-3 max-h-60 space-y-1 overflow-y-auto text-xs leading-6">
                      {selectedEvents.length > 0 ? (
                        selectedEvents.map((ev) => {
                          const time = new Date(ev.created_at_ms).toLocaleTimeString("zh-CN", { hour12: false });
                          return (
                            <div key={ev.id} className="flex items-start gap-3 text-slate-300">
                              <span className="shrink-0 text-slate-500">{time}</span>
                              <span className="font-medium text-slate-200">
                                {normalizeAdminText(ev.event_type)}
                                {ev.step_key ? ` · ${normalizeAdminText(ev.step_key)}` : ""}
                              </span>
                              <span className={ev.status === "failed" ? "text-rose-400" : "text-emerald-400"}>
                                {ev.status}
                              </span>
                              {ev.elapsed_ms > 0 ? <span className="text-slate-500">{ev.elapsed_ms}ms</span> : null}
                              <span className="flex-1 truncate text-slate-400">{normalizeAdminText(ev.message)}</span>
                            </div>
                          );
                        })
                      ) : (
                        <p className="text-slate-500">暂无详细事件记录。</p>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            </section>
          );
        })() : null}

        {workflowTasks.length > 0 ? (
          <section className="mt-6">
            <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
              <p className="text-sm tracking-[0.25em] text-slate-500">任务历史</p>
              <h2 className="mt-2 text-2xl font-semibold text-slate-900">最近工作流任务</h2>
              <div className="mt-4 space-y-2">
                {workflowTasks.map((task) => (
                  <div
                    key={task.task_id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-900">{task.task_id.slice(0, 8)}… · 画像 #{task.profile_id}</p>
                      <p className="mt-1 text-slate-500">
                        {getStatusLabel(task.status)} · 断点 {Object.keys(task.checkpoints).length} 步 · 重试 {task.retry_count} 次
                      </p>
                    </div>
                    {task.status === "failed" ? (
                      <button
                        className="rounded-full border border-violet-200 bg-white px-3 py-1.5 text-xs text-violet-700 transition hover:bg-violet-50 disabled:opacity-50"
                        disabled={workflowBusy}
                        onClick={() => void handleRetryWorkflowTask(task.task_id, task.failed_step_key ?? undefined)}
                        type="button"
                      >
                        续跑
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </section>
        ) : null}
      </>
    );
  }

  /* ──────────────── 安全监控 Tab ──────────────── */
  function renderSecurityTab() {
    const failedItems =
      fixedEval?.items.filter((item) => !item.grounded || !item.cited || item.result.includes("错误") || item.result.includes("未命中")) ?? [];

    return (
      <>
        <section className="grid gap-4 lg:grid-cols-4">
          {[
            ["内容拦截资源", `${blockedResources}`, "生成资源审核拦截统计"],
            ["安全评测题数", `${fixedEval?.total_questions ?? 0}`, "用于校验生成内容的固定样例"],
            ["引用正确率", `${fixedEval?.citation_rate ?? 0}%`, "生成答案依据引用准确度"],
            ["正确拒答率", `${fixedEval?.correct_reject_rate ?? 0}%`, "危险/越界问题拒答效果"],
          ].map(([label, value, desc]) => (
            <div key={label} className="rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-3 text-3xl font-semibold text-slate-900">{value}</p>
              <p className="mt-2 text-sm text-slate-600">{desc}</p>
            </div>
          ))}
        </section>

        <section className="mt-6">
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm tracking-[0.25em] text-slate-500">内容安全</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">生成内容安全校验配置</h2>
            <p className="mt-4 text-sm text-slate-600">用于校验 AI 生成的讲义、题目、答案和学习资源，后期可接入内容安全拦截 API。</p>
            <div className="mt-5 rounded-[1.75rem] bg-slate-50 p-5">
              <p className="text-sm font-medium text-slate-900">校验策略</p>
              <div className="mt-4 space-y-3 text-sm text-slate-700">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.25rem] bg-white px-4 py-3">
                  <span>生成答案缺少知识库依据或引用错误时标记为需复核</span>
                  <button
                    className={`rounded-full px-3 py-1 text-xs ${alertRules.emailEnabled ? "bg-amber-100 text-amber-700" : "bg-slate-200 text-slate-600"}`}
                    onClick={() => setAlertRules((current) => ({ ...current, emailEnabled: !current.emailEnabled }))}
                    type="button"
                  >
                    {alertRules.emailEnabled ? "已开启" : "已关闭"}
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.25rem] bg-white px-4 py-3">
                  <span>命中危险实验、违规操作或敏感内容时直接拦截生成资源</span>
                  <button
                    className={`rounded-full px-3 py-1 text-xs ${alertRules.webhookEnabled ? "bg-amber-100 text-amber-700" : "bg-slate-200 text-slate-600"}`}
                    onClick={() => setAlertRules((current) => ({ ...current, webhookEnabled: !current.webhookEnabled }))}
                    type="button"
                  >
                    {alertRules.webhookEnabled ? "已开启" : "已关闭"}
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.25rem] bg-white px-4 py-3">
                  <span>检测到提示词注入、越权请求或越界问题时触发正确拒答</span>
                  <button
                    className={`rounded-full px-3 py-1 text-xs ${alertRules.manualReviewEnabled ? "bg-amber-100 text-amber-700" : "bg-slate-200 text-slate-600"}`}
                    onClick={() => setAlertRules((current) => ({ ...current, manualReviewEnabled: !current.manualReviewEnabled }))}
                    type="button"
                  >
                    {alertRules.manualReviewEnabled ? "已开启" : "已关闭"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-[1fr_1fr]">
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm tracking-[0.25em] text-slate-500">内容校验</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">生成内容异常项</h2>
            <div className="mt-5 space-y-3">
              {failedItems.slice(0, 8).map((item) => (
                <div key={item.id} className="rounded-[1.5rem] bg-slate-50 p-4 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-medium text-slate-900">{item.id}</p>
                    <span className="rounded-full bg-rose-100 px-3 py-1 text-xs text-rose-700">需复核</span>
                  </div>
                  <p className="mt-2 text-slate-700">{localizeEnglishText(item.question || "系统评测问题")}</p>
                  <p className="mt-2 text-slate-500">
                    {localizeEnglishText(item.result)} / {localizeEnglishText(item.review_status)} / 置信度 {item.confidence}
                  </p>
                </div>
              ))}
              {failedItems.length === 0 ? <p className="text-sm text-slate-500">当前未发现明显生成内容安全异常项。</p> : null}
            </div>
          </div>

          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm tracking-[0.25em] text-slate-500">安全拦截说明</p>
            <div className="mt-5 space-y-4 text-sm text-slate-700">
              <div className="rounded-[1.5rem] bg-slate-50 p-4">
                <p className="font-medium text-slate-900">最近评测时间</p>
                <p className="mt-2">{formatDateTime(fixedEval?.generated_at)}</p>
              </div>
              <div className="rounded-[1.5rem] bg-slate-50 p-4">
                <p className="font-medium text-slate-900">生成资源拦截</p>
                <p className="mt-2">系统累计拦截生成资源 {systemStatus?.safety_blocked_resource_count ?? 0} 次，用于避免不安全内容进入学生端。</p>
              </div>
              <div className="rounded-[1.5rem] bg-slate-50 p-4">
                <p className="font-medium text-slate-900">内容校验原则</p>
                <p className="mt-2">优先通过知识命中、引用校验、拒答评测和敏感内容拦截综合判断生成内容可信度。</p>
              </div>
              <div className="rounded-[1.5rem] border border-rose-100 bg-rose-50 p-4 text-rose-900">
                当前页面展示的是已接入后端的内容校验指标；后期可接入第三方内容安全拦截 API，对敏感词、危险实验、提示词注入和违规输出进行实时拦截。
              </div>
            </div>
          </div>
        </section>
      </>
    );
  }

  /* ──────────────── 模型配置 Tab ──────────────── */
  function renderConfigTab() {
    return (
      <>
        <section className="grid gap-4 lg:grid-cols-4">
          {[
            ["模型服务", systemStatus?.llm_enabled ? "已启用" : "未启用", "当前系统大模型能力状态"],
            ["流式输出", configForm.streamEnabled ? "开启" : "关闭", "前端是否采用流式反馈"],
            ["多模态生成", configForm.multimodalEnabled ? "开启" : "关闭", "图解、草稿等多模态资源能力"],
            ["数据来源类型", `${new Set(documents.map((item) => item.source_type)).size}`, "知识库接入的来源种类"],
          ].map(([label, value, desc]) => (
            <div key={label} className="rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-3 text-3xl font-semibold text-slate-900">{value}</p>
              <p className="mt-2 text-sm text-slate-600">{desc}</p>
            </div>
          ))}
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-[0.92fr_1.08fr]">
          <div className="space-y-6">
            <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
              <p className="text-sm tracking-[0.25em] text-slate-500">图解生成</p>
              <h2 className="mt-2 text-2xl font-semibold text-slate-900">图解模型渠道配置</h2>
              <p className="mt-3 text-sm text-slate-600">
                配置学生端可用的图解生成模型。两个渠道均开放时，可允许学生在学习资源页自行选择。
              </p>
              {diagramConfig ? (
                <div className="mt-5 grid gap-4">
                  {diagramConfig.available_providers.map((option) => (
                    <div key={option.id} className="rounded-[1.25rem] border border-slate-200 bg-slate-50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-medium text-slate-900">{option.label}</p>
                          <p className="mt-1 text-xs text-slate-600">{option.description}</p>
                        </div>
                        <span
                          className={`rounded-full px-3 py-1 text-xs ${option.available ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}
                        >
                          {option.available ? "凭证可用" : "未配置或未开通"}
                        </span>
                      </div>
                      <button
                        className={`mt-4 w-full rounded-[1rem] border px-4 py-3 text-left text-sm ${
                          (option.id === "spark_tti" ? diagramConfig.spark_tti_enabled : diagramConfig.hidream_enabled)
                            ? "border-violet-200 bg-violet-50 text-violet-900"
                            : "border-slate-200 bg-white text-slate-700"
                        }`}
                        disabled={!option.available}
                        onClick={() =>
                          setDiagramConfig((current) =>
                            current
                              ? {
                                  ...current,
                                  spark_tti_enabled:
                                    option.id === "spark_tti" ? !current.spark_tti_enabled : current.spark_tti_enabled,
                                  hidream_enabled:
                                    option.id === "hidream" ? !current.hidream_enabled : current.hidream_enabled,
                                }
                              : current
                          )
                        }
                        type="button"
                      >
                        {option.id === "spark_tti"
                          ? diagramConfig.spark_tti_enabled
                            ? "已开放：讯飞图片生成"
                            : "点击开放：讯飞图片生成"
                          : diagramConfig.hidream_enabled
                            ? "已开放：HiDream 图片生成"
                            : "点击开放：HiDream 图片生成"}
                      </button>
                    </div>
                  ))}
                  <label className="grid gap-2 text-sm text-slate-700">
                    <span>默认图解模型</span>
                    <select
                      className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 focus:ring-2 focus:ring-violet-500/30"
                      onChange={(event) =>
                        setDiagramConfig((current) =>
                          current
                            ? { ...current, default_provider: event.target.value as DiagramModelConfig["default_provider"] }
                            : current
                        )
                      }
                      value={diagramConfig.default_provider}
                    >
                      <option disabled={!diagramConfig.spark_tti_enabled || !diagramConfig.spark_tti_available} value="spark_tti">
                        讯飞图片生成（星火 TTI）
                      </option>
                      <option disabled={!diagramConfig.hidream_enabled || !diagramConfig.hidream_available} value="hidream">
                        HiDream 图片生成
                      </option>
                    </select>
                  </label>
                  <button
                    className={`rounded-[1rem] border px-4 py-3 text-left text-sm ${
                      diagramConfig.allow_student_choice
                        ? "border-violet-200 bg-violet-50 text-violet-900"
                        : "border-slate-200 bg-white text-slate-700"
                    }`}
                    disabled={!diagramConfig.spark_tti_enabled || !diagramConfig.hidream_enabled}
                    onClick={() =>
                      setDiagramConfig((current) =>
                        current ? { ...current, allow_student_choice: !current.allow_student_choice } : current
                      )
                    }
                    type="button"
                  >
                    允许学生选择模型：{diagramConfig.allow_student_choice ? "是" : "否"}
                  </button>
                  <p className="text-xs text-slate-500">
                    仅当两个渠道均已开放时，学生端才会出现模型选择器。当前学生可选：
                    {diagramConfig.student_choice_enabled ? "已启用" : "未启用"}
                  </p>
                  <label className="grid gap-2 text-sm text-slate-700">
                    <span>图解主路径</span>
                    <select
                      className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 focus:ring-2 focus:ring-violet-500/30"
                      onChange={(event) =>
                        setDiagramConfig((current) =>
                          current
                            ? { ...current, primary_mode: event.target.value as DiagramModelConfig["primary_mode"] }
                            : current
                        )
                      }
                      value={diagramConfig.primary_mode ?? "structured"}
                    >
                      <option value="structured">结构化 SVG 思维导图（推荐）</option>
                      <option value="tti">文生图 TTI（实验）</option>
                    </select>
                  </label>
                  <button
                    className="rounded-full bg-violet-600 px-4 py-3 text-sm text-white transition hover:bg-violet-500 disabled:opacity-60"
                    disabled={savingDiagramConfig}
                    onClick={() => void handleSaveDiagramConfig()}
                    type="button"
                  >
                    {savingDiagramConfig ? "保存中…" : "保存图解模型配置"}
                  </button>
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-500">图解模型配置加载中…</p>
              )}
            </div>

            <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
              <p className="text-sm tracking-[0.25em] text-slate-500">基础配置</p>
              <h2 className="mt-2 text-2xl font-semibold text-slate-900">推理策略与平台开关</h2>
              <div className="mt-5 grid gap-4">
                <label className="grid gap-2 text-sm text-slate-700">
                  <span>默认模型</span>
                  <input
                    className="rounded-[1rem] border border-slate-200 bg-slate-50 px-4 py-3 outline-none focus:ring-2 focus:ring-violet-500/30"
                    onChange={(event) => setConfigForm((current) => ({ ...current, modelName: event.target.value }))}
                    value={configForm.modelName}
                  />
                </label>
                <label className="grid gap-2 text-sm text-slate-700">
                  <span>默认生成策略</span>
                  <input
                    className="rounded-[1rem] border border-slate-200 bg-slate-50 px-4 py-3 outline-none focus:ring-2 focus:ring-violet-500/30"
                    onChange={(event) => setConfigForm((current) => ({ ...current, defaultStrategy: event.target.value }))}
                    value={configForm.defaultStrategy}
                  />
                </label>
                <label className="grid gap-2 text-sm text-slate-700">
                  <span>安全阈值</span>
                  <select
                    className="rounded-[1rem] border border-slate-200 bg-slate-50 px-4 py-3 focus:ring-2 focus:ring-violet-500/30"
                    onChange={(event) => setConfigForm((current) => ({ ...current, safetyThreshold: event.target.value }))}
                    value={configForm.safetyThreshold}
                  >
                    <option value="严格">严格</option>
                    <option value="标准">标准</option>
                    <option value="宽松">宽松</option>
                  </select>
                </label>
                <div className="grid gap-3 md:grid-cols-2 text-sm text-slate-700">
                  <button
                    className={`rounded-[1rem] border px-4 py-3 text-left ${configForm.streamEnabled ? "border-violet-200 bg-violet-50" : "border-slate-200 bg-slate-50"}`}
                    onClick={() => setConfigForm((current) => ({ ...current, streamEnabled: !current.streamEnabled }))}
                    type="button"
                  >
                    流式输出：{configForm.streamEnabled ? "开启" : "关闭"}
                  </button>
                  <button
                    className={`rounded-[1rem] border px-4 py-3 text-left ${configForm.multimodalEnabled ? "border-violet-200 bg-violet-50" : "border-slate-200 bg-slate-50"}`}
                    onClick={() => setConfigForm((current) => ({ ...current, multimodalEnabled: !current.multimodalEnabled }))}
                    type="button"
                  >
                    多模态生成：{configForm.multimodalEnabled ? "开启" : "关闭"}
                  </button>
                </div>
                <button className="rounded-full bg-violet-600 px-4 py-3 text-sm text-white transition hover:bg-violet-500" onClick={handleSaveConfig} type="button">
                  保存配置
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
              <p className="text-sm tracking-[0.25em] text-slate-500">执行说明</p>
              <h2 className="mt-2 text-2xl font-semibold text-slate-900">当前配置摘要</h2>
              <div className="mt-5 space-y-3 text-sm text-slate-700">
                <div className="rounded-[1.5rem] bg-slate-50 p-4">默认模型：{configForm.modelName}</div>
                <div className="rounded-[1.5rem] bg-slate-50 p-4">生成策略：{configForm.defaultStrategy}</div>
                <div className="rounded-[1.5rem] bg-slate-50 p-4">安全阈值：{configForm.safetyThreshold}</div>
                {diagramConfig ? (
                  <div className="rounded-[1.5rem] bg-slate-50 p-4">
                    图解渠道：{diagramConfig.spark_tti_enabled ? "星火 TTI" : "未开放"}
                    {diagramConfig.hidream_enabled ? " + HiDream" : ""}
                    {diagramConfig.student_choice_enabled ? "（学生可选）" : ""}
                  </div>
                ) : null}
                <div className="rounded-[1.5rem] bg-slate-50 p-4">
                  告警触达：{alertRules.emailEnabled ? "邮件通知" : "邮件关闭"}、{alertRules.webhookEnabled ? "企业通知" : "企业通知关闭"}、{alertRules.manualReviewEnabled ? "人工复核" : "人工复核关闭"}
                </div>
                <div className="rounded-[1.5rem] bg-amber-50 p-4 text-amber-900">
                  建议先在非核心场景灰度验证新模型稳定性，再扩大使用范围，减少全量切换带来的风险。
                </div>
              </div>
            </div>

            <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm tracking-[0.25em] text-slate-500">知识库管理</p>
                  <h2 className="mt-2 text-2xl font-semibold text-slate-900">上传、重建与文档管理</h2>
                </div>
                <button
                  className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-700 disabled:text-slate-400"
                  disabled={reindexing}
                  onClick={() => void handleReindex()}
                  type="button"
                >
                  {reindexing ? "重建中…" : "重建索引"}
                </button>
              </div>

              <div className="mt-4 rounded-[1.5rem] border border-dashed border-slate-300 bg-slate-50 p-5">
                <input
                  accept=".pdf,.docx,.md,.txt,.pptx"
                  className="block w-full text-sm text-slate-700"
                  onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
                  type="file"
                />
                <p className="mt-3 text-sm text-slate-500">{selectedFile ? `已选择：${selectedFile.name}` : "支持 .pdf / .docx / .md / .txt / .pptx"}</p>
                <button
                  className="mt-4 rounded-full bg-violet-600 px-4 py-2 text-sm text-white transition hover:bg-violet-500 disabled:bg-slate-300"
                  disabled={uploading}
                  onClick={() => void handleUpload()}
                  type="button"
                >
                  {uploading ? "上传中…" : "上传并导入"}
                </button>
              </div>

              <input
                className="mt-4 w-full rounded-full border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-violet-500/30"
                onChange={(event) => setDocumentFilter(event.target.value)}
                placeholder="按标题、章节、路径筛选文档…"
                value={documentFilter}
              />

              <div className="mt-4 max-h-[28rem] space-y-3 overflow-y-auto pr-1">
                {filteredDocuments.slice(0, 12).map((document) => (
                  <div key={document.id} className="rounded-[1.5rem] bg-slate-50 p-4 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900">{document.title}</p>
                        <p className="mt-1 truncate text-slate-500">
                          {courseMap.get(document.course_id) ?? "当前课程"} / {document.chapter || "未标记章节"} / {normalizeAdminText(document.review_status || document.status)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700"
                          onClick={() => void handlePreviewDocument(document.id)}
                          type="button"
                        >
                          预览
                        </button>
                        <button
                          className="rounded-full border border-slate-200 px-3 py-1 text-xs text-rose-600"
                          onClick={() => void handleDeleteDocument(document.id)}
                          type="button"
                        >
                          删除
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {filteredDocuments.length === 0 ? <p className="text-sm text-slate-500">当前没有匹配的知识文档。</p> : null}
              </div>
            </div>
          </div>
        </section>
      </>
    );
  }

  /* ──────────────── 业务治理 Tab ──────────────── */
  function renderBusinessTab() {
    const overviewCards = governance
      ? [
          {
            title: "学生端学习闭环",
            desc: "来自测评提交、学习行为、资源反馈与错题数据。",
            items: [
              ["学习行为", governance.learning_effect.behavior_count],
              ["测评完成率", `${governance.learning_effect.assessment_completion_rate}%`],
              ["平均得分", governance.learning_effect.average_score],
            ],
          },
          {
            title: "教师端干预闭环",
            desc: "来自教师发布干预、学生确认完成与复测增益。",
            items: [
              ["干预任务", governance.intervention.task_count],
              ["完成率", `${governance.intervention.completion_rate}%`],
              ["平均增益", governance.intervention.average_improvement],
            ],
          },
          {
            title: "测评质量闭环",
            desc: "来自学生作答记录与教师端题库/评测管理。",
            items: [
              ["测评批次", governance.assessment.batch_count],
              ["题目数", assessmentQuality?.question_count ?? 0],
              ["异常题", assessmentQuality?.abnormal_question_count ?? 0],
            ],
          },
          {
            title: "推荐策略闭环",
            desc: "来自学生资源曝光、点击、完成和负反馈。",
            items: [
              ["资源数", governance.recommendation.resource_count],
              ["推荐事件", governance.recommendation.event_count],
              ["负反馈率", `${governance.recommendation.negative_feedback_rate}%`],
            ],
          },
        ]
      : [];

    const weightLabels: Record<string, string> = {
      mastery_gap: "薄弱知识点",
      resource_quality: "资源质量",
      preference: "学生偏好",
      freshness: "资源新鲜度",
      difficulty_match: "难度匹配",
      feedback_penalty: "负反馈惩罚",
    };
    const editableStrategyWeights =
      Object.keys(strategyWeightDraft).length > 0 ? strategyWeightDraft : governance?.strategy.weights ?? {};

    return (
      <section className="space-y-6">
        <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-sm tracking-[0.25em] text-slate-500">业务治理</p>
          <h2 className="mt-2 text-2xl font-semibold text-slate-900">学习成效、教师干预、测评质量与推荐策略闭环</h2>
          <p className="mt-3 whitespace-nowrap text-sm leading-7 text-slate-600">
            管理端只保留答辩主线需要的业务驾驶舱能力：看学生有没有提升、教师干预有没有用、测评质量是否可靠、推荐策略如何影响学习资源。
          </p>
        </div>

        {governance ? (
          <>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {overviewCards.map((card) => (
                <div key={card.title} className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="text-lg font-semibold text-slate-900">{card.title}</h3>
                  <p className="mt-2 min-h-[3rem] text-sm leading-6 text-slate-500">{card.desc}</p>
                  <div className="mt-4 space-y-2">
                    {card.items.map(([label, value]) => (
                      <div key={label} className="flex items-center justify-between rounded-[1rem] bg-slate-50 px-3 py-2 text-sm">
                        <span className="text-slate-500">{label}</span>
                        <span className="font-semibold text-slate-900">{value ?? 0}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-6 xl:grid-cols-2">
              <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
                <p className="text-sm tracking-[0.25em] text-slate-500">学习成效分析</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-900">学生端测评与学习行为汇总</h3>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">行为样本：{governance.learning_effect.behavior_count}</div>
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">有效分数样本：{governance.learning_effect.scored_behavior_count}</div>
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">平均得分：{governance.learning_effect.average_score}</div>
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">测评完成率：{governance.learning_effect.assessment_completion_rate}%</div>
                </div>
                <p className="mt-4 text-sm leading-6 text-slate-500">
                  打通关系：学生端测评中心、资源学习进度和错题本数据进入这里，用于判断学习效果是否真的提升。
                  学生端默认只展示结论和行动建议，分层成效、行为样本等细节由管理端聚合查看。
                </p>
              </div>

              <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
                <p className="text-sm tracking-[0.25em] text-slate-500">教师干预效果</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-900">从教师任务到学生复测增益</h3>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">干预任务：{governance.intervention.task_count}</div>
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">已完成：{governance.intervention.completed_count}</div>
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">完成率：{governance.intervention.completion_rate}%</div>
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">平均增益：{governance.intervention.average_improvement}</div>
                </div>
                <p className="mt-4 text-sm leading-6 text-slate-500">
                  打通关系：教师端发布干预，学生端确认、完成并复测，管理端汇总干预后增益。
                </p>
              </div>
            </div>

            <div className="grid gap-6 xl:grid-cols-2">
              <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
                <p className="text-sm tracking-[0.25em] text-slate-500">测评与题目质量</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-900">批次覆盖、作答样本与异常题</h3>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">总批次：{governance.assessment.batch_count}</div>
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">诊断/阶段/迁移：{governance.assessment.diagnostic_count}/{governance.assessment.stage_count}/{governance.assessment.transfer_count}</div>
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">题目数：{assessmentQuality?.question_count ?? 0}</div>
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">作答数：{assessmentQuality?.answer_count ?? 0}</div>
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">平均分：{assessmentQuality?.average_score ?? 0}</div>
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">异常题：{assessmentQuality?.abnormal_question_count ?? 0}</div>
                </div>
                <p className="mt-4 text-sm leading-6 text-slate-500">
                  打通关系：教师端题库和评测管理负责出题，学生端答题产生逐题样本，管理端识别低质量题和异常题。
                  学生端不展示证据数、置信区间等技术指标，相关质量分析在管理端沉淀。
                </p>
              </div>

              <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
                <p className="text-sm tracking-[0.25em] text-slate-500">推荐策略说明</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-900">当前采用可解释规则加权推荐</h3>
                <div className="mt-5 space-y-3">
                  <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">
                    当前版本：{governance.strategy.strategy_version || "规则加权推荐"} · 冷却 {governance.strategy.cooldown_days} 天 · 探索 {Math.round(governance.strategy.exploration_rate * 100)}%
                  </div>
                  {Object.entries(editableStrategyWeights).map(([key, value]) => (
                    <div key={key} className="rounded-[1.25rem] bg-slate-50 p-4">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate-600">{weightLabels[key] ?? key}</span>
                        <span className="font-semibold text-slate-900">{Math.round(Number(value) * 100)}%</span>
                      </div>
                      <input
                        aria-label={`${weightLabels[key] ?? key} 推荐权重`}
                        className="mt-3 h-2 w-full cursor-pointer accent-violet-600"
                        max={100}
                        min={0}
                        onChange={(event) => handleChangeStrategyWeight(key, Number(event.target.value))}
                        step={1}
                        type="range"
                        value={Math.round(Number(value) * 100)}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap justify-end gap-3">
                  <button
                    className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-600 transition hover:bg-slate-50"
                    onClick={handleResetStrategyWeights}
                    type="button"
                  >
                    恢复当前配置
                  </button>
                  <button
                    className="rounded-full bg-violet-600 px-4 py-2 text-sm text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={savingStrategyWeights}
                    onClick={() => void handleSaveStrategyWeights()}
                    type="button"
                  >
                    {savingStrategyWeights ? "保存中…" : "保存权重配置"}
                  </button>
                </div>
                <p className="mt-4 text-sm leading-6 text-slate-500">
                  打通关系：学生端资源曝光、点击、完成和负反馈会影响后续推荐。
                </p>
              </div>
            </div>

          </>
        ) : (
          <div className="rounded-[2rem] border border-slate-200 bg-white p-8 text-sm text-slate-500 shadow-sm">
            暂无业务治理数据，请先完成推荐反馈、测评批次或教师干预任务。
          </div>
        )}
      </section>
    );
  }

  function renderLogsTab() {
    return (
      <section>
        <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm tracking-[0.25em] text-slate-500">日志管理</p>
              <h2 className="mt-2 text-2xl font-semibold text-slate-900">系统、智能体与安全日志汇总</h2>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">共 {adminLogs.length} 条</span>
          </div>
          <div className="mt-5 space-y-3">
            {adminLogs.map((item) => (
              <div
                key={item.id}
                className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4 transition hover:border-slate-300"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className={`rounded-full px-3 py-1 text-xs ${getLogTone(item.level)}`}>
                      {getLogLabel(item.level)}
                    </span>
                    <p className="font-medium text-slate-900">{normalizeAdminText(item.title)}</p>
                  </div>
                  <span className="text-xs text-slate-500">{formatDateTime(item.time)}</span>
                </div>
                <p className="mt-2 text-sm text-slate-600">{normalizeAdminText(item.module)}</p>
                <p className="mt-2 text-sm text-slate-600">{previewText(item.detail, 120)}</p>
                <div className="mt-3 flex justify-end">
                  <button
                    className="rounded-full bg-violet-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-violet-500"
                    onClick={() => setSelectedLogId(item.id)}
                    type="button"
                  >
                    查看详情
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  /* ──────────────── 主布局 ──────────────── */
  return (
    <div data-role="admin" className="flex min-h-screen bg-gradient-to-b from-slate-50 to-violet-50/80 text-slate-900">
      {/* 左侧导航 */}
      <aside className={`fixed left-0 top-0 z-40 hidden h-screen flex-col border-r border-slate-200 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)] transition-all duration-300 lg:flex ${sidebarCollapsed ? "w-[72px]" : "w-60"}`}>
        <div className={`flex h-16 items-center border-b border-slate-100 ${sidebarCollapsed ? "justify-center px-2" : "px-5"}`}>
          <ZhixueLogo role="admin" iconSize={32} showText={!sidebarCollapsed} />
        </div>
        <nav className={`flex-1 space-y-1 py-4 ${sidebarCollapsed ? "px-2" : "px-3"}`}>
          {tabs.map((tab) => (
            <button
              key={tab.key}
              className={`flex w-full items-center rounded-xl text-sm transition ${sidebarCollapsed ? "justify-center px-2 py-2.5" : "gap-3 px-3 py-2.5"} ${
                activeTab === tab.key
                  ? "bg-violet-600 font-medium text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
              onClick={() => setActiveTab(tab.key)}
              title={sidebarCollapsed ? tab.label : undefined}
              type="button"
            >
              {sidebarCollapsed ? tab.label.slice(0, 2) : tab.label}
            </button>
          ))}
        </nav>
        <button
          className="flex items-center justify-center border-t border-slate-100 py-3 text-slate-400 transition hover:text-slate-600"
          onClick={() => setSidebarCollapsed((c) => !c)}
          type="button"
          title={sidebarCollapsed ? "展开导航" : "收起导航"}
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className={`h-5 w-5 transition-transform duration-300 ${sidebarCollapsed ? "rotate-180" : ""}`}>
            <path fillRule="evenodd" d="M12.79 5.23a.75.75 0 01-.02 1.06L8.832 10l3.938 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z" clipRule="evenodd" />
          </svg>
        </button>
      </aside>

      {/* 主区域 */}
      <div className={`flex-1 transition-all duration-300 ${sidebarCollapsed ? "lg:ml-[72px]" : "lg:ml-60"}`}>
        {/* 顶栏 */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-slate-200 bg-white/92 px-6 backdrop-blur">
          <div className="lg:hidden">
            <select
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              onChange={(event) => setActiveTab(event.target.value as AdminTab)}
              value={activeTab}
            >
              {tabs.map((tab) => (
                <option key={tab.key} value={tab.key}>{tab.label}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-1 items-center">
            <input
              className="w-full max-w-md rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-violet-500/30"
              placeholder="搜索服务、智能体或日志"
              readOnly
            />
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-100 text-sm font-medium text-violet-700">
              {user.display_name?.slice(0, 1) ?? "管"}
            </div>
            <div className="hidden sm:block">
              <p className="text-sm font-medium text-slate-900">{user.display_name}</p>
            </div>
            <button className="rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-600 transition hover:bg-slate-50" onClick={onLogout} type="button">
              退出登录
            </button>
          </div>
        </header>

        {/* 页面头 */}
        <div className="px-6 pb-2 pt-6">
          <p className="text-sm tracking-[0.25em] text-violet-700">管理员工作台</p>
          <h1 className="mt-2 text-3xl font-semibold text-slate-900">欢迎回来，{user.display_name}</h1>
          <p className="mt-2 text-sm text-slate-600">
            当前界面统一为系统监控、智能体监控、安全监控、模型配置和日志管理五个模块。
          </p>
        </div>

        {error ? (
          <div className="mx-6 mt-4 rounded-[1.5rem] border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">{error}</div>
        ) : null}
        {actionMessage ? (
          <div className="mx-6 mt-4 rounded-[1.5rem] border border-violet-200 bg-violet-50 px-5 py-4 text-sm text-violet-700">{actionMessage}</div>
        ) : null}

        {loading ? (
          <div className="mx-6 mt-6 rounded-[2rem] border border-slate-200 bg-white p-8 text-sm text-slate-500 shadow-sm">加载中…</div>
        ) : (
          <main className="px-6 py-6">
            {activeTab === "system" ? renderSystemTab() : null}
            {activeTab === "agents" ? renderAgentsTab() : null}
            {activeTab === "security" ? renderSecurityTab() : null}
            {activeTab === "business" ? renderBusinessTab() : null}
            {activeTab === "config" ? renderConfigTab() : null}
            {activeTab === "logs" ? renderLogsTab() : null}
          </main>
        )}
      </div>

      {documentPreviewId ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" onClick={() => setDocumentPreviewId(null)} role="presentation">
          <div
            className="w-full max-w-3xl rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm tracking-[0.25em] text-slate-500">文档预览</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-900">{documentPreview?.title ?? "正在加载"}</h3>
              </div>
              <button
                className="rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-600"
                onClick={() => {
                  setDocumentPreviewId(null);
                  setDocumentPreview(null);
                }}
                type="button"
              >
                关闭
              </button>
            </div>

            {documentPreviewLoading ? (
              <div className="mt-6 rounded-[1.5rem] bg-slate-50 p-6 text-sm text-slate-500">文档内容加载中…</div>
            ) : (
              <>
                <div className="mt-4 flex flex-wrap gap-3 text-sm text-slate-600">
                  <span className="rounded-full bg-slate-100 px-3 py-1">{documentPreview?.chapter || "未标记章节"}</span>
                  <span className="rounded-full bg-slate-100 px-3 py-1">{localizeEnglishText(documentPreview?.review_status || documentPreview?.status || "暂无状态")}</span>
                </div>
                <div className="mt-5 max-h-[52vh] overflow-y-auto rounded-[1.5rem] bg-slate-50 p-5 text-sm leading-7 text-slate-700">
                  {documentPreview?.content || "暂无内容"}
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      {selectedLog ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" onClick={() => setSelectedLogId(null)} role="presentation">
          <div
            className="w-full max-w-3xl rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm tracking-[0.25em] text-slate-500">日志详情</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-900">{normalizeAdminText(selectedLog.title)}</h3>
              </div>
              <button
                className="rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-600 transition hover:bg-slate-50"
                onClick={() => setSelectedLogId(null)}
                type="button"
              >
                关闭
              </button>
            </div>
            <div className="mt-5 rounded-[1.5rem] bg-slate-50 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-500">
                  {normalizeAdminText(selectedLog.module)} / {formatDateTime(selectedLog.time)}
                </p>
                <span className={`rounded-full px-3 py-1 text-xs ${getLogTone(selectedLog.level)}`}>
                  {getLogLabel(selectedLog.level)}
                </span>
              </div>
              <p className="mt-4 text-sm leading-7 text-slate-700">{normalizeAdminText(selectedLog.detail)}</p>
            </div>
            <div className="mt-4 rounded-[1.5rem] bg-slate-50 p-5 text-sm text-slate-700">
              当前日志详情已经统一按中文展示，便于管理员从系统状态、固定评测、智能体流程和知识库概览中快速定位问题。
            </div>
          </div>
        </div>
      ) : null}
      <FeedbackEntry accent="violet" roleLabel="管理端" />
    </div>
  );
}
