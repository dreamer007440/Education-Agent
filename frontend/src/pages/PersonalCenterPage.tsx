import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { useActiveProfile } from "../activeProfile";
import { api } from "../api";
import { ProfileUpdateTimeline } from "../components/ProfileUpdateTimeline";
import { StatusPanel } from "../components/StatusPanel";
import { TeacherFeedbackPanel } from "../components/TeacherFeedbackPanel";
import { localizeEnglishText } from "../localization";
import type { AssessmentBatch, InterventionTask, ProfileUpdateTimelineItem } from "../types";

type PersonalCenterPageProps = {
  onFeedbackRead?: () => void;
};

function parseKnowledgePoints(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item)).filter(Boolean);
    }
  } catch {
    // 兼容历史普通文本。
  }
  return value
    .split(/[,，;；\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatDateTime(value?: string | null) {
  if (!value) return "暂无截止时间";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function statusLabel(status: string) {
  if (status === "issued") return "待确认";
  if (status === "student_confirmed") return "已确认";
  if (status === "in_progress") return "执行中";
  if (status === "completed") return "已完成";
  return localizeEnglishText(status || "待处理");
}

function priorityTone(priority: string) {
  if (priority === "high") return "bg-rose-50 text-rose-700";
  if (priority === "low") return "bg-slate-100 text-slate-600";
  return "bg-amber-50 text-amber-700";
}

function parseInterventionKnowledgePoints(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.map((item) => localizeEnglishText(String(item)).trim()).filter(Boolean);
    }
  } catch {
    // 兼容历史普通文本
  }

  return value
    .split(/[,，、;；\n]/)
    .map((item) => localizeEnglishText(item).trim())
    .filter(Boolean);
}

function formatInterventionKnowledgePoints(value: string) {
  const points = parseInterventionKnowledgePoints(value);
  return points.length > 0 ? points.join("、") : "暂无目标知识点";
}

function priorityLabel(priority: string) {
  if (priority === "high") return "高优先级";
  if (priority === "low") return "低优先级";
  return "中优先级";
}

export function PersonalCenterPage({ onFeedbackRead }: PersonalCenterPageProps) {
  const { activeProfileId } = useActiveProfile();
  const [interventions, setInterventions] = useState<InterventionTask[]>([]);
  const [assessmentBatches, setAssessmentBatches] = useState<AssessmentBatch[]>([]);
  const [updateTimeline, setUpdateTimeline] = useState<ProfileUpdateTimelineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      if (activeProfileId == null) {
        setInterventions([]);
        setAssessmentBatches([]);
        setUpdateTimeline([]);
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const [interventionData, assessmentData, timelineData] = await Promise.all([
          api.listInterventions(activeProfileId),
          api.listAssessmentBatches(activeProfileId),
          api.getProfileUpdateTimeline(activeProfileId),
        ]);
        setInterventions(interventionData);
        setAssessmentBatches(assessmentData);
        setUpdateTimeline(timelineData.timeline);
        setError(null);
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : "个人中心加载失败，请稍后重试。");
      } finally {
        setLoading(false);
      }
    }

    void loadData();
  }, [activeProfileId]);

  const activeInterventions = useMemo(
    () => interventions.filter((item) => item.status !== "completed"),
    [interventions]
  );

  const pendingAssessments = useMemo(
    () => assessmentBatches.filter((item) => item.status !== "completed"),
    [assessmentBatches]
  );

  async function handleInterventionStatus(task: InterventionTask, status: "student_confirmed" | "in_progress" | "completed") {
    const updated = await api.updateInterventionStatus(task.id, {
      status,
      student_feedback:
        status === "student_confirmed"
          ? "学生已确认收到教师干预任务。"
          : status === "in_progress"
            ? "学生已开始执行补救任务。"
            : "学生已完成补救任务，申请复测。",
      post_score: status === "completed" ? task.post_score : undefined,
    });
    setInterventions((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    if (status === "completed" && activeProfileId != null) {
      const batch = await api.createAssessmentBatch({
        profile_id: activeProfileId,
        batch_type: "delayed",
        stage: 1,
        knowledge_points: parseKnowledgePoints(task.target_knowledge_points),
        question_count: 5,
      });
      setAssessmentBatches((current) => [batch, ...current]);
    }
  }

  return (
    <section className="space-y-6">
      <StatusPanel title="个人中心" loading={loading} error={error} />

      <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
        <p className="text-sm tracking-[0.25em] text-emerald-600">个人中心</p>
        <h2 className="mt-2 text-2xl font-semibold text-slate-900">通知、任务与学习回执</h2>
        <p className="mt-2 text-sm text-slate-500">
          集中接收教师提醒、管理员通知、干预任务和复测入口，首页只保留学习概览。
        </p>
      </div>

      {activeProfileId == null ? (
        <div className="rounded-2xl border border-amber-100 bg-amber-50 px-5 py-4 text-sm text-amber-800">
          请先创建或选择学生画像，再查看个人中心。
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">待处理任务</p>
              <p className="mt-2 text-3xl font-semibold text-slate-900">{activeInterventions.length}</p>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">待完成复测</p>
              <p className="mt-2 text-3xl font-semibold text-slate-900">{pendingAssessments.length}</p>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">画像更新</p>
              <p className="mt-2 text-3xl font-semibold text-slate-900">{updateTimeline.length}</p>
            </div>
          </div>

          <TeacherFeedbackPanel profileId={activeProfileId} onRead={onFeedbackRead} />

          <section className="rounded-2xl border border-amber-100 bg-amber-50/70 p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium tracking-widest text-amber-700">教师干预任务</p>
                <h3 className="mt-1 text-lg font-semibold text-slate-900">确认、执行、完成与复测闭环</h3>
              </div>
              <span className="rounded-full bg-white px-3 py-1 text-xs text-amber-700">
                待处理 {activeInterventions.length} 项
              </span>
            </div>
            <div className="mt-4 space-y-3">
              {activeInterventions.map((task) => (
                <div key={task.id} className="rounded-2xl bg-white p-4 text-sm shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="max-w-3xl">
                      <div className="flex flex-wrap gap-2">
                        <span className={`rounded-full px-3 py-1 text-xs ${priorityTone(task.priority)}`}>{priorityLabel(task.priority)}</span>
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">{statusLabel(task.status)}</span>
                        <span className="rounded-full bg-white px-3 py-1 text-xs text-slate-500">截止：{formatDateTime(task.due_at)}</span>
                      </div>
                      <p className="mt-3 font-medium text-slate-900">教师给你下发了一项干预任务</p>
                      <p className="mt-1 text-slate-600">为什么需要做：{localizeEnglishText(task.trigger_reason || "教师根据近期学习表现发起")}</p>
                      <p className="mt-1 text-slate-600">本次要补强：{formatInterventionKnowledgePoints(task.target_knowledge_points)}</p>
                      <p className="mt-1 text-slate-500">教师说明：{localizeEnglishText(task.teacher_note || "请按任务要求完成补强练习，并在完成后发起复测。")}</p>
                      {task.improvement != null ? (
                        <p className="mt-1 text-emerald-700">干预后增益：{task.improvement} 分</p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {task.status === "issued" ? (
                        <button className="rounded-full bg-amber-600 px-3 py-1.5 text-xs text-white" onClick={() => void handleInterventionStatus(task, "student_confirmed")} type="button">
                          确认收到
                        </button>
                      ) : null}
                      {task.status === "student_confirmed" ? (
                        <button className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs text-white" onClick={() => void handleInterventionStatus(task, "in_progress")} type="button">
                          开始执行
                        </button>
                      ) : null}
                      {task.status === "in_progress" ? (
                        <button className="rounded-full bg-slate-900 px-3 py-1.5 text-xs text-white" onClick={() => void handleInterventionStatus(task, "completed")} type="button">
                          完成并生成复测
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
              {activeInterventions.length === 0 ? (
                <div className="rounded-2xl bg-white p-4 text-sm text-slate-500">暂无待处理教师干预任务。</div>
              ) : null}
            </div>
          </section>

          <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium tracking-widest text-emerald-700">测评任务</p>
                <h3 className="mt-1 text-lg font-semibold text-slate-900">待完成复测与阶段测</h3>
              </div>
              <Link className="rounded-full bg-emerald-600 px-4 py-2 text-sm text-white" to="/assessments">
                进入测评中心
              </Link>
            </div>
            <div className="mt-4 space-y-3">
              {pendingAssessments.slice(0, 5).map((batch) => (
                <div key={batch.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm">
                  <span className="font-medium text-slate-900">{batch.batch_type} · 第 {batch.stage} 阶段</span>
                  <span className="text-slate-500">{statusLabel(batch.status)}</span>
                </div>
              ))}
              {pendingAssessments.length === 0 ? (
                <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">暂无待完成测评任务。</div>
              ) : null}
            </div>
          </section>

          {updateTimeline.length > 0 ? (
            <div className="rounded-2xl border border-emerald-100 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium tracking-widest text-emerald-600">画像更新</p>
                  <h3 className="mt-1 text-lg font-semibold text-slate-900">最近画像更新</h3>
                </div>
                <Link className="text-sm font-medium text-emerald-700 hover:text-emerald-600" to="/profile">
                  查看画像 →
                </Link>
              </div>
              <div className="mt-4">
                <ProfileUpdateTimeline items={updateTimeline} maxItems={5} />
              </div>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
