import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { useActiveProfile } from "../activeProfile";
import { api } from "../api";
import { onCycleUpdate } from "../behaviorTracking";
import { EmptyState } from "../components/EmptyState";
import { StatusPanel } from "../components/StatusPanel";
import { useI18n } from "../i18n";
import { localizeEnglishText } from "../localization";
import { getResourceTypeLabel } from "../resourceTypeLabels";
import { countStageCompletion, getStageCompletionMap, mergeProgressFromBehaviors } from "../resourceProgress";
import type { LearningBehavior, LearningPath, LearningResource, LearningStage } from "../types";

function parseWeeklyPlan(raw: string) {
  try {
    return JSON.parse(raw) as Array<{ day: number; focus: string; minutes: number; task: string }>;
  } catch {
    return [];
  }
}

function localizePathStatus(status: string) {
  const normalized = status.toLowerCase();
  if (normalized.includes("completed")) return "已完成";
  if (normalized.includes("running") || normalized.includes("active")) return "进行中";
  if (normalized.includes("paused")) return "已暂停";
  return localizeEnglishText(status || "进行中");
}

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hours}h${mins}m` : `${hours}h`;
}

function parseResourceMeta(metaJson: string) {
  try {
    const parsed = JSON.parse(metaJson) as {
      recommendation_reasons?: string[];
      matched_profile_signals?: string[];
      resource_role_in_loop?: string;
      stage_alignment?: { stage?: number; focus?: string; objective?: string };
    };
    return {
      recommendationReasons: Array.isArray(parsed.recommendation_reasons) ? parsed.recommendation_reasons : [],
      matchedProfileSignals: Array.isArray(parsed.matched_profile_signals) ? parsed.matched_profile_signals : [],
      resourceRoleInLoop: parsed.resource_role_in_loop ?? "",
      stageAlignment: parsed.stage_alignment ?? null,
    };
  } catch {
    return {
      recommendationReasons: [] as string[],
      matchedProfileSignals: [] as string[],
      resourceRoleInLoop: "",
      stageAlignment: null as { stage?: number; focus?: string; objective?: string } | null,
    };
  }
}

export function LearningPathPage() {
  const { t } = useI18n();
  const { activeProfileId, setActiveProfileId } = useActiveProfile();
  const [paths, setPaths] = useState<LearningPath[]>([]);
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [behaviors, setBehaviors] = useState<LearningBehavior[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [pathAdjustNotice, setPathAdjustNotice] = useState<string | null>(null);
  const [showAdjustHistory, setShowAdjustHistory] = useState(false);
  const [selectedPlanIndex, setSelectedPlanIndex] = useState(0);
  const [pathAdjustDetails, setPathAdjustDetails] = useState<{
    before: LearningPath | null;
    after: LearningPath | null;
    reason: string;
    recommendations: string[];
  } | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const profileData = await api.listProfiles();
        const resolvedProfileId = activeProfileId ?? profileData[profileData.length - 1]?.id ?? null;

        if (resolvedProfileId != null && activeProfileId == null) {
          setActiveProfileId(resolvedProfileId);
        }

        if (resolvedProfileId == null) {
          setPaths([]);
          setResources([]);
          setError(null);
          return;
        }

        const pathData = await api.listLearningPaths(resolvedProfileId);
        const latestPathData =
          pathData
            .filter((item) => item.profile_id === resolvedProfileId)
            .sort((a, b) => b.path_version - a.path_version || b.id - a.id)[0] ?? null;
        const [resourceData, behaviorData] = await Promise.all([
          api.listRecommendedResources(resolvedProfileId, latestPathData?.current_stage),
          api.listLearningBehaviors(resolvedProfileId),
        ]);

        mergeProgressFromBehaviors(resolvedProfileId, behaviorData);
        setPaths(pathData);
        setResources(resourceData);
        setBehaviors(behaviorData);
        setError(null);
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : "学习路径加载失败，请稍后重试。");
      } finally {
        setLoading(false);
      }
    }

    void loadData();
  }, [activeProfileId, refreshNonce, setActiveProfileId]);

  useEffect(() => {
    return onCycleUpdate((event) => {
      const result = event.detail;
      if (result.path_update) {
        setPathAdjustNotice(
          localizeEnglishText(result.path_update.adjust_reason || "学习路径已根据最近表现自动调整。")
        );
      }
      setRefreshNonce((value) => value + 1);
    });
  }, []);

  const latestPath = useMemo(() => {
    if (activeProfileId == null) return null;
    return paths
      .filter((item) => item.profile_id === activeProfileId)
      .sort((a, b) => (b.path_version - a.path_version) || (b.id - a.id))[0] ?? null;
  }, [activeProfileId, paths]);

  const pathHistory = useMemo(() => {
    if (activeProfileId == null) return [];
    return paths
      .filter((item) => item.profile_id === activeProfileId)
      .sort((a, b) => (b.path_version - a.path_version) || (b.id - a.id));
  }, [activeProfileId, paths]);

  const stages: LearningStage[] = useMemo(() => {
    if (!latestPath) return [];
    if (latestPath.stages.length > 0) return latestPath.stages;
    try {
      return JSON.parse(latestPath.stages_json) as LearningStage[];
    } catch {
      return [];
    }
  }, [latestPath]);

  const weeklyPlan = useMemo(() => {
    return latestPath ? parseWeeklyPlan(latestPath.weekly_plan_json) : [];
  }, [latestPath]);

  const selectedPlan = weeklyPlan[selectedPlanIndex] ?? weeklyPlan[0] ?? null;

  const currentStage = useMemo(() => {
    if (!latestPath) return null;
    return stages.find((item) => item.stage === latestPath.current_stage) ?? stages[0] ?? null;
  }, [latestPath, stages]);

  const currentStageResources = useMemo(() => {
    if (!latestPath) return [];
    return resources;
  }, [latestPath, resources]);

  const stageCompletionMap = useMemo(() => {
    return getStageCompletionMap(activeProfileId, resources, behaviors);
  }, [activeProfileId, behaviors, resources]);

  const currentStageCompletion = useMemo(() => {
    if (!latestPath) {
      return { completed: 0, total: 0, percent: 0 };
    }
    return countStageCompletion(activeProfileId, latestPath.current_stage, resources, behaviors);
  }, [activeProfileId, behaviors, latestPath, resources]);

  const remainingMinutes = useMemo(() => {
    if (!latestPath) return 0;
    return stages
      .filter((item) => item.stage >= latestPath.current_stage)
      .reduce((sum, item) => sum + item.estimated_minutes, 0);
  }, [latestPath, stages]);

  const todayIndex = new Date().getDay() || 7;

  return (
    <section className="space-y-6">
      <StatusPanel title="学习路径" loading={loading} error={error} />

      {pathAdjustNotice ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-amber-800">路径已调整</p>
              <p className="mt-1 text-sm text-slate-700">{pathAdjustNotice}</p>
            </div>
            <button
              className="rounded-lg px-3 py-1 text-xs text-amber-700 transition hover:bg-amber-100"
              onClick={() => setPathAdjustNotice(null)}
              type="button"
            >
              关闭
            </button>
          </div>
          
          {pathAdjustDetails && (
            <div className="mt-4 space-y-3 border-t border-amber-200 pt-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-medium text-amber-700">调优前</p>
                  <p className="text-sm text-slate-600">
                    阶段 {pathAdjustDetails.before?.current_stage || 1} / {pathAdjustDetails.before?.total_stages || 1}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-amber-700">调优后</p>
                  <p className="text-sm text-slate-600">
                    阶段 {pathAdjustDetails.after?.current_stage || 1} / {pathAdjustDetails.after?.total_stages || 1}
                  </p>
                </div>
              </div>
              
              <div>
                <p className="text-xs font-medium text-amber-700">调优原因</p>
                <p className="text-sm text-slate-600">{pathAdjustDetails.reason}</p>
              </div>
              
              {pathAdjustDetails.recommendations.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-amber-700">建议措施</p>
                  <ul className="mt-1 space-y-1">
                    {pathAdjustDetails.recommendations.map((rec, index) => (
                      <li key={index} className="text-sm text-slate-600">
                        • {localizeEnglishText(rec)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}

      {latestPath ? (
        <>
          {/* Path Header Card */}
          <div className="rounded-2xl border border-emerald-100 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-6">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-2xl font-bold text-slate-900">
                    {localizeEnglishText(latestPath.title)}
                  </h2>
                  <span className="shrink-0 rounded-full bg-emerald-100 px-3 py-0.5 text-xs font-medium text-emerald-700">
                    路径 v{latestPath.path_version}
                  </span>
                </div>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
                  {localizeEnglishText(latestPath.goal)}
                </p>
                <button
                  className="mt-4 inline-flex items-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-100"
                  onClick={() => setShowAdjustHistory((value) => !value)}
                  type="button"
                >
                  路径调整历史记录
                  <span className="ml-2 text-xs text-emerald-600">
                    {showAdjustHistory ? "收起" : "展开"}
                  </span>
                </button>
              </div>
              <div className="shrink-0 rounded-2xl border border-emerald-100 bg-emerald-50/60 px-5 py-4">
                <div className="grid grid-cols-4 items-center gap-4 text-center">
                  <div className="flex min-w-[4.5rem] flex-col items-center justify-center">
                    <p className="h-8 leading-8 text-2xl font-bold text-emerald-700">{latestPath.current_stage}</p>
                    <p className="mt-1 leading-4 text-xs text-slate-500">当前阶段</p>
                  </div>
                  <div className="flex min-w-[4.5rem] flex-col items-center justify-center">
                    <p className="h-8 leading-8 text-2xl font-bold text-slate-700">{latestPath.total_stages}</p>
                    <p className="mt-1 leading-4 text-xs text-slate-500">总阶段</p>
                  </div>
                  <div className="flex min-w-[4.5rem] flex-col items-center justify-center">
                    <p className="flex h-8 items-center justify-center leading-8 text-lg font-bold text-emerald-600">{localizePathStatus(latestPath.status)}</p>
                    <p className="mt-1 leading-4 text-xs text-slate-500">状态</p>
                  </div>
                  <div className="flex min-w-[4.5rem] flex-col items-center justify-center">
                    <p className="flex h-8 items-center justify-center leading-8 text-lg font-bold text-emerald-700">{formatMinutes(remainingMinutes)}</p>
                    <p className="mt-1 leading-4 text-xs text-slate-500">剩余学时</p>
                  </div>
                </div>
              </div>
            </div>

            {showAdjustHistory ? (
              <div className="mt-5 rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-800">路径调整历史</h3>
                  <span className="text-xs text-slate-500">共 {pathHistory.length} 条记录</span>
                </div>
                <div className="space-y-2">
                  {pathHistory.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-white bg-white px-4 py-3 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                            路径 v{item.path_version}
                          </span>
                          <span className="text-xs text-slate-500">
                            阶段 {item.current_stage} / {item.total_stages}
                          </span>
                        </div>
                        <span className="text-xs font-medium text-slate-500">
                          {localizePathStatus(item.status)}
                        </span>
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600">
                        {localizeEnglishText(
                          item.adjust_reason ||
                            (item.path_version <= 1 ? "初始学习路径生成。" : "根据最近学习表现自动微调路径。")
                        )}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {/* Main Two-Column Layout */}
          <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
            {/* Left Column */}
            <div className="space-y-6">
              {/* Vertical Timeline */}
              <div className="rounded-2xl border border-emerald-100 bg-white p-6 shadow-sm">
                <h3 className="mb-6 text-sm font-semibold tracking-widest text-emerald-700">阶段时间线</h3>
                <div className="relative">
                  {stages.map((stage, idx) => {
                    const isCurrent = latestPath.current_stage === stage.stage;
                    const isDone = latestPath.current_stage > stage.stage;
                    const isFuture = latestPath.current_stage < stage.stage;
                    const completion = stageCompletionMap[stage.stage] ?? { completed: 0, total: 0, percent: 0 };
                    const isLast = idx === stages.length - 1;
                    const stageLabel =
                      completion.total > 0 && completion.percent === 100
                        ? "已完成"
                        : isCurrent
                          ? `进行中 ${completion.percent}%`
                          : isDone
                            ? "已完成"
                            : "未开始";

                    return (
                      <div key={stage.stage} className="relative flex gap-4">
                        {/* Vertical line + Node */}
                        <div className="flex flex-col items-center">
                          {/* Circle Node */}
                          {isDone ? (
                            <div className="relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 border-emerald-500 bg-emerald-500 text-white shadow-sm">
                              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                              </svg>
                            </div>
                          ) : isCurrent ? (
                            <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-full border-[3px] border-emerald-600 bg-white shadow-md">
                              <span className="text-sm font-bold text-emerald-700">{stage.stage}</span>
                              <span className="absolute inset-0 animate-ping rounded-full border-2 border-emerald-400 opacity-30" />
                            </div>
                          ) : (
                            <div className="relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 border-slate-200 bg-slate-50 text-slate-400">
                              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                              </svg>
                            </div>
                          )}
                          {/* Connecting Line */}
                          {!isLast && (
                            <div
                              className={`w-0.5 flex-1 min-h-[2rem] ${
                                isDone
                                  ? "bg-emerald-400"
                                  : isCurrent
                                    ? "bg-gradient-to-b from-emerald-400 to-slate-200"
                                    : "border-l-2 border-dashed border-slate-200 bg-transparent"
                              }`}
                            />
                          )}
                        </div>

                        {/* Stage Content */}
                        <div className={`flex-1 pb-8 ${isLast ? "pb-0" : ""}`}>
                          <Link
                            to={isFuture ? "#" : `/resources?stage=${stage.stage}&status=incomplete`}
                            className={`block rounded-2xl border p-4 transition ${
                              isCurrent
                                ? "border-emerald-200 bg-emerald-50/50 shadow-sm"
                                : isDone
                                  ? "border-emerald-100 bg-white hover:border-emerald-200 hover:shadow-sm"
                                  : "cursor-default border-slate-100 bg-slate-50/50 opacity-70"
                            }`}
                            onClick={isFuture ? (e) => e.preventDefault() : undefined}
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900">
                                  第 {stage.stage} 阶段 · {localizeEnglishText(stage.title)}
                                </p>
                                <p className={`mt-1 text-xs font-medium ${
                                  isDone || completion.percent === 100
                                    ? "text-emerald-600"
                                    : isCurrent
                                      ? "text-emerald-700"
                                      : "text-slate-400"
                                }`}>
                                  {stageLabel}
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-xs text-slate-600 shadow-sm">
                                  {formatMinutes(stage.estimated_minutes)}
                                </span>
                                {completion.total > 0 && (
                                  <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-xs text-slate-600 shadow-sm">
                                    {completion.completed}/{completion.total}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Expanded current stage details */}
                            {isCurrent && currentStage && (
                              <div className="mt-4 space-y-3 border-t border-emerald-100 pt-4">
                                <p className="text-sm text-slate-600">
                                  {localizeEnglishText(currentStage.objective)}
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {currentStage.recommended_resource_types.map((rt) => (
                                    <span key={rt} className="rounded-full bg-white px-2.5 py-0.5 text-xs text-emerald-700 shadow-sm">
                                      {getResourceTypeLabel(rt, "zh", t)}
                                    </span>
                                  ))}
                                </div>
                                <div className="space-y-1.5">
                                  <p className="text-xs font-medium text-slate-500">完成标准：</p>
                                  <ul className="space-y-1">
                                    {currentStage.completion_criteria.map((c, i) => (
                                      <li key={c} className="flex items-start gap-2 text-xs text-slate-600">
                                        <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                          isDone || completion.percent === 100
                                            ? "border-emerald-500 bg-emerald-500 text-white"
                                            : "border-slate-300 bg-white"
                                        }`}>
                                          {isDone || completion.percent === 100 ? (
                                            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                            </svg>
                                          ) : (
                                            <span className="text-[10px] text-slate-400">{i + 1}</span>
                                          )}
                                        </span>
                                        <span>{localizeEnglishText(c)}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                                {currentStageCompletion.total > 0 && (
                                  <div>
                                    <div className="flex items-center justify-between text-xs text-slate-500">
                                      <span>完成进度</span>
                                      <span className="font-medium text-emerald-700">{currentStageCompletion.percent}%</span>
                                    </div>
                                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white">
                                      <div
                                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600 transition-all duration-500"
                                        style={{ width: `${Math.max(currentStageCompletion.percent, 4)}%` }}
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Column */}
            <div className="space-y-6">
              {/* Weekly Plan */}
              <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold tracking-widest text-emerald-700">本周学习计划</h3>
                  <span className="text-xs text-slate-500">
                    总计 {weeklyPlan.reduce((sum, item) => sum + item.minutes, 0)} 分钟
                  </span>
                </div>
                {weeklyPlan.length > 0 ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                      {weeklyPlan.map((item, index) => {
                      const isToday = item.day === todayIndex;
                      const isSelected = selectedPlan?.day === item.day && selectedPlan?.focus === item.focus;
                      const focusIcon = item.focus.includes("测验") || item.focus.includes("quiz") ? "🎯" :
                                       item.focus.includes("练习") || item.focus.includes("practice") ? "✏️" :
                                       item.focus.includes("反思") || item.focus.includes("reflection") ? "💭" : "📖";
                      
                      return (
                        <button
                          key={`${item.day}-${item.focus}`}
                          className={`rounded-xl border p-3 text-left transition ${
                            isSelected
                              ? "border-emerald-400 bg-emerald-50 shadow-sm"
                              : isToday
                                ? "border-emerald-300 bg-emerald-50/70 hover:border-emerald-400"
                                : "border-slate-100 bg-slate-50/60 hover:border-emerald-200 hover:bg-emerald-50/50"
                          }`}
                          onClick={() => setSelectedPlanIndex(index)}
                          type="button"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <p className={`text-xs font-semibold ${isToday ? "text-emerald-800" : "text-slate-700"}`}>
                              第{item.day}天
                            </p>
                            {isToday ? (
                              <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-medium text-white">
                                今
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-2 flex items-center gap-1.5" title={localizeEnglishText(item.focus)}>
                            <span className="text-sm">{focusIcon}</span>
                            <p className="text-xs font-medium text-slate-800 line-clamp-2">
                              {localizeEnglishText(item.focus)}
                            </p>
                          </div>
                          <p className="mt-2 text-[11px] text-slate-500 line-clamp-2" title={localizeEnglishText(item.task)}>
                            {localizeEnglishText(item.task)}
                          </p>
                          <p className="mt-2 text-xs font-medium text-emerald-600">{item.minutes} 分钟</p>
                        </button>
                      );
                      })}
                    </div>

                    {selectedPlan ? (
                      <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-slate-900">第{selectedPlan.day}天 · 计划详情</p>
                            <p className="mt-1 text-sm font-medium text-emerald-700">
                              {localizeEnglishText(selectedPlan.focus)}
                            </p>
                          </div>
                          <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-emerald-700 shadow-sm">
                            {selectedPlan.minutes} 分钟
                          </span>
                        </div>
                        <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                          {localizeEnglishText(selectedPlan.task)}
                        </p>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">当前暂无本周安排数据。</p>
                )}
              </div>

              {/* Learning Stats */}
              <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
                <h3 className="mb-4 text-sm font-semibold tracking-widest text-emerald-700">学习统计</h3>
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-xl bg-emerald-50 p-3.5">
                    <span className="text-sm text-slate-600">剩余学习量</span>
                    <span className="text-lg font-bold text-emerald-700">{remainingMinutes} 分钟</span>
                  </div>
                  {currentStageCompletion.total > 0 && (
                    <div className="flex items-center justify-between rounded-xl bg-emerald-50 p-3.5">
                      <span className="text-sm text-slate-600">已完成</span>
                      <span className="text-sm font-semibold text-emerald-700">
                        {currentStageCompletion.completed}/{currentStageCompletion.total}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        <EmptyState title="学习路径" description="当前没有可展示的学习路径。" />
      )}
    </section>
  );
}
