import { useCallback, useState } from "react";
import { Link } from "react-router-dom";

import { api } from "../api";

type DemoShowcasePanelProps = {
  profileId: number | null | undefined;
  onRefresh?: () => void;
};

type DemoStep = {
  key: string;
  label: string;
  status: "pending" | "running" | "completed" | "failed";
  note?: string;
};

const INITIAL_STEPS: DemoStep[] = [
  { key: "workflow", label: "启动多智能体协同工作流", status: "pending" },
  { key: "resources", label: "流式生成个性化学习资源", status: "pending" },
  { key: "ready", label: "演示链路就绪", status: "pending" },
];

async function waitForWorkflow(taskId: string, timeoutMs = 120000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const task = await api.getAgentWorkflowTask(taskId);
    if (task.status === "completed") {
      return task;
    }
    if (task.status === "failed") {
      throw new Error(task.error || "工作流执行失败");
    }
    await new Promise((resolve) => window.setTimeout(resolve, 2000));
  }
  throw new Error("工作流执行超时，请稍后在智能助手页查看状态。");
}

async function generateResourcesStream(profileId: number, backendOrigin: string) {
  const response = await fetch(`${backendOrigin.replace(/\/$/, "")}/api/resources/generate-stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profile_id: profileId }),
  });
  if (!response.ok || !response.body) {
    throw new Error(`资源生成失败：${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let generatedCount = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";

    for (const rawEvent of events) {
      const eventType = rawEvent
        .split("\n")
        .find((line) => line.startsWith("event:"))
        ?.replace("event:", "")
        .trim();
      const payload = rawEvent
        .split("\n")
        .find((line) => line.startsWith("data:"))
        ?.replace("data:", "")
        .trim();
      if (!eventType || !payload) {
        continue;
      }
      const parsed = JSON.parse(payload) as { generated_count?: number };
      if (eventType === "result" && typeof parsed.generated_count === "number") {
        generatedCount = parsed.generated_count;
      }
    }
  }

  return generatedCount;
}

export function DemoShowcasePanel({ profileId, onRefresh }: DemoShowcasePanelProps) {
  const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string> }).env;
  const backendOrigin =
    (typeof import.meta !== "undefined" && viteEnv?.VITE_API_BASE_URL
      ? String(viteEnv.VITE_API_BASE_URL)
      : typeof window !== "undefined"
        ? window.location.origin
        : "") || "";

  const [steps, setSteps] = useState<DemoStep[]>(INITIAL_STEPS);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateStep = useCallback((key: string, patch: Partial<DemoStep>) => {
    setSteps((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }, []);

  async function handleStartDemo() {
    if (!profileId || running) {
      return;
    }

    setRunning(true);
    setError(null);
    setSteps(INITIAL_STEPS.map((item) => ({ ...item, status: "pending", note: undefined })));

    try {
      updateStep("workflow", { status: "running", note: "正在启动五类智能体协同链路..." });
      const task = await api.startAgentWorkflowTask(profileId);
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem("demo-workflow-task-id", task.task_id);
        window.dispatchEvent(new Event("demo-task-updated"));
      }
      const finished = await waitForWorkflow(task.task_id);
      updateStep("workflow", {
        status: "completed",
        note: `已完成 ${finished.steps.filter((item) => item.status === "completed").length} 个步骤`,
      });

      updateStep("resources", { status: "running", note: "正在流式生成讲练测资源包..." });
      const generatedCount = await generateResourcesStream(profileId, backendOrigin);
      updateStep("resources", {
        status: "completed",
        note: `已更新 ${generatedCount} 项学习资源`,
      });

      updateStep("ready", { status: "completed", note: "可前往资源中心、智能助手与学习评估继续演示。" });
      onRefresh?.();
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "演示流程执行失败";
      setError(message);
      setSteps((current) => {
        const runningIndex = current.findIndex((item) => item.status === "running");
        if (runningIndex === -1) {
          return current;
        }
        return current.map((item, index) =>
          index === runningIndex ? { ...item, status: "failed", note: message } : item
        );
      });
    } finally {
      setRunning(false);
    }
  }

  if (!profileId) {
    return null;
  }

  const completedCount = steps.filter((item) => item.status === "completed").length;

  return (
    <div className="rounded-[2rem] border border-indigo-100 bg-gradient-to-br from-indigo-50/80 via-white to-emerald-50/60 p-6 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-sm  tracking-[0.25em] text-indigo-600">答辩演示</p>
          <h3 className="mt-2 text-2xl font-semibold text-slate-900">一键跑通多智能体学习闭环</h3>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            自动执行「工作流协同 → 资源生成」两步，适合赛题答辩现场快速展示系统能力。
          </p>
        </div>
        <button
          className="shrink-0 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-300"
          disabled={running}
          onClick={() => void handleStartDemo()}
          type="button"
        >
          {running ? "演示进行中..." : "开始一键演示"}
        </button>
      </div>

      <div className="mt-5 h-2 rounded-full bg-white/80">
        <div
          className="h-2 rounded-full bg-indigo-500 transition-all"
          style={{ width: `${Math.max((completedCount / steps.length) * 100, running ? 8 : 0)}%` }}
        />
      </div>

      <div className="mt-5 space-y-3">
        {steps.map((step, index) => (
          <div
            key={step.key}
            className={`flex items-start gap-3 rounded-2xl border px-4 py-3 ${
              step.status === "completed"
                ? "border-emerald-100 bg-white/90"
                : step.status === "running"
                  ? "border-indigo-200 bg-white"
                  : step.status === "failed"
                    ? "border-rose-100 bg-rose-50/60"
                    : "border-slate-100 bg-white/70"
            }`}
          >
            <span
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                step.status === "completed"
                  ? "bg-emerald-500 text-white"
                  : step.status === "running"
                    ? "bg-indigo-600 text-white"
                    : step.status === "failed"
                      ? "bg-rose-500 text-white"
                      : "bg-slate-100 text-slate-600"
              }`}
            >
              {step.status === "completed" ? "✓" : index + 1}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900">{step.label}</p>
              {step.note ? <p className="mt-1 text-xs text-slate-600">{step.note}</p> : null}
            </div>
          </div>
        ))}
      </div>

      {error ? <p className="mt-4 text-sm text-rose-700">{error}</p> : null}

      {completedCount === steps.length ? (
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            className="rounded-2xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500"
            to="/resources"
          >
            查看资源
          </Link>
          <Link
            className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 transition hover:border-emerald-300"
            to="/agents"
          >
            智能助手
          </Link>
          <Link
            className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 transition hover:border-emerald-300"
            to="/evaluation"
          >
            学习评估
          </Link>
        </div>
      ) : null}
    </div>
  );
}
