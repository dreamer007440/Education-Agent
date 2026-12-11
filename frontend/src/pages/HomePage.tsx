import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { useActiveProfile } from "../activeProfile";
import { api } from "../api";
import { onCycleUpdate, trackLearningBehavior } from "../behaviorTracking";
import { useDemoMode } from "../demoMode";
import { DemoShowcasePanel } from "../components/DemoShowcasePanel";
import { FirstLearnGuide } from "../components/FirstLearnGuide";
import { StatusPanel } from "../components/StatusPanel";
import { localizeEnglishText } from "../localization";
import { buildTodayTasks, countStageCompletion, mergeProgressFromBehaviors, statusLabel, statusTone, type TodayTask } from "../resourceProgress";
import type { EvaluationReport, InterventionTask, LearningBehavior, LearningPath, LearningResource, Profile } from "../types";

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 6) return "夜深了";
  if (hour < 12) return "早上好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

function parseKnowledgePoints(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item)).filter(Boolean);
    }
  } catch {
    // 兼容旧数据中的普通文本。
  }
  return value
    .split(/[，、,;\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function taskIcon(kind: TodayTask["kind"]) {
  if (kind === "lesson") return "📖";
  if (kind === "practice") return "✏️";
  return "🎯";
}

type HomePageProps = {
  onFeedbackRead?: () => void;
};

export function HomePage({ onFeedbackRead }: HomePageProps) {
  const { enabled: demoModeEnabled } = useDemoMode();
  const { activeProfileId, setActiveProfileId } = useActiveProfile();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [paths, setPaths] = useState<LearningPath[]>([]);
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [report, setReport] = useState<EvaluationReport | null>(null);
  const [behaviors, setBehaviors] = useState<LearningBehavior[]>([]);
  const [interventions, setInterventions] = useState<InterventionTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const profileData = await api.listProfiles();
        setProfiles(profileData);

        const resolvedProfileId = activeProfileId ?? profileData[profileData.length - 1]?.id ?? null;
        if (resolvedProfileId != null && activeProfileId == null) {
          setActiveProfileId(resolvedProfileId);
        }

        if (resolvedProfileId == null) {
          setPaths([]);
          setResources([]);
          setReport(null);
          setError(null);
          return;
        }

        const [pathData, resourceData, evaluationData, behaviorData, interventionData] = await Promise.all([
          api.listLearningPaths(resolvedProfileId),
          api.listResources(resolvedProfileId),
          api.getEvaluationReport(resolvedProfileId),
          api.listLearningBehaviors(resolvedProfileId),
          api.listInterventions(resolvedProfileId),
        ]);
        mergeProgressFromBehaviors(resolvedProfileId, behaviorData);
        setPaths(pathData);
        setResources(resourceData);
        setReport(evaluationData);
        setBehaviors(behaviorData);
        setInterventions(interventionData);
        setError(null);
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : "学习首页加载失败，请稍后重试。");
      } finally {
        setLoading(false);
      }
    }

    void loadData();
  }, [activeProfileId, refreshNonce, setActiveProfileId]);

  useEffect(() => {
    return onCycleUpdate(() => {
      setRefreshNonce((value) => value + 1);
    });
  }, []);

  const activeProfile = useMemo(() => {
    if (profiles.length === 0) return null;
    if (activeProfileId == null) return profiles[profiles.length - 1];
    return profiles.find((item) => item.id === activeProfileId) ?? profiles[profiles.length - 1];
  }, [activeProfileId, profiles]);

  const activePath = useMemo(() => {
    if (!activeProfile) return null;
    return paths.filter((item) => item.profile_id === activeProfile.id).slice(-1)[0] ?? null;
  }, [activeProfile, paths]);

  const allStages = useMemo(() => {
    if (!activePath) return [];
    if (activePath.stages.length > 0) return activePath.stages;
    try {
      return JSON.parse(activePath.stages_json) as LearningPath["stages"];
    } catch {
      return [];
    }
  }, [activePath]);

  const stageCompletion = useMemo(() => {
    if (!activePath) {
      return { completed: 0, total: 0, percent: 0 };
    }
    return countStageCompletion(activeProfileId, activePath.current_stage, resources, behaviors);
  }, [activePath, activeProfileId, behaviors, resources]);

  const stageProgress = useMemo(() => {
    if (stageCompletion.total > 0) {
      return stageCompletion.percent;
    }
    if (!activePath || activePath.total_stages <= 0) return 0;
    return Math.min(100, Math.round((activePath.current_stage / activePath.total_stages) * 100));
  }, [activePath, stageCompletion]);

  const remainingMinutes = useMemo(() => {
    if (!activePath) return 0;
    return allStages
      .filter((item) => item.stage >= activePath.current_stage)
      .reduce((sum, item) => sum + item.estimated_minutes, 0);
  }, [activePath, allStages]);

  const dailyActivity = useMemo(() => {
    const days = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    const now = new Date();
    const dayBuckets = new Array(7).fill(0) as number[];
    behaviors.forEach(b => {
      const d = new Date(b.created_at);
      const diff = Math.floor((now.getTime() - d.getTime()) / 86400000);
      if (diff >= 0 && diff < 7) {
        const dayIdx = d.getDay() === 0 ? 6 : d.getDay() - 1;
        dayBuckets[dayIdx] += b.duration_minutes;
      }
    });
    return days.map((label, i) => ({ label, minutes: dayBuckets[i] }));
  }, [behaviors]);

  const totalStudyHours = useMemo(() => {
    const total = behaviors.reduce((sum, b) => sum + b.duration_minutes, 0);
    return Math.round(total / 60 * 10) / 10;
  }, [behaviors]);

  const studyStreak = useMemo(() => {
    if (behaviors.length === 0) return 0;
    const dateSet = new Set(behaviors.map(b => new Date(b.created_at).toDateString()));
    let streak = 0;
    const today = new Date();
    for (let i = 0; i < 365; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      if (dateSet.has(d.toDateString())) {
        streak++;
      } else {
        break;
      }
    }
    return streak;
  }, [behaviors]);

  const weeklyActivePercent = useMemo(() => {
    const activeDays = dailyActivity.filter(d => d.minutes > 0).length;
    return Math.round((activeDays / 7) * 100);
  }, [dailyActivity]);

  const todayTasks = useMemo(() => {
    if (!activePath) return [];
    return buildTodayTasks(activeProfileId, activePath.current_stage, resources, behaviors);
  }, [activePath, activeProfileId, resources, behaviors]);

  const activeInterventions = useMemo(
    () => interventions.filter((item) => item.status !== "completed").slice(0, 3),
    [interventions]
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
      await api.createAssessmentBatch({
        profile_id: activeProfileId,
        batch_type: "delayed",
        stage: activePath?.current_stage ?? 1,
        knowledge_points: parseKnowledgePoints(task.target_knowledge_points),
        question_count: 5,
      });
    }
  }

  return (
    <section className="space-y-6">
      <StatusPanel title="学习首页" loading={loading} error={error} />

      {activeProfile && activePath ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-100 bg-white px-5 py-4 shadow-sm">
            <div>
              <p className="text-lg font-semibold text-slate-900">
                {getGreeting()}，{localizeEnglishText(activeProfile.grade || "同学")} 👋
              </p>
              <p className="mt-1 text-sm text-slate-600">
                当前路径 · 第 {activePath.current_stage} 阶段 · 剩余约 {remainingMinutes} 分钟
              </p>
            </div>
            <Link
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-700 transition hover:bg-emerald-100"
              to="/path"
            >
              查看学习路径 →
            </Link>
          </div>

          {/* KPI 五卡 */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              {
                icon: (
                  <svg className="h-5 w-5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                  </svg>
                ),
                label: "学习进度",
                value: `${stageProgress}%`,
                sub: stageCompletion.total > 0 ? `已完成 ${stageCompletion.completed}/${stageCompletion.total}` : "持续学习中",
                trend: stageProgress >= 50,
              },
              {
                icon: (
                  <svg className="h-5 w-5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
                  </svg>
                ),
                label: "学习天数",
                value: `${studyStreak}天`,
                sub: "连续学习",
                trend: studyStreak >= 3,
              },
              {
                icon: (
                  <svg className="h-5 w-5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                ),
                label: "累计学时",
                value: `${totalStudyHours}h`,
                sub: `本周投入 ${activeProfile.weekly_hours}h 目标`,
                trend: totalStudyHours > 0,
              },
              {
                icon: (
                  <svg className="h-5 w-5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                ),
                label: "已完成",
                value: `${stageCompletion.completed}项`,
                sub: `共 ${stageCompletion.total} 项资源`,
                trend: stageCompletion.completed > 0,
              },
              {
                icon: (
                  <svg className="h-5 w-5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                  </svg>
                ),
                label: "本周活跃",
                value: `${weeklyActivePercent}%`,
                sub: `${dailyActivity.filter(d => d.minutes > 0).length}/7 天活跃`,
                trend: weeklyActivePercent >= 50,
              },
            ].map((card) => (
              <div key={card.label} className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-5 shadow-sm">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100">
                    {card.icon}
                  </div>
                  <p className="text-xs font-medium text-emerald-700">{card.label}</p>
                </div>
                <p className="mt-3 text-2xl font-bold tabular-nums text-slate-900">{card.value}</p>
                <p className={`mt-1 text-xs ${card.trend ? "text-emerald-600" : "text-slate-500"}`}>
                  {card.trend ? "↗ " : ""}{card.sub}
                </p>
              </div>
            ))}
          </section>

          {/* 中部双栏 */}
          <section className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
            {/* 左侧：阶段完成分布 */}
            <div className="rounded-2xl border border-emerald-100 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">阶段完成分布</h3>
                <span className="rounded-lg bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">按阶段</span>
              </div>
              <div className="mt-6 flex items-center gap-8">
                <div className="relative flex-shrink-0">
                  <svg viewBox="0 0 120 120" width="180" height="180">
                    {(() => {
                      const total = Math.max(activePath.total_stages, 1);
                      const completed = activePath.current_stage - 1;
                      const current = 1;
                      const remaining = total - completed - current;
                      const slices = [completed / total, current / total, remaining / total];
                      const colors = ["#10b981", "#059669", "#d1fae5"];
                      let offset = 0;
                      return slices.map((s, i) => {
                        const dash = s * 283;
                        const gap = 283 - dash;
                        const el = (
                          <circle key={i} cx="60" cy="60" r="45" fill="none" stroke={colors[i]} strokeWidth="16"
                            strokeDasharray={`${dash} ${gap}`} strokeDashoffset={-offset}
                            strokeLinecap="round" transform="rotate(-90 60 60)" />
                        );
                        offset += dash;
                        return el;
                      });
                    })()}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <p className="text-3xl font-bold text-slate-900">{activePath.current_stage}</p>
                    <p className="text-xs text-slate-500">当前阶段</p>
                  </div>
                </div>
                <div className="flex-1 space-y-4">
                  {[
                    { label: "已完成阶段", count: activePath.current_stage - 1, color: "bg-emerald-500" },
                    { label: "当前进行中", count: 1, color: "bg-emerald-600" },
                    { label: "待开始阶段", count: Math.max(activePath.total_stages - activePath.current_stage, 0), color: "bg-emerald-100" },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2.5">
                        <span className={`inline-block h-3 w-3 rounded-full ${item.color}`} />
                        <span className="text-slate-600">{item.label}</span>
                      </div>
                      <span className="font-semibold text-slate-900">{item.count}</span>
                    </div>
                  ))}
                  <div className="mt-2 border-t border-emerald-100 pt-3">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-slate-500">总进度</span>
                      <span className="font-semibold text-emerald-700">{stageProgress}%</span>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-emerald-100">
                      <div className="h-2 rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.max(stageProgress, 4)}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 右侧：今日日程 */}
            <div className="rounded-2xl border border-emerald-100 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium tracking-widest text-emerald-700">今日日程</p>
                  <h3 className="mt-1 text-lg font-semibold text-slate-900">
                    第 {activePath.current_stage} 阶段 · 建议完成这 {todayTasks.length} 件事
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">按顺序完成，系统会记录学习行为并更新评估与路径。</p>
                </div>
                <div className="rounded-xl bg-emerald-50 px-3 py-2 text-right text-xs text-emerald-700">
                  <p>今日进度</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900">
                    {todayTasks.filter((item) => item.status === "completed").length}/{todayTasks.length} 项
                  </p>
                </div>
              </div>

              <div className="mt-4 h-2 rounded-full bg-slate-100">
                <div
                  className="h-2 rounded-full bg-emerald-500 transition-all"
                  style={{
                    width: `${todayTasks.length > 0 ? Math.max((todayTasks.filter((item) => item.status === "completed").length / todayTasks.length) * 100, 6) : 0}%`,
                  }}
                />
              </div>

              <div className="mt-4 space-y-3">
                {todayTasks.length > 0 ? (
                  todayTasks.map((task, index) => (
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
                          onClick={() => {
                            if (activeProfileId && task.resourceId) {
                              trackLearningBehavior({
                                profileId: activeProfileId,
                                eventType: "resource_open",
                                stage: activePath.current_stage,
                                note: `resource_id:${task.resourceId}`,
                              });
                            }
                          }}
                          to={task.href}
                        >
                          {task.status === "completed" ? "查看" : "去做"}
                        </Link>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="flex flex-col items-center justify-center py-8 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50">
                      <svg className="h-6 w-6 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <p className="mt-3 text-sm text-slate-500">暂无今日任务</p>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* 学习活跃趋势 - 真实数据 */}
          <section className="rounded-2xl border border-emerald-100 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">学习活跃趋势</h3>
              <span className="rounded-lg bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">近七日</span>
            </div>
            <div className="mt-5 flex items-end gap-3" style={{ minHeight: 140 }}>
              {(() => {
                const maxMin = Math.max(...dailyActivity.map(d => d.minutes), 1);
                return dailyActivity.map((day) => {
                  const heightPercent = (day.minutes / maxMin) * 100;
                  return (
                    <div key={day.label} className="flex flex-1 flex-col items-center gap-2">
                      <span className="text-xs font-medium text-slate-700">{day.minutes}m</span>
                      <div className="w-full max-w-[40px] rounded-lg bg-emerald-50" style={{ height: 100 }}>
                        <div
                          className="rounded-lg bg-emerald-500 transition-all"
                          style={{ height: `${Math.max(heightPercent, 4)}%`, marginTop: `${100 - Math.max(heightPercent, 4)}%` }}
                        />
                      </div>
                      <span className="text-xs text-slate-500">{day.label}</span>
                    </div>
                  );
                });
              })()}
            </div>
          </section>

          <FirstLearnGuide hasPath={Boolean(activePath)} hasResources={resources.length > 0} />

          {demoModeEnabled ? (
            <DemoShowcasePanel profileId={activeProfileId} onRefresh={() => setRefreshNonce((value) => value + 1)} />
          ) : null}
        </>
      ) : (
        <div className="rounded-2xl border border-emerald-100 bg-white p-8 shadow-sm">
          <p className="text-slate-600">还没有可用的学生画像，请先完成建档后再查看学习首页。</p>
          <Link
            className="mt-5 inline-flex items-center justify-center rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-700"
            to="/profile"
          >
            去创建画像
          </Link>
        </div>
      )}
    </section>
  );
}
