import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useActiveProfile } from "../activeProfile";
import { api } from "../api";
import { EmptyState } from "../components/EmptyState";
import { ProfileRadarChart } from "../components/ProfileRadarChart";
import { StatusPanel } from "../components/StatusPanel";
import { localizeEnglishText, localizeProfileFieldValue } from "../localization";
import type { Profile } from "../types";

const AUTH_STORAGE_KEY = "learning-auth-session";

const AI_ADVICE_MODELS = [
  { id: "spark-x1", label: "讯飞星火 X1", description: "适合生成结构化推理建议" },
  { id: "spark-max", label: "讯飞星火 Max", description: "适合更完整的综合分析" },
  { id: "deepseek", label: "DeepSeek", description: "适合逻辑拆解与行动清单" },
  { id: "qwen", label: "通义千问", description: "适合中文学习建议生成" },
  { id: "glm", label: "智谱 GLM", description: "适合教育场景归纳总结" },
  { id: "local-rules", label: "本地规则分析", description: "无需密钥，演示可用" },
];

function readAuthToken() {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { token?: string };
    return parsed.token ?? null;
  } catch {
    return null;
  }
}

function resolveApiBase() {
  const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string> }).env;
  const origin =
    (typeof import.meta !== "undefined" && viteEnv?.VITE_API_BASE_URL
      ? String(viteEnv.VITE_API_BASE_URL)
      : typeof window !== "undefined"
        ? window.location.origin
        : "") || "";
  return origin ? `${origin.replace(/\/$/, "")}/api` : "/api";
}

function parseAdviceItems(content: string) {
  const lines = content
    .split(/\n+/)
    .map((line) => line.replace(/^[-•\d.、\s]+/, "").trim())
    .filter(Boolean);
  if (lines.length > 1) {
    return lines.slice(0, 4);
  }
  return content
    .split(/(?<=[。！？])/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 4);
}

function scoreFromLevel(level?: string) {
  if (level === "advanced") return 5;
  if (level === "intermediate") return 3;
  if (level === "beginner") return 2;
  return 3;
}

function scoreFromText(value?: string) {
  const text = String(value ?? "");
  if (text.includes("强") || text.includes("高")) return 5;
  if (text.includes("中")) return 3;
  if (text.includes("弱") || text.includes("低")) return 2;
  return 3;
}

function splitWeakPoints(raw: string) {
  return raw
    .split(/[，、；;\n,]/)
    .map((item) => localizeEnglishText(item.trim()))
    .filter(Boolean)
    .slice(0, 3);
}

function buildRadar(profile: Profile) {
  return [
    { label: "知识基础", value: scoreFromLevel(profile.foundation_level) },
    { label: "学习速度", value: Math.min(5, Math.max(1, Math.round(profile.weekly_hours / 2))) },
    { label: "编程能力", value: scoreFromText(profile.coding_ability) },
    { label: "认知风格", value: scoreFromText(profile.cognitive_style) },
    { label: "专注度", value: scoreFromText(profile.attention_span) },
    { label: "自我管理", value: scoreFromLevel(profile.self_regulation_level) },
    { label: "情绪状态", value: scoreFromText(profile.emotion_risk) },
    {
      label: "薄弱点密度",
      value: Math.max(1, 5 - splitWeakPoints(profile.weak_points).length),
    },
  ];
}

function levelDots(value: number) {
  return Array.from({ length: 5 }, (_, index) => (
    <span
      key={`${value}-${index}`}
      className={`inline-block h-2.5 w-2.5 rounded-full ${
        index < value ? "bg-emerald-500" : "bg-slate-200"
      }`}
    />
  ));
}

function foundationTone(level?: string) {
  if (level === "advanced") return "bg-emerald-50 text-emerald-700 border-emerald-100";
  if (level === "beginner") return "bg-amber-50 text-amber-700 border-amber-100";
  return "bg-emerald-50 text-emerald-700 border-emerald-100";
}

export function ProfilePage() {
  const navigate = useNavigate();
  const { activeProfileId, setActiveProfileId } = useActiveProfile();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showAiAdvice, setShowAiAdvice] = useState(false);
  const [selectedAiModel, setSelectedAiModel] = useState("spark-x1");
  const [aiAdvice, setAiAdvice] = useState("");
  const [aiAdviceProgress, setAiAdviceProgress] = useState("等待生成");
  const [aiAdviceMode, setAiAdviceMode] = useState<"llm_stream" | "local_rules" | "">("");
  const [aiAdviceStreaming, setAiAdviceStreaming] = useState(false);
  const [aiAdviceError, setAiAdviceError] = useState<string | null>(null);

  async function loadProfiles(showRefresh = false) {
    try {
      if (showRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      const profileData = await api.listProfiles();
      setProfiles(profileData);
      if (profileData.length > 0 && activeProfileId == null) {
        setActiveProfileId(profileData[profileData.length - 1].id);
      }
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "画像数据加载失败，请稍后重试。");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void loadProfiles();
  }, [activeProfileId, setActiveProfileId]);

  const selectedProfile = useMemo(() => {
    if (profiles.length === 0) return null;
    if (activeProfileId == null) return profiles[profiles.length - 1];
    return profiles.find((item) => item.id === activeProfileId) ?? profiles[profiles.length - 1];
  }, [activeProfileId, profiles]);

  const radarItems = useMemo(() => (selectedProfile ? buildRadar(selectedProfile) : []), [selectedProfile]);
  const weakPoints = useMemo(() => (selectedProfile ? splitWeakPoints(selectedProfile.weak_points) : []), [selectedProfile]);
  const aiAdviceItems = useMemo(() => parseAdviceItems(aiAdvice), [aiAdvice]);

  async function generateAiAdvice() {
    if (!selectedProfile || aiAdviceStreaming) return;
    setShowAiAdvice(true);
    setAiAdvice("");
    setAiAdviceError(null);
    setAiAdviceMode("");
    setAiAdviceProgress("正在连接画像分析服务");
    setAiAdviceStreaming(true);

    try {
      const token = readAuthToken();
      const response = await fetch(`${resolveApiBase()}/profiles/${selectedProfile.id}/ai-advice/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ model: selectedAiModel }),
      });

      if (!response.ok || !response.body) {
        throw new Error(`AI分析请求失败：${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const rawEvent of events) {
          const eventType = rawEvent
            .split("\n")
            .find((line) => line.startsWith("event:"))
            ?.replace("event:", "")
            .trim();
          const dataLine = rawEvent
            .split("\n")
            .find((line) => line.startsWith("data:"))
            ?.replace("data:", "")
            .trim();

          if (!eventType || !dataLine) continue;
          const parsed = JSON.parse(dataLine) as Record<string, unknown>;

          if (eventType === "progress" && typeof parsed.message === "string") {
            setAiAdviceProgress(parsed.message);
          }
          if (eventType === "meta") {
            setAiAdviceMode(parsed.mode === "llm_stream" ? "llm_stream" : "local_rules");
            if (typeof parsed.message === "string") {
              setAiAdviceProgress(parsed.message);
            }
          }
          if (eventType === "token" && typeof parsed.content === "string") {
            setAiAdvice((current) => current + parsed.content);
          }
          if (eventType === "error" && typeof parsed.message === "string") {
            setAiAdviceError(parsed.message);
          }
          if (eventType === "done") {
            setAiAdviceProgress("生成完成");
          }
        }
      }
    } catch (requestError) {
      setAiAdviceError(requestError instanceof Error ? requestError.message : "AI分析生成失败，请稍后重试。");
      setAiAdviceProgress("生成失败");
    } finally {
      setAiAdviceStreaming(false);
    }
  }

  return (
    <section className="space-y-6">
      <StatusPanel title="我的画像" loading={loading} error={error} />

      {selectedProfile ? (
        <>
          <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
            <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm  tracking-[0.25em] text-emerald-700">能力分布</p>
                  <h3 className="mt-2 text-xl font-semibold text-slate-900">画像雷达图</h3>
                </div>
                <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">8 维评估</span>
              </div>

              <div className="mt-4 rounded-[1.75rem] bg-[linear-gradient(135deg,_rgba(219,234,254,0.55)_0%,_rgba(237,233,254,0.45)_100%)] px-4 py-6">
                <ProfileRadarChart items={radarItems} />
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {radarItems.map((item) => (
                  <div key={item.label} className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3">
                    <span className="text-sm text-slate-600">{item.label}</span>
                    <div className="flex gap-1">{levelDots(item.value)}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
              <div>
                <p className="text-sm  tracking-[0.25em] text-emerald-700">学习档案</p>
                <h3 className="mt-2 text-xl font-semibold text-slate-900">我的学习档案</h3>
                <p className="mt-1 text-xs text-slate-500">16 维画像字段 · 覆盖专业、目标、偏好、能力、状态等维度</p>
              </div>

              {/* 核心维度 */}
              <div className="mt-5">
                <p className="text-xs font-medium  tracking-[0.2em] text-emerald-700">核心维度</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">专业</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{localizeEnglishText(selectedProfile.major)}</p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">年级</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{localizeEnglishText(selectedProfile.grade)}</p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">知识基础</p>
                    <p className="mt-1 flex items-center gap-2">
                      <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${foundationTone(selectedProfile.foundation_level)}`}>
                        {localizeProfileFieldValue("foundation_level", selectedProfile.foundation_level)}
                      </span>
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">每周投入</p>
                    <p className="mt-1 text-lg font-semibold text-slate-900">{selectedProfile.weekly_hours}<span className="ml-1 text-xs font-normal text-slate-500">小时</span></p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">编程能力</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{localizeEnglishText(selectedProfile.coding_ability)}</p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">学习目标</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900 line-clamp-1">{localizeEnglishText(selectedProfile.learning_goal)}</p>
                  </div>
                </div>
              </div>

              {/* 学习偏好维度 */}
              <div className="mt-5">
                <p className="text-xs font-medium  tracking-[0.2em] text-emerald-600">学习偏好维度</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl bg-emerald-50/50 p-3">
                    <p className="text-xs text-slate-500">学习偏好</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{localizeProfileFieldValue("learning_preference", selectedProfile.learning_preference)}</p>
                  </div>
                  <div className="rounded-2xl bg-emerald-50/50 p-3">
                    <p className="text-xs text-slate-500">资源形式偏好</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{localizeEnglishText(selectedProfile.preferred_modality)}</p>
                  </div>
                  <div className="rounded-2xl bg-emerald-50/50 p-3">
                    <p className="text-xs text-slate-500">练习偏好</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{localizeEnglishText(selectedProfile.practice_preference)}</p>
                  </div>
                  <div className="rounded-2xl bg-emerald-50/50 p-3">
                    <p className="text-xs text-slate-500">认知风格</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{localizeEnglishText(selectedProfile.cognitive_style)}</p>
                  </div>
                  <div className="rounded-2xl bg-emerald-50/50 p-3">
                    <p className="text-xs text-slate-500">注意力时长</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{localizeEnglishText(selectedProfile.attention_span)}</p>
                  </div>
                  <div className="rounded-2xl bg-emerald-50/50 p-3">
                    <p className="text-xs text-slate-500">自我管理水平</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{localizeEnglishText(selectedProfile.self_regulation_level)}</p>
                  </div>
                </div>
              </div>

              {/* 状态维度 */}
              <div className="mt-5">
                <p className="text-xs font-medium  tracking-[0.2em] text-amber-600">状态维度</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-amber-100 bg-amber-50/70 p-3">
                    <p className="text-xs font-medium text-amber-800">当前薄弱点</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {weakPoints.length > 0 ? (
                        weakPoints.map((item) => (
                          <span key={item} className="rounded-full bg-white px-2 py-1 text-xs text-amber-900 shadow-sm">{item}</span>
                        ))
                      ) : (
                        <span className="text-xs text-amber-800/80">暂无明显薄弱点</span>
                      )}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">当前学习重点</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900 line-clamp-2">{localizeEnglishText(selectedProfile.current_focus) || "未设定"}</p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">常见错误</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900 line-clamp-2">{localizeEnglishText(selectedProfile.common_mistakes) || "未记录"}</p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">情绪风险</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{localizeEnglishText(selectedProfile.emotion_risk)}</p>
                  </div>
                </div>
              </div>

              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <button
                  className="rounded-2xl border border-emerald-200 bg-white px-5 py-3 text-sm font-medium text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-50"
                  onClick={() => navigate("/profile/reassess")}
                  type="button"
                >
                  重新评估画像
                </button>
                <button
                  className="rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-emerald-300"
                  disabled={aiAdviceStreaming}
                  onClick={() => void generateAiAdvice()}
                  type="button"
                >
                  {aiAdviceStreaming ? "AI分析中..." : "AI分析与建议"}
                </button>
              </div>
            </div>
          </div>

          {showAiAdvice ? (
            <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-sm tracking-[0.25em] text-emerald-700">AI画像分析助手</p>
                  <h3 className="mt-2 text-xl font-semibold text-slate-900">AI分析与建议</h3>
                  <p className="mt-1 text-sm text-slate-500">按当前画像、薄弱点、学习偏好与行为证据流式生成建议。</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${
                  aiAdviceMode === "llm_stream" ? "bg-indigo-50 text-indigo-700" : "bg-amber-50 text-amber-700"
                }`}>
                  {aiAdviceMode === "llm_stream" ? "真实模型" : "规则兜底"}
                </span>
              </div>

              <div className="mt-5 grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                    <label className="text-xs font-medium tracking-[0.18em] text-slate-500" htmlFor="profile-ai-model">
                      模型选择
                    </label>
                    <select
                      className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-emerald-300 focus:ring-2 focus:ring-emerald-100"
                      disabled={aiAdviceStreaming}
                      id="profile-ai-model"
                      onChange={(event) => setSelectedAiModel(event.target.value)}
                      value={selectedAiModel}
                    >
                      {AI_ADVICE_MODELS.map((model) => (
                        <option key={model.id} value={model.id}>
                          {model.label}
                        </option>
                      ))}
                    </select>
                    <p className="mt-2 text-xs leading-5 text-slate-500">
                      {AI_ADVICE_MODELS.find((model) => model.id === selectedAiModel)?.description}
                    </p>
                    <button
                      className="mt-4 w-full rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-emerald-300"
                      disabled={aiAdviceStreaming}
                      onClick={() => void generateAiAdvice()}
                      type="button"
                    >
                      {aiAdviceStreaming ? "正在流式生成..." : "重新生成建议"}
                    </button>
                  </div>

                  <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
                    <p className="text-xs font-medium tracking-[0.18em] text-emerald-700">画像摘要</p>
                    <div className="mt-3 space-y-2 text-sm text-slate-700">
                      <p>目标：{localizeEnglishText(selectedProfile.learning_goal)}</p>
                      <p>薄弱点：{weakPoints.length > 0 ? weakPoints.join("、") : "暂无明显薄弱点"}</p>
                      <p>偏好：{localizeProfileFieldValue("learning_preference", selectedProfile.learning_preference)}</p>
                      <p>投入：每周 {selectedProfile.weekly_hours} 小时</p>
                    </div>
                  </div>
                </div>

                <div className="min-h-[360px] rounded-2xl border border-slate-100 bg-white p-5 shadow-inner">
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">流式生成结果</p>
                      <p className="mt-1 text-xs text-slate-500">{aiAdviceProgress}</p>
                    </div>
                    {aiAdviceStreaming ? (
                      <span className="flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-700">
                        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                        生成中
                      </span>
                    ) : null}
                  </div>

                  {aiAdviceError ? (
                    <div className="mt-4 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                      {aiAdviceError}
                    </div>
                  ) : null}

                  {aiAdviceItems.length > 0 ? (
                    <div className="mt-5 space-y-3">
                      {aiAdviceItems.map((item, index) => (
                        <div
                          key={`${index}-${item}`}
                          className="flex gap-3 rounded-2xl bg-gradient-to-r from-sky-50 to-indigo-50 px-4 py-4 text-sm leading-7 text-slate-700"
                        >
                          <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-sky-300 text-xs text-sky-600">
                            ○
                          </span>
                          <span>{item}</span>
                        </div>
                      ))}
                      {aiAdviceStreaming ? (
                        <div className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
                          正在继续生成重点建议…
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="mt-16 text-center text-sm text-slate-500">
                      点击“AI分析与建议”后，这里会流式生成 4 条重点建议。
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <EmptyState title="我的画像" description="当前没有可展示的学习画像。" />
      )}
    </section>
  );
}
