import { useCallback, useEffect, useMemo, useState } from "react";

import { api } from "../api";
import { localizeEnglishText } from "../localization";
import type { AgentStatus, AgentWorkflowTask, AgentWorkflowTaskStep } from "../types";

// ─── 类型定义 ─────────────────────────────────────────────────────────────────

type TaskStatus = "completed" | "running" | "failed" | "pending" | string;

type ArtifactType = "risk" | "note" | "chunk" | "path" | "resource" | "unknown";

interface ArtifactRef {
  type: ArtifactType;
  value: string;
  icon: string;
  color: string;
}

// ─── 常量 ────────────────────────────────────────────────────────────────────

const STEP_HINTS: Record<string, string> = {
  profile: "先构建学生画像",
  knowledge: "再召回知识证据",
  planner: "随后规划阶段路径",
  resource: "按路径生成讲练测资源",
  evaluation: "最后完成评估与调优建议",
};

const STEP_ORDER = ["profile", "knowledge", "planner", "resource", "evaluation"];

const POLL_INTERVAL_MS = 2000;
const HISTORY_LIMIT = 10;

// ─── 工具函数 ─────────────────────────────────────────────────────────────────

function statusTone(status: TaskStatus): string {
  if (status === "completed") return "bg-emerald-100 text-emerald-700";
  if (status === "running") return "bg-emerald-100 text-emerald-700";
  if (status === "failed") return "bg-rose-100 text-rose-700";
  return "bg-slate-100 text-slate-600";
}

function statusLabel(status: TaskStatus): string {
  if (status === "completed") return "已完成";
  if (status === "running") return "运行中";
  if (status === "failed") return "失败";
  if (status === "pending") return "等待中";
  return "等待中";
}

function statusIcon(status: TaskStatus): string {
  if (status === "completed") return "✓";
  if (status === "running") return "⏳";
  if (status === "failed") return "✕";
  return "○";
}

function parseArtifactRef(ref: string): ArtifactRef {
  if (ref.startsWith("risk:")) {
    return { type: "risk", value: ref.slice(5), icon: "⚠", color: "bg-amber-100 text-amber-700 border-amber-200" };
  }
  if (ref.startsWith("note:")) {
    return { type: "note", value: ref.slice(5), icon: "📝", color: "bg-blue-100 text-blue-700 border-blue-200" };
  }
  if (ref.includes("#chunk")) {
    return { type: "chunk", value: ref, icon: "📄", color: "bg-purple-100 text-purple-700 border-purple-200" };
  }
  if (ref.startsWith("path:")) {
    return { type: "path", value: ref.slice(5), icon: "🗺", color: "bg-teal-100 text-teal-700 border-teal-200" };
  }
  if (ref.startsWith("resource:")) {
    return { type: "resource", value: ref.slice(9), icon: "📦", color: "bg-indigo-100 text-indigo-700 border-indigo-200" };
  }
  return { type: "unknown", value: ref, icon: "📎", color: "bg-slate-100 text-slate-700 border-slate-200" };
}

function formatElapsed(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  return `${minutes}m${seconds}s`;
}

function getStepProgress(steps: AgentWorkflowTaskStep[]): number {
  if (!steps.length) return 0;
  const completed = steps.filter((s) => s.status === "completed").length;
  return Math.round((completed / steps.length) * 100);
}

// ─── 子组件 ───────────────────────────────────────────────────────────────────

/** 产物引用徽章 */
function ArtifactBadge({ artifactRef, onClick }: { artifactRef: string; onClick?: (ref: string) => void }) {
  const { type, value, icon, color } = parseArtifactRef(artifactRef);
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-all hover:shadow-sm ${color} ${onClick ? "cursor-pointer" : "cursor-default"}`}
      onClick={() => onClick?.(artifactRef)}
      title={`${type}: ${value}`}
    >
      <span>{icon}</span>
      <span className="max-w-[120px] truncate">{localizeEnglishText(value)}</span>
    </button>
  );
}

/** 产物详情弹窗 */
function ArtifactDetailModal({ artifactRef, onClose }: { artifactRef: string; onClose: () => void }) {
  const { type, value, icon } = parseArtifactRef(artifactRef);

  const typeDescriptions: Record<string, string> = {
    risk: "风险标签 - 标识学生学习过程中需要关注的风险点",
    note: "备注信息 - 智能体分析后生成的观察笔记",
    chunk: "知识片段 - 从课程文档中检索到的相关内容",
    path: "学习路径 - 规划的学习阶段和目标",
    resource: "学习资源 - 生成的学习材料",
    unknown: "其他引用",
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div
        className="mx-4 w-full max-w-md rounded-2xl border border-emerald-100 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-900">产物详情</h3>
          <button
            type="button"
            className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            onClick={onClose}
          >
            ✕
          </button>
        </div>
        <div className="mt-4 space-y-3">
          <div className="flex items-center gap-3">
            <span className="text-3xl">{icon}</span>
            <div>
              <p className="text-sm font-medium text-slate-500">类型</p>
              <p className="text-base font-semibold text-slate-900">{type}</p>
            </div>
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">说明</p>
            <p className="text-sm text-slate-700">{typeDescriptions[type] ?? typeDescriptions.unknown}</p>
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">内容</p>
            <p className="mt-1 rounded-lg bg-slate-50 p-3 text-sm text-slate-800 break-all">{localizeEnglishText(value)}</p>
          </div>
        </div>
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
            onClick={onClose}
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}

/** 步骤详情卡片 */
function StepDetailCard({
  step,
  isFailed,
  hasCheckpoint,
  onArtifactClick,
}: {
  step: AgentWorkflowTaskStep;
  isFailed: boolean;
  hasCheckpoint: boolean;
  onArtifactClick?: (ref: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const nextStep = step.handoff_to ? STEP_HINTS[step.handoff_to] : null;

  return (
    <div
      className={`rounded-2xl border transition-all ${
        isFailed
          ? "border-rose-200 bg-rose-50/50"
          : hasCheckpoint
            ? "border-emerald-100 bg-emerald-50/30"
            : "border-slate-100 bg-white"
      }`}
    >
      <button
        type="button"
        className="flex w-full items-center justify-between px-4 py-4 text-left"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-3">
          <span className={`text-lg ${step.status === "completed" ? "text-emerald-600" : step.status === "running" ? "text-emerald-600" : step.status === "failed" ? "text-rose-600" : "text-slate-400"}`}>
            {statusIcon(step.status)}
          </span>
          <div>
            <p className="font-medium text-slate-900">{step.name}</p>
            {step.elapsed_ms > 0 && (
              <p className="text-xs text-slate-400">耗时 {formatElapsed(step.elapsed_ms)}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {hasCheckpoint && (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-700">Checkpoint</span>
          )}
          <span className={`rounded-full px-2 py-0.5 text-xs ${statusTone(step.status)}`}>
            {statusLabel(step.status)}
          </span>
          <span className="text-slate-400">{expanded ? "▲" : "▼"}</span>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-slate-100 px-4 pb-4 pt-3 space-y-3">
          {step.message && (
            <p className="text-sm text-slate-600">{localizeEnglishText(step.message)}</p>
          )}

          {step.input_summary && (
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">输入</p>
              <p className="mt-1 text-sm text-slate-700">{localizeEnglishText(step.input_summary)}</p>
            </div>
          )}

          {step.output_summary && (
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">输出</p>
              <p className="mt-1 text-sm text-slate-700">{localizeEnglishText(step.output_summary)}</p>
            </div>
          )}

          {step.artifact_refs.length > 0 && (
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">产物引用 ({step.artifact_refs.length})</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {step.artifact_refs.map((ref) => (
                  <ArtifactBadge key={ref} artifactRef={ref} onClick={onArtifactClick} />
                ))}
              </div>
            </div>
          )}

          {step.handoff_to && nextStep && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>→</span>
              <span>交接给: {nextStep}</span>
            </div>
          )}

          {step.retry_count > 0 && (
            <p className="text-xs text-amber-600">重试次数: {step.retry_count}</p>
          )}
        </div>
      )}
    </div>
  );
}

/** 演示进度组件 */
function DemoProgress({ task, startTime }: { task: AgentWorkflowTask; startTime: number }) {
  const [elapsed, setElapsed] = useState(Date.now() - startTime);
  const progress = getStepProgress(task.steps);
  const currentStepIndex = task.steps.findIndex((s) => s.status === "running");
  const currentStep = currentStepIndex >= 0 ? task.steps[currentStepIndex] : null;

  useEffect(() => {
    if (task.status === "completed" || task.status === "failed") {
      return;
    }
    const timer = setInterval(() => {
      setElapsed(Date.now() - startTime);
    }, 1000);
    return () => clearInterval(timer);
  }, [startTime, task.status]);

  return (
    <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-indigo-50 p-6 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="text-2xl">🎬</span>
        <div>
          <p className="text-sm font-medium text-emerald-600">答辩演示模式</p>
          <h3 className="text-lg font-semibold text-slate-900">
            {task.status === "completed" ? "演示完成" : task.status === "failed" ? "演示失败" : "正在演示..."}
          </h3>
        </div>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-600">进度</span>
          <span className="font-medium text-emerald-700">{progress}%</span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-emerald-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-indigo-500 transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {currentStep && (
        <p className="mt-3 text-sm text-slate-600">
          正在执行: 步骤 {currentStepIndex + 1}/{task.steps.length} - {currentStep.name}
        </p>
      )}

      <div className="mt-3 flex items-center gap-4 text-xs text-slate-500">
        <span>已耗时: {formatElapsed(elapsed)}</span>
        <span>任务编号: {task.task_id.slice(0, 8)}...</span>
      </div>

      <div className="mt-4 space-y-1">
        {task.steps.map((step) => (
          <div key={step.key} className="flex items-center gap-2 text-xs">
            <span className={step.status === "completed" ? "text-emerald-600" : step.status === "running" ? "text-emerald-600" : step.status === "failed" ? "text-rose-600" : "text-slate-400"}>
              {statusIcon(step.status)}
            </span>
            <span className={step.status === "running" ? "font-medium text-emerald-700" : "text-slate-600"}>
              {step.name}
            </span>
            {step.status === "running" && <span className="animate-pulse text-emerald-500">执行中...</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

/** 演示报告弹窗 */
function DemoReportModal({
  task,
  startTime,
  onClose,
}: {
  task: AgentWorkflowTask;
  startTime: number;
  onClose: () => void;
}) {
  const [copySuccess, setCopySuccess] = useState(false);
  const endTime = Date.now();
  const totalElapsed = endTime - startTime;
  const success = task.status === "completed";

  const report = {
    taskId: task.task_id,
    profileId: task.profile_id,
    startTime,
    endTime,
    totalElapsed,
    success,
    steps: task.steps.map((step) => ({
      key: step.key,
      name: step.name,
      status: step.status,
      elapsedMs: step.elapsed_ms,
      inputSummary: step.input_summary,
      outputSummary: step.output_summary,
      artifactCount: step.artifact_refs.length,
    })),
  };

  const reportText = `
# 多智能体协同工作流演示报告

## 基本信息
- 任务编号: ${report.taskId}
- 画像编号: ${report.profileId}
- 执行结果: ${success ? "成功" : "失败"}
- 总耗时: ${formatElapsed(report.totalElapsed)}

## 步骤详情
${report.steps.map((step, i) => `
### 步骤 ${i + 1}: ${step.name}
- 状态: ${statusLabel(step.status)}
- 耗时: ${formatElapsed(step.elapsedMs)}
- 输入: ${step.inputSummary || "无"}
- 输出: ${step.outputSummary || "无"}
- 产物数量: ${step.artifactCount}
`).join("\n")}

---
生成时间: ${new Date().toLocaleString("zh-CN")}
  `.trim();

  function handleCopy() {
    navigator.clipboard.writeText(reportText)
      .then(() => {
        setCopySuccess(true);
        setTimeout(() => setCopySuccess(false), 2000);
      })
      .catch(() => {
        // 复制失败时可以提示用户手动复制
      });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div
        className="mx-4 max-h-[80vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-emerald-100 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-900">演示报告</h3>
          <button
            type="button"
            className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className={`rounded-xl p-4 ${success ? "bg-emerald-50 border border-emerald-100" : "bg-rose-50 border border-rose-100"}`}>
            <p className={`text-lg font-semibold ${success ? "text-emerald-700" : "text-rose-700"}`}>
              {success ? "✓ 演示成功完成" : "✕ 演示执行失败"}
            </p>
            <p className="mt-1 text-sm text-slate-600">总耗时: {formatElapsed(totalElapsed)}</p>
          </div>

          <div className="space-y-3">
            {report.steps.map((step, index) => (
              <div key={step.key} className="rounded-xl border border-slate-100 p-4">
                <div className="flex items-center justify-between">
                  <p className="font-medium text-slate-900">步骤 {index + 1}: {step.name}</p>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${statusTone(step.status)}`}>
                    {statusLabel(step.status)}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-xs text-slate-500">
                  <span>耗时: {formatElapsed(step.elapsedMs)}</span>
                  <span>产物: {step.artifactCount} 个</span>
                  <span className="truncate" title={step.inputSummary}>输入: {step.inputSummary?.slice(0, 20) || "无"}...</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            className={`rounded-full border px-4 py-2 text-sm transition ${
              copySuccess
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
            }`}
            onClick={handleCopy}
          >
            {copySuccess ? "✓ 已复制" : "复制报告"}
          </button>
          <button
            type="button"
            className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
            onClick={onClose}
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── 主组件 ───────────────────────────────────────────────────────────────────

type AgentWorkflowPanelProps = {
  profileId: number;
};

export function AgentWorkflowPanel({ profileId }: AgentWorkflowPanelProps) {
  const [agentStatus, setAgentStatus] = useState<AgentStatus | null>(null);
  const [activeTask, setActiveTask] = useState<AgentWorkflowTask | null>(null);
  const [taskHistory, setTaskHistory] = useState<AgentWorkflowTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 演示模式状态
  const [demoMode, setDemoMode] = useState(false);
  const [demoStartTime, setDemoStartTime] = useState(0);
  const [showReport, setShowReport] = useState(false);

  // 产物详情弹窗
  const [selectedArtifact, setSelectedArtifact] = useState<string | null>(null);

  const loadWorkflowData = useCallback(async () => {
    try {
      const [statusData, tasks] = await Promise.all([
        api.getAgentStatus(profileId),
        api.listAgentWorkflowTasks(profileId, 10),
      ]);
      setAgentStatus(statusData);
      setTaskHistory(tasks);
      const running = tasks.find((item) => item.status === "running" || item.status === "pending");
      const latest = running ?? tasks[0] ?? null;
      setActiveTask(latest);
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "加载智能体工作流失败。");
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    void loadWorkflowData();
  }, [loadWorkflowData]);

  useEffect(() => {
    if (!activeTask || (activeTask.status !== "running" && activeTask.status !== "pending")) {
      // 如果演示模式下任务完成，显示报告
      if (demoMode && activeTask && (activeTask.status === "completed" || activeTask.status === "failed")) {
        setShowReport(true);
      }
      return;
    }
    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const refreshed = await api.getAgentWorkflowTask(activeTask.task_id);
          setActiveTask(refreshed);
          setTaskHistory((current) => {
            const others = current.filter((item) => item.task_id !== refreshed.task_id);
            return [refreshed, ...others].slice(0, HISTORY_LIMIT);
          });
          if (refreshed.status === "completed" || refreshed.status === "failed") {
            void loadWorkflowData();
          }
        } catch {
          // 轮询失败时静默
        }
      })();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [activeTask, loadWorkflowData, demoMode]);

  const checkpointKeys = useMemo(() => Object.keys(activeTask?.checkpoints ?? {}), [activeTask]);

  async function handleStartTask() {
    try {
      setBusy(true);
      setError(null);
      const task = await api.startAgentWorkflowTask(profileId);
      setActiveTask(task);
      setTaskHistory((current) => [task, ...current.filter((item) => item.task_id !== task.task_id)].slice(0, 10));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "启动任务失败。");
    } finally {
      setBusy(false);
    }
  }

  async function handleRetry(fromStep?: string, forceFull = false) {
    if (!activeTask) return;
    try {
      setBusy(true);
      setError(null);
      const task = await api.retryAgentWorkflowTask(activeTask.task_id, { from_step: fromStep, force_full: forceFull });
      setActiveTask(task);
      setTaskHistory((current) => [task, ...current.filter((item) => item.task_id !== task.task_id)].slice(0, 10));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "重试任务失败。");
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoStart() {
    try {
      setBusy(true);
      setError(null);
      setDemoMode(true);
      setDemoStartTime(Date.now());
      setShowReport(false);
      const task = await api.startAgentWorkflowTask(profileId);
      setActiveTask(task);
      setTaskHistory((current) => [task, ...current.filter((item) => item.task_id !== task.task_id)].slice(0, 10));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "启动演示失败。");
      setDemoMode(false);
    } finally {
      setBusy(false);
    }
  }

  function handleDemoEnd() {
    setDemoMode(false);
    setShowReport(false);
  }

  function handleReplay(task: AgentWorkflowTask) {
    setActiveTask(task);
  }

  if (loading) {
    return (
      <div className="rounded-3xl border border-emerald-100 bg-white/90 p-6 text-sm text-slate-500 shadow-sm">
        正在加载协同工作流...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error ? (
        <div className="rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      ) : null}

      {/* 标题卡片 */}
      <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm tracking-[0.25em] text-emerald-600">智能体协同</p>
            <h2 className="mt-2 text-3xl font-semibold text-slate-900">多智能体协同中心</h2>
            <p className="mt-3 max-w-3xl text-slate-600">
              展示学习画像、检索、规划、生成与评估智能体的职责与执行状态，支持 checkpoint 续跑，用于答辩时说明多智能体协作证据链。
            </p>
          </div>
          {!demoMode && (
            <button
              type="button"
              className="flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-600 to-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-lg shadow-emerald-200 transition hover:shadow-xl disabled:opacity-50"
              disabled={busy}
              onClick={() => void handleDemoStart()}
            >
              <span>🎬</span>
              <span>一键演示</span>
            </button>
          )}
          {demoMode && (
            <button
              type="button"
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
              onClick={handleDemoEnd}
            >
              退出演示
            </button>
          )}
        </div>
      </div>

      {/* 演示进度 */}
      {demoMode && activeTask && (
        <DemoProgress task={activeTask} startTime={demoStartTime} />
      )}

      {/* 工作流图谱 */}
      {agentStatus && !demoMode ? (
        <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
          <p className="text-sm tracking-[0.25em] text-emerald-600">工作流图谱</p>
          <h3 className="mt-2 text-xl font-semibold text-slate-900">{localizeEnglishText(agentStatus.flow_title)}</h3>
          <div className="mt-5 grid gap-3 lg:grid-cols-5">
            {agentStatus.steps.map((step, index) => {
              const agent = agentStatus.agents.find((item) => item.key === step.agent_key);
              return (
                <div key={step.agent_key} className="relative">
                  {index > 0 && (
                    <div className="absolute -left-2 top-1/2 -translate-y-1/2 text-slate-300 lg:block hidden">→</div>
                  )}
                  <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900">{step.agent_name}</p>
                      <span className={`rounded-full px-2 py-0.5 text-xs ${statusTone(step.status)}`}>
                        {statusLabel(step.status)}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">{STEP_HINTS[step.agent_key] ?? step.description}</p>
                    {agent ? (
                      <p className="mt-2 text-xs text-slate-600 line-clamp-2">{localizeEnglishText(agent.output_summary)}</p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* 任务详情面板 */}
      <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm tracking-[0.25em] text-emerald-600">
              {demoMode ? "演示详情" : "可执行任务"}
            </p>
            <h3 className="mt-2 text-xl font-semibold text-slate-900">画像 #{profileId} 协同链路</h3>
          </div>
          {!demoMode && (
            <div className="flex flex-wrap gap-2">
              <button
                className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:bg-slate-300"
                disabled={busy || activeTask?.status === "running" || activeTask?.status === "pending"}
                onClick={() => void handleStartTask()}
                type="button"
              >
                开始执行
              </button>
              {activeTask?.status === "failed" ? (
                <>
                  <button
                    className="rounded-full border border-emerald-200 bg-white px-4 py-2 text-sm text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50"
                    disabled={busy}
                    onClick={() => void handleRetry(activeTask.failed_step_key ?? undefined)}
                    type="button"
                  >
                    从失败步续跑
                  </button>
                  <button
                    className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                    disabled={busy}
                    onClick={() => void handleRetry(undefined, true)}
                    type="button"
                  >
                    全量重跑
                  </button>
                </>
              ) : null}
            </div>
          )}
        </div>

        {activeTask ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 text-sm text-slate-700">
              <p>任务编号：{activeTask.task_id.slice(0, 8)}…</p>
              <p className="mt-1">状态：{statusLabel(activeTask.status)} · 重试次数：{activeTask.retry_count}</p>
              {activeTask.failed_step_key ? (
                <p className="mt-1 text-rose-700">失败步骤：{activeTask.failed_step_key}</p>
              ) : null}
              {activeTask.error ? <p className="mt-1 text-rose-700">错误：{localizeEnglishText(activeTask.error)}</p> : null}
              {activeTask.status === "running" || activeTask.status === "pending" ? (
                <p className="mt-2 text-emerald-700">任务正在运行，状态会每 2 秒自动刷新。</p>
              ) : null}
            </div>

            {checkpointKeys.length > 0 ? (
              <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 text-sm text-emerald-800">
                <p className="font-medium">已保存 Checkpoint</p>
                <p className="mt-1">{checkpointKeys.join(" → ")}</p>
              </div>
            ) : null}

            <div className="space-y-3">
              {activeTask.steps.map((step) => (
                <StepDetailCard
                  key={step.key}
                  step={step}
                  isFailed={step.key === activeTask.failed_step_key}
                  hasCheckpoint={!!activeTask.checkpoints[step.key]}
                  onArtifactClick={setSelectedArtifact}
                />
              ))}
            </div>
          </div>
        ) : (
          <p className="mt-5 text-sm text-slate-500">当前还没有可执行任务，请先点击「开始执行」。</p>
        )}
      </div>

      {/* 任务历史 */}
      {!demoMode && (
        <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
          <p className="text-sm tracking-[0.25em] text-emerald-600">任务历史</p>
          <h3 className="mt-2 text-xl font-semibold text-slate-900">最近执行记录</h3>
          {taskHistory.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">暂无执行记录。</p>
          ) : (
            <div className="mt-4 space-y-2">
              {taskHistory.map((task) => (
                <button
                  key={task.task_id}
                  type="button"
                  className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                    activeTask?.task_id === task.task_id
                      ? "border-emerald-200 bg-emerald-50"
                      : "border-slate-100 bg-white hover:bg-slate-50"
                  }`}
                  onClick={() => handleReplay(task)}
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      任务 {task.task_id.slice(0, 8)}…
                    </p>
                    <p className="text-xs text-slate-500">
                      {new Date(task.created_at_ms).toLocaleString("zh-CN")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${statusTone(task.status)}`}>
                      {statusLabel(task.status)}
                    </span>
                    {task.retry_count > 0 && (
                      <span className="text-xs text-slate-400">重试 {task.retry_count}</span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 产物详情弹窗 */}
      {selectedArtifact && (
        <ArtifactDetailModal artifactRef={selectedArtifact} onClose={() => setSelectedArtifact(null)} />
      )}

      {/* 演示报告弹窗 */}
      {showReport && activeTask && (
        <DemoReportModal task={activeTask} startTime={demoStartTime} onClose={() => setShowReport(false)} />
      )}
    </div>
  );
}
