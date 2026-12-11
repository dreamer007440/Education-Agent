import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { useActiveProfile } from "../activeProfile";
import { api } from "../api";
import { EmptyState } from "../components/EmptyState";
import { StatusPanel } from "../components/StatusPanel";
import { TrendLineChart } from "../components/TrendLineChart";
import { localizeEnglishText } from "../localization";
import type { EvaluationReport, LearningBehavior } from "../types";

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function average(values: number[]) {
  if (values.length === 0) return 0;
  return Math.round(values.reduce((sum, item) => sum + item, 0) / values.length);
}

function findMetricValue(report: EvaluationReport, keys: string[]) {
  const target = report.metrics.find((metric) => {
    const label = metric.label.toLowerCase();
    const key = metric.key.toLowerCase();
    return keys.some((item) => label.includes(item.toLowerCase()) || key.includes(item.toLowerCase()));
  });
  return target?.value ?? null;
}

function getEngagementScore(behaviors: LearningBehavior[], report: EvaluationReport) {
  const metricValue = findMetricValue(report, ["Participation", "学习参与度", "engagement"]);
  if (metricValue != null) {
    return metricValue;
  }

  const scoreMap: Record<string, number> = { high: 92, medium: 76, low: 58 };
  const scores = behaviors.map((item) => scoreMap[item.engagement_level] ?? 72);
  return scores.length > 0 ? average(scores) : 82;
}

function getEngagementLabel(score: number) {
  if (score >= 85) return "高";
  if (score >= 70) return "中";
  return "待提升";
}

function buildTrendValues(behaviors: LearningBehavior[], fallbackBase: number) {
  const dayMap = new Map<string, number[]>();

  behaviors.forEach((item) => {
    const dateKey = item.created_at.slice(0, 10);
    const score =
      typeof item.score === "number"
        ? item.score
        : item.engagement_level === "high"
          ? 90
          : item.engagement_level === "medium"
            ? 76
            : 60;
    const current = dayMap.get(dateKey) ?? [];
    current.push(score);
    dayMap.set(dateKey, current);
  });

  const dated = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-5)
    .map(([, items]) => average(items))
    .filter((item) => item > 0);

  if (dated.length >= 3) {
    return dated;
  }

  const start = clamp(fallbackBase - 28, 45, 88);
  const middleA = clamp(start + 12, 50, 92);
  const middleB = clamp(middleA + 9, 58, 95);
  const middleC = clamp(middleB + 6, 65, 97);
  const end = clamp(fallbackBase, 55, 98);
  return [start, middleA, middleB, middleC, end];
}

function MetricRing({ value, color }: { value: number; color: string }) {
  const normalized = clamp(value, 0, 100);
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (normalized / 100) * circumference;

  return (
    <svg viewBox="0 0 88 88" className="h-20 w-20">
      <circle cx="44" cy="44" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="8" />
      <circle
        cx="44"
        cy="44"
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        transform="rotate(-90 44 44)"
      />
    </svg>
  );
}

export function EvaluationPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const weakSectionRef = useRef<HTMLDivElement | null>(null);
  const highlightWeak = searchParams.get("highlight") === "weak";
  const { activeProfileId } = useActiveProfile();

  const [report, setReport] = useState<EvaluationReport | null>(null);
  const [behaviors, setBehaviors] = useState<LearningBehavior[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const [reportData, behaviorData] = await Promise.all([
          api.getEvaluationReport(activeProfileId ?? undefined),
          api.listLearningBehaviors(activeProfileId ?? undefined),
        ]);
        setReport(reportData);
        setBehaviors(behaviorData);
        setError(null);
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : "学习评估加载失败，请稍后重试。");
      } finally {
        setLoading(false);
      }
    }

    void loadData();
  }, [activeProfileId]);

  useEffect(() => {
    if (!highlightWeak || loading) {
      return;
    }
    const timer = window.setTimeout(() => {
      weakSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 160);
    return () => window.clearTimeout(timer);
  }, [highlightWeak, loading]);

  const weakPoints = useMemo(() => {
    if (!report) return [];
    return report.weak_point_change.map((item) => localizeEnglishText(item.trim())).filter(Boolean);
  }, [report]);

  const activeBehaviors = useMemo(() => {
    if (!activeProfileId) return behaviors;
    return behaviors.filter((item) => item.profile_id === activeProfileId);
  }, [activeProfileId, behaviors]);

  const metrics = useMemo(() => {
    if (!report) return null;

    const mastery = findMetricValue(report, ["Learning Progress", "掌握", "mastery"]) ?? 65;
    const accuracy = findMetricValue(report, ["Practice Accuracy", "练习正确率", "accuracy"]) ?? 0;
    const engagementScore = getEngagementScore(activeBehaviors, report);

    return {
      mastery,
      accuracy,
      engagementScore,
      engagementLabel: getEngagementLabel(engagementScore),
    };
  }, [activeBehaviors, report]);

  const trendFromBehaviors = useMemo(() => {
    const dayMap = new Map<string, number[]>();
    activeBehaviors.forEach((item) => {
      const dateKey = item.created_at.slice(0, 10);
      const score =
        typeof item.score === "number"
          ? item.score
          : item.engagement_level === "high"
            ? 90
            : item.engagement_level === "medium"
              ? 76
              : 60;
      const current = dayMap.get(dateKey) ?? [];
      current.push(score);
      dayMap.set(dateKey, current);
    });
    return dayMap.size >= 3;
  }, [activeBehaviors]);

  const trendValues = useMemo(() => {
    if (!metrics) return [];
    return buildTrendValues(activeBehaviors, Math.max(metrics.mastery, metrics.accuracy || metrics.mastery));
  }, [activeBehaviors, metrics]);

  const displayTrendValues = useMemo(() => trendValues.slice(-3), [trendValues]);

  const trendLabels = useMemo(() => displayTrendValues.map((_, index) => `阶段${index + 1}`), [displayTrendValues]);

  const trendSummary = useMemo(() => {
    if (displayTrendValues.length === 0) return "持续进步中";
    const first = displayTrendValues[0];
    const last = displayTrendValues[displayTrendValues.length - 1];
    if (last - first >= 15) return "持续进步中";
    if (last >= first) return "保持稳定提升";
    return "建议尽快调整节奏";
  }, [displayTrendValues]);

  const recommendationText = useMemo(() => {
    if (!report) return "建议先完成 2-3 道针对练习，再进入下一阶段。";

    const primaryRecommendation = report.recommendations[0]?.description?.trim();
    if (primaryRecommendation) {
      return localizeEnglishText(primaryRecommendation);
    }

    const weakPoint = report.weak_point_change[0]?.trim();
    if (weakPoint) {
      return localizeEnglishText(weakPoint);
    }

    return "建议先完成 2-3 道针对练习，再进入下一阶段。";
  }, [report]);

  const focusTopic = useMemo(() => {
    const weakPoint = report?.weak_point_change[0]?.trim();
    if (weakPoint) return localizeEnglishText(weakPoint);
    return "当前重点知识点";
  }, [report]);

  const quickStats = useMemo(() => {
    if (!metrics) return [];
    return [
      {
        label: "课程掌握度",
        value: `${metrics.mastery}%`,
        numeric: metrics.mastery,
        tone: "border-emerald-100",
        accent: "#0284c7",
        hint: "综合路径推进与资源覆盖",
      },
      {
        label: "练习正确率",
        value: `${metrics.accuracy}%`,
        numeric: metrics.accuracy,
        tone: "border-emerald-100",
        accent: "#10b981",
        hint: activeBehaviors.length > 0 ? `基于 ${activeBehaviors.length} 条行为记录` : "完成练习后更新",
      },
      {
        label: "学习参与度",
        value: metrics.engagementLabel,
        numeric: metrics.engagementScore,
        tone: "border-violet-100",
        accent: "#8b5cf6",
        hint: `参与度评分 ${metrics.engagementScore}`,
      },
    ];
  }, [activeBehaviors.length, metrics]);

  const hasReport = Boolean(report && report.profile_id);

  return (
    <section className="space-y-6">
      <StatusPanel title="学习评估" loading={loading} error={error} />

      {hasReport && metrics ? (
        <>
          <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-sm tracking-[0.25em] text-emerald-600">趋势分析</p>
                <h3 className="mt-2 text-xl font-semibold text-slate-900">掌握度趋势</h3>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                  持续状态：{trendSummary}
                </span>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    trendFromBehaviors ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {trendFromBehaviors ? "基于真实行为记录" : "基于画像估算（完成更多练习后会更准确）"}
                </span>
              </div>
            </div>

            <div className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
              <div className="rounded-[1.5rem] border border-slate-100 bg-gradient-to-b from-slate-50 to-white px-4 py-4">
                <TrendLineChart values={displayTrendValues} labels={trendLabels} />
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-sm text-slate-600">
                  {displayTrendValues.map((value, index) => (
                    <span key={`${value}-${index}`} className="inline-flex items-center gap-2">
                      <span className="rounded-full bg-slate-100 px-3 py-1 font-medium">{value}%</span>
                      {index < displayTrendValues.length - 1 ? <span className="text-slate-400">→</span> : null}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid gap-3">
                {quickStats.map((item) => (
                  <div key={item.label} className={`rounded-[1.25rem] border ${item.tone} bg-white/90 p-4 shadow-sm`}>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-slate-500">{item.label}</p>
                        <p className="mt-2 text-2xl font-semibold text-slate-900">{item.value}</p>
                        <p className="mt-1 text-xs text-slate-500">{item.hint}</p>
                      </div>
                      {item.label !== "学习参与度" ? (
                        <MetricRing value={item.numeric} color={item.accent} />
                      ) : (
                        <div
                          className="flex h-20 w-20 items-center justify-center rounded-full border-8 border-slate-100 text-lg font-semibold text-violet-600"
                          style={{ borderColor: "#ede9fe" }}
                        >
                          {item.value}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-6">
            <div
              ref={weakSectionRef}
              className={`rounded-[2rem] border bg-[linear-gradient(180deg,_#ecfdf5_0%,_#ffffff_100%)] p-6 shadow-sm ${
                highlightWeak ? "border-amber-300 ring-2 ring-amber-200 ring-offset-2" : "border-emerald-100"
              }`}
              id="weak-points"
            >
              <p className="text-sm tracking-[0.25em] text-emerald-600">调优建议</p>
              <h3 className="mt-2 text-xl font-semibold text-slate-900">薄弱点与评估建议</h3>
              <p className="mt-5 text-base leading-8 text-slate-700">
                「{focusTopic}」当前仍需巩固。{recommendationText}
              </p>
              {weakPoints.length > 0 ? (
                <div className="mt-5 space-y-2">
                  {weakPoints.slice(0, 3).map((item) => (
                    <div
                      key={item}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-100 bg-amber-50/80 px-4 py-3"
                    >
                      <span className="text-sm text-amber-900">{item}</span>
                      <div className="flex flex-wrap gap-2">
                        <Link
                          className="rounded-full border border-emerald-200 bg-white px-3 py-1 text-xs text-emerald-700 transition hover:bg-emerald-50"
                          to={`/agents?q=${encodeURIComponent(`请针对「${item}」生成 5 道练习题`)}`}
                        >
                          针对练习
                        </Link>
                        <Link
                          className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-700 transition hover:bg-slate-50"
                          to={`/agents?q=${encodeURIComponent(`请解释「${item}」的核心概念`)}`}
                        >
                          问助手
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              <button
                className="mt-6 inline-flex items-center justify-center rounded-2xl bg-emerald-600 px-6 py-3 text-sm font-medium text-white transition hover:bg-emerald-500"
                onClick={() => navigate("/resources?status=incomplete")}
                type="button"
              >
                去练习
              </button>
            </div>
          </div>
        </>
      ) : (
        <EmptyState
          actionHref="/profile"
          actionLabel="去创建画像"
          description="请先创建并激活学习画像，系统才会生成与你对应的学习评估结果。"
          title="学习评估"
        />
      )}
    </section>
  );
}
