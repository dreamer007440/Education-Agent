import { Link } from "react-router-dom";

import { trackLearningBehavior } from "../behaviorTracking";
import { buildTodayTasks, countStageCompletion, statusLabel, statusTone, type TodayTask } from "../resourceProgress";
import { localizeEnglishText } from "../localization";
import type { LearningBehavior, LearningResource } from "../types";

type TodayTasksPanelProps = {
  profileId: number | null | undefined;
  stage: number;
  resources: LearningResource[];
  behaviors?: LearningBehavior[];
};

function taskIcon(kind: TodayTask["kind"]) {
  if (kind === "lesson") return "📖";
  if (kind === "practice") return "✏️";
  return "🎯";
}

export function TodayTasksPanel({ profileId, stage, resources, behaviors = [] }: TodayTasksPanelProps) {
  const tasks = buildTodayTasks(profileId, stage, resources, behaviors);
  const completion = countStageCompletion(profileId, stage, resources, behaviors);

  if (tasks.length === 0) {
    return null;
  }

  const completedTasks = tasks.filter((item) => item.status === "completed").length;

  return (
    <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-sm tracking-[0.25em] text-emerald-600">今日任务</p>
          <h3 className="mt-2 text-2xl font-semibold text-slate-900">第 {stage} 阶段 · 建议完成这 {tasks.length} 件事</h3>
          <p className="mt-2 text-sm text-slate-600">按顺序完成，系统会记录学习行为并更新评估与路径。</p>
        </div>
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 px-4 py-3 text-sm text-slate-700">
          <p className="text-xs tracking-[0.2em] text-emerald-600">今日进度</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">
            {completedTasks}/{tasks.length} 项任务
          </p>
          <p className="mt-1 text-xs text-slate-500">阶段资源完成 {completion.completed}/{completion.total}</p>
        </div>
      </div>

      <div className="mt-5 h-2 rounded-full bg-slate-100">
        <div
          className="h-2 rounded-full bg-emerald-500 transition-all"
          style={{ width: `${Math.max((completedTasks / tasks.length) * 100, 6)}%` }}
        />
      </div>

      <div className="mt-5 space-y-3">
        {tasks.map((task, index) => (
          <div
            key={task.id}
            className="flex flex-col gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-4 md:flex-row md:items-center md:justify-between"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-lg shadow-sm">
                {taskIcon(task.kind)}
              </span>
              <div>
                <p className="text-xs text-slate-500">任务 {index + 1}</p>
                <p className="mt-1 font-medium text-slate-900">{task.title}</p>
                <p className="mt-1 text-sm text-slate-600">{localizeEnglishText(task.description)}</p>
                <p className="mt-2 text-xs text-slate-500">预计 {task.estimatedMinutes} 分钟</p>
              </div>
            </div>
            <div className="flex items-center gap-3 md:shrink-0">
              <span className={`rounded-full border px-3 py-1 text-xs ${statusTone(task.status)}`}>
                {statusLabel(task.status)}
              </span>
              <Link
                className="rounded-2xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500"
                to={task.href}
                onClick={() => {
                  if (profileId && task.resourceId) {
                    trackLearningBehavior({
                      profileId,
                      eventType: "resource_open",
                      stage,
                      note: `resource_id:${task.resourceId}`,
                    });
                  }
                }}
              >
                {task.status === "completed" ? "查看" : "去做"}
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
