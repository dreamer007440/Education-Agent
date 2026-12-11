import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { api } from "../api";
import { ProfileLivePreview } from "../components/ProfileLivePreview";
import { ProfileComparison } from "../components/ProfileComparison";
import { SmartFollowUp } from "../components/SmartFollowUp";
import { localizeEnglishText, localizeProfileFieldValue } from "../localization";
import type { Course, Profile, ProfileConversationResult, ProfileConversationRoundResult } from "../types";

type ChatMessage = {
  id: string;
  role: "system" | "user";
  content: string;
};

type StudentOnboardingPageProps = {
  courseId: number | null;
  courses: Course[];
  hasExistingProfile: boolean;
  mode?: "initial" | "reassess";
  onComplete: (profileId: number, courseId: number, courseName: string) => void;
  onSkip?: () => void;
};

function normalizeText(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function transcriptFromMessages(messages: ChatMessage[]) {
  return messages
    .filter((item) => item.role === "user")
    .map((item) => item.content)
    .join("\n");
}

function previewRows(result: ProfileConversationResult) {
  const extracted = result.extracted_profile;
  return [
    ["专业", extracted.major ? String(extracted.major) : "-"],
    ["年级", extracted.grade ? String(extracted.grade) : "-"],
    ["学习目标", extracted.learning_goal ? String(extracted.learning_goal) : "-"],
    [
      "知识基础",
      extracted.foundation_level ? localizeProfileFieldValue("foundation_level", String(extracted.foundation_level)) : "-",
    ],
    ["学习偏好", extracted.learning_preference ? String(extracted.learning_preference) : "-"],
    ["薄弱点", extracted.weak_points ? String(extracted.weak_points) : "-"],
    ["每周投入", extracted.weekly_hours ? `${String(extracted.weekly_hours)} 小时` : "-"],
  ];
}

// 根据当前轮次生成系统提示
function getSystemPromptForRound(round: number): string {
  switch (round) {
    case 1:
      return "先告诉我：你的专业和年级是什么？目前在学哪门课程？对这门课的掌握程度怎么样？";
    case 2:
      return "收到。接下来告诉我你的学习偏好：更喜欢图解、讲义、练习题、代码案例，还是视频动画？";
    case 3:
      return "最后再补充一下你的学习目标、每周可投入时间，以及当前最想优先解决的知识短板。";
    default:
      return "还有什么想补充的吗？比如学习习惯、编程经验、或者对课程的期望？";
  }
}

export function StudentOnboardingPage({
  courseId,
  courses,
  hasExistingProfile,
  mode = "initial",
  onComplete,
  onSkip,
}: StudentOnboardingPageProps) {
  const isReassess = mode === "reassess";
  const previewRef = useRef<HTMLDivElement | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "system-1",
      role: "system",
      content:
        "你好，我是你的学习助手。先用几轮自然对话了解你，再为你生成个性化学习画像和学习路径。",
    },
    {
      id: "system-2",
      role: "system",
      content:
        "先告诉我：你的专业和年级是什么？目前在学哪门课程？对这门课的掌握程度怎么样？",
    },
  ]);
  const [input, setInput] = useState("");
  const [currentRound, setCurrentRound] = useState(1);
  const [parsing, setParsing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ProfileConversationResult | null>(null);
  const [roundPreview, setRoundPreview] = useState<ProfileConversationRoundResult | null>(null);
  const [draftAvailable, setDraftAvailable] = useState(false);
  const [comparisonData, setComparisonData] = useState<{ oldProfile: Profile; newProfile: Profile } | null>(null);
  const [oldProfile, setOldProfile] = useState<Profile | null>(null);
  const navigate = useNavigate();

  const currentCourse = useMemo(() => {
    if (courseId == null) return courses[0] ?? null;
    return courses.find((item) => item.id === courseId) ?? courses[0] ?? null;
  }, [courseId, courses]);

  const draftKey = useMemo(
    () => `student-onboarding-draft:${currentCourse?.id ?? "default"}`,
    [currentCourse?.id]
  );

  const quickReplies = useMemo(() => {
    if (currentRound === 1) {
      return [
        "我是软件工程大三学生，正在学数据结构，目前二叉树和图论部分比较薄弱。",
        "我是计算机专业大二，刚学到数据结构，递归和树的理解还不够稳。",
        "我是电子信息专业，想系统补一下数据结构基础，为后续算法学习做准备。",
      ];
    }
    if (currentRound === 2) {
      return [
        "我更喜欢例子加图解的方式，如果能配一点代码演示会更好。",
        "我更适合边做题边学，希望每学完一个点就有练习巩固。",
        "我看长文容易分神，更想要短讲义、图解和动画演示。",
      ];
    }
    return [
      "我每周能投入 8 小时，当前最想攻克二叉树遍历和递归边界。",
      "我准备期末和面试，希望优先补图最短路径和排序复杂度分析。",
      "我的代码基础一般，希望资源里带上循序渐进的实操案例。",
    ];
  }, [currentRound]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setDraftAvailable(Boolean(window.localStorage.getItem(draftKey)));
  }, [draftKey]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(
      draftKey,
      JSON.stringify({
        messages,
        input,
        currentRound,
        preview,
      })
    );
    setDraftAvailable(true);
  }, [currentRound, draftKey, input, messages, preview]);

  function appendSystemMessage(content: string) {
    setMessages((current) => [
      ...current,
      {
        id: `system-${Date.now()}-${current.length}`,
        role: "system",
        content,
      },
    ]);
  }

  function handleManualFillGuide() {
    setInput("我是___专业___年级，目前在学___课程；基础水平___；薄弱点___；学习目标___；每周可投入___小时；更喜欢___类型资源。");
    appendSystemMessage("如果你不想多轮对话，可以按这个模板一次性填写，我会直接整理你的画像预览。");
  }

  function handleResumeDraft() {
    if (typeof window === "undefined") return;
    const raw = window.localStorage.getItem(draftKey);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as {
        messages?: ChatMessage[];
        input?: string;
        currentRound?: number;
        preview?: ProfileConversationResult | null;
      };
      if (Array.isArray(parsed.messages) && parsed.messages.length > 0) {
        setMessages(parsed.messages);
      }
      setInput(typeof parsed.input === "string" ? parsed.input : "");
      setCurrentRound(typeof parsed.currentRound === "number" ? parsed.currentRound : 1);
      setPreview(parsed.preview ?? null);
      setError(null);
    } catch {
      setError("上次保存的画像草稿读取失败，请重新开始。");
    }
  }

  function handleScrollToPreview() {
    previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const handleNextStep = useCallback(async (answer?: string) => {
    const message = normalizeText(answer ?? input);
    if (!message || parsing || creating) return;

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: message,
    };
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setInput("");
    setError(null);

    // 调用单轮对话解析接口获取实时预览
    setParsing(true);
    try {
      const roundResult = await api.parseProfileConversationRound({
        course_id: currentCourse?.id,
        conversation_text: transcriptFromMessages(nextMessages),
        current_round: currentRound,
      });
      setRoundPreview(roundResult);

      // 如果完整度达到 80% 或已经是第 4 轮及以后，生成完整预览
      if (roundResult.completeness_score >= 80 || currentRound >= 4) {
        const fullResult = await api.parseProfileConversation({
          course_id: currentCourse?.id,
          conversation_text: transcriptFromMessages(nextMessages),
        });
        setPreview(fullResult);
        appendSystemMessage("我已经整理出你的画像预览。请确认无误后创建画像，系统会自动为你生成路径和资源。");
      } else {
        // 根据追问建议生成系统提示
        const nextRound = currentRound + 1;
        setCurrentRound(nextRound);

        if (roundResult.follow_up_suggestions.length > 0) {
          const followUpText = roundResult.follow_up_suggestions[0];
          appendSystemMessage(`收到。${followUpText}`);
        } else {
          appendSystemMessage(getSystemPromptForRound(nextRound));
        }
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "画像预览生成失败，请稍后重试。");
    } finally {
      setParsing(false);
    }
  }, [input, parsing, creating, messages, currentCourse, currentRound]);

  // 重评估模式下获取当前画像用于对比
  useEffect(() => {
    if (!isReassess) return;
    void api.listProfiles().then((profiles) => {
      if (profiles.length > 0) {
        setOldProfile(profiles[profiles.length - 1]);
      }
    }).catch(() => {});
  }, [isReassess]);

  async function handleCreateProfile() {
    if (!preview || !currentCourse) return;
    setCreating(true);
    setError(null);
    try {
      const result = await api.createProfileFromConversation({
        course_id: currentCourse.id,
        conversation_text: transcriptFromMessages(messages),
      });
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(draftKey);
      }

      // 重新评估模式下展示新旧对比
      if (isReassess && oldProfile) {
        setComparisonData({ oldProfile, newProfile: result.created_profile });
      } else {
        onComplete(result.created_profile_id, currentCourse.id, currentCourse.name);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "画像创建失败，请稍后重试。");
    } finally {
      setCreating(false);
    }
  }

  const previewData = preview ? previewRows(preview) : [];

  if (comparisonData) {
    return (
      <ProfileComparison
        oldProfile={comparisonData.oldProfile}
        newProfile={comparisonData.newProfile}
        onConfirmNew={() => onComplete(comparisonData.newProfile.id, currentCourse?.id ?? comparisonData.newProfile.course_id, currentCourse?.name ?? "")}
        onKeepOld={() => {
          if (typeof window !== "undefined") window.localStorage.removeItem(draftKey);
          onSkip?.();
          navigate("/profile");
        }}
      />
    );
  }

  return (
    <section className="space-y-6">
      <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm  tracking-[0.25em] text-emerald-700">{isReassess ? "画像重新评估" : "学生端引导"}</p>
            <h2 className="mt-2 text-3xl font-semibold text-slate-900">
              {isReassess ? "通过对话重新评估学习画像" : "先通过对话创建学习画像"}
            </h2>
            <p className="mt-3 max-w-3xl text-slate-600">
              {isReassess
                ? "结合你最新的学习情况，通过几轮对话更新画像。系统会重新抽取学习偏好、薄弱点与投入时间，并联动刷新学习路径与资源推荐。"
                : "按比赛要求，学生首次进入时先完成对话式画像构建。系统会基于你的专业、学习目标、知识短板和学习偏好，自动抽取不少于 6 个维度，随后联动生成个性化学习路径与多模态资源。"}
            </p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
              onClick={handleManualFillGuide}
              type="button"
            >
              跳过引导，手动填写
            </button>
            {draftAvailable ? (
              <button
                className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                onClick={handleResumeDraft}
                type="button"
              >
                从上次中断继续
              </button>
            ) : null}
            {preview ? (
              <button
                className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                onClick={handleScrollToPreview}
                type="button"
              >
                查看完整画像预览
              </button>
            ) : null}
            {isReassess && onSkip ? (
              <button
                className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                onClick={onSkip}
                type="button"
              >
                返回我的画像
              </button>
            ) : null}
            {!isReassess && hasExistingProfile && onSkip ? (
              <button
                className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                onClick={onSkip}
                type="button"
              >
                使用已有画像进入
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.08fr_0.92fr]">
        <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            {[1, 2, 3].map((step) => {
              const active = currentRound === step || (step === 3 && currentRound >= 4);
              const completed = currentRound > step;
              return (
                <div key={step} className="flex flex-1 items-center gap-3">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold ${
                      completed
                        ? "bg-emerald-500 text-white"
                        : active
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {step}
                  </div>
                  <div className="min-w-0">
                    <p className={`text-sm font-medium ${active || completed ? "text-slate-900" : "text-slate-500"}`}>
                      {step === 1 ? "基本信息" : step === 2 ? "学习偏好" : "确认画像"}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 rounded-3xl bg-slate-50 p-4">
            <div className="max-h-[420px] space-y-4 overflow-y-auto pr-1">
              {messages.map((message) => (
                <div key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] rounded-3xl px-4 py-3 text-sm leading-7 ${
                      message.role === "user"
                        ? "rounded-tr-md bg-emerald-600 text-white"
                        : "rounded-tl-md bg-white text-slate-700 shadow-sm"
                    }`}
                  >
                    {message.content}
                  </div>
                </div>
              ))}
              {parsing ? (
                <div className="flex justify-start">
                  <div className="rounded-3xl rounded-tl-md bg-white px-4 py-3 text-sm text-slate-500 shadow-sm">
                    正在整理你的画像预览...
                  </div>
                </div>
              ) : null}
            </div>

            <>
              <div className="mt-4 flex gap-3">
                <input
                  className="flex-1 rounded-full border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-400"
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void handleNextStep();
                    }
                  }}
                  placeholder={preview ? "还想补充什么？继续输入..." : "输入你的回答..."}
                  value={input}
                />
                <button
                  className="rounded-full bg-emerald-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-emerald-500"
                  onClick={() => void handleNextStep()}
                  type="button"
                >
                  发送
                </button>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {quickReplies.map((item) => (
                  <button
                    key={item}
                    className="rounded-full border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                    onClick={() => void handleNextStep(item)}
                    type="button"
                  >
                    {item}
                  </button>
                ))}
              </div>

              {/* 智能追问组件 */}
              {roundPreview && !preview && (
                <div className="mt-4">
                  <SmartFollowUp
                    suggestions={roundPreview.follow_up_suggestions}
                    lowConfidenceFields={roundPreview.low_confidence_fields}
                    extractionMode={roundPreview.extraction_mode}
                    extractionNote={roundPreview.extraction_note}
                    onSelectSuggestion={(suggestion) => {
                      setInput(suggestion);
                      void handleNextStep(suggestion);
                    }}
                  />
                </div>
              )}
            </>
          </div>
        </div>

        <div className="space-y-6" ref={previewRef}>
          {/* 实时预览面板 */}
          <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
            <p className="text-sm  tracking-[0.25em] text-emerald-700">实时画像预览</p>
            <h3 className="mt-2 text-2xl font-semibold text-slate-900">抽取字段与置信度</h3>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              每轮对话后，系统会实时抽取画像字段并显示置信度。置信度越高，表示抽取越准确。
            </p>

            {roundPreview ? (
              <div className="mt-5">
                <ProfileLivePreview
                  extractedProfile={roundPreview.extracted_profile}
                  fieldConfidence={roundPreview.field_confidence}
                  completenessScore={roundPreview.completeness_score}
                  extractionMode={roundPreview.extraction_mode}
                  extractionNote={roundPreview.extraction_note}
                  lowConfidenceFields={roundPreview.low_confidence_fields}
                />
              </div>
            ) : (
              <div className="mt-5 rounded-3xl border border-dashed border-slate-200 bg-slate-50 p-5 text-sm text-slate-500">
                开始对话后，这里会实时显示抽取的画像字段和置信度。
              </div>
            )}
          </div>

          {/* 最终预览面板 */}
          <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
            <p className="text-sm  tracking-[0.25em] text-emerald-700">构建结果</p>
            <h3 className="mt-2 text-2xl font-semibold text-slate-900">画像预览与联动说明</h3>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              画像创建完成后，系统会自动联动：
              1. 生成动态学生画像
              2. 规划阶段式学习路径
              3. 推送文档、练习题、思维导图、代码案例、视频/动画等资源
              4. 在学习过程中持续更新画像与评估结果
            </p>

            {preview ? (
              <div className="mt-5 space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {previewData.map(([label, value]) => (
                    <div key={label} className="rounded-2xl bg-slate-50 p-3">
                      <p className="text-xs text-slate-500">{label}</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 line-clamp-2">{localizeEnglishText(value)}</p>
                    </div>
                  ))}
                </div>
                <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-3">
                  <p className="text-xs text-emerald-700">画像摘要</p>
                  <p className="mt-1 text-sm text-slate-800 line-clamp-2">{localizeEnglishText(preview.profile_summary)}</p>
                </div>
                <div className="flex gap-3">
                  <button
                    className="flex-1 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:bg-slate-300"
                    disabled={creating}
                    onClick={() => void handleCreateProfile()}
                    type="button"
                  >
                    {creating ? (isReassess ? "正在更新画像..." : "正在创建画像...") : isReassess ? "确认更新画像" : "确认创建画像"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-5 rounded-3xl border border-dashed border-slate-200 bg-slate-50 p-5 text-sm text-slate-500">
                完成对话后，这里会展示自动抽取的画像预览，确认后再正式建档。
              </div>
            )}
          </div>

          {error ? (
            <div className="rounded-[1.5rem] border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
