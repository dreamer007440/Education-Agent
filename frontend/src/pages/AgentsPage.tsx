import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { useActiveCourse } from "../activeCourse";
import { useActiveProfile } from "../activeProfile";
import { api } from "../api";
import { MarkdownBody } from "../components/MarkdownBody";
import { EmptyState } from "../components/EmptyState";
import { StatusPanel } from "../components/StatusPanel";
import { useKnowledgeStream } from "../hooks/useKnowledgeStream";
import { localizeEnglishText } from "../localization";
import type { KnowledgeAnswer, KnowledgeSearchResult } from "../types";

type AssistantMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
  sources?: KnowledgeAnswer["sources"];
  searchResults?: KnowledgeSearchResult[];
  grounded?: boolean;
  reviewStatus?: string;
};

const QUICK_QUESTIONS = [
  "为什么二叉树遍历时必须先处理递归边界？",
  "帮我生成 5 道关于二叉树遍历的练习题。",
  "用更简单的例子解释图的最短路径算法。",
];

const MULTIMODAL_ACTIONS = [
  { key: "diagram", label: "生成图解", prompt: "请把这个知识点整理成图解式讲解，按层次列出关键节点和关系。" },
  { key: "video", label: "生成讲解脚本", prompt: "请把这个知识点改写成 1 分钟讲解脚本，包含开场、讲解、结尾。" },
  { key: "code", label: "运行代码", prompt: "请给我一个可直接运行的最小代码示例，并逐步解释输出结果。" },
] as const;

function mapStreamProgress(stage?: string, message?: string) {
  if (stage === "validating") return "正在校验提问内容...";
  if (stage === "retrieving") return "正在检索课程知识依据...";
  if (stage === "generating") return "正在生成回答...";
  return message ?? "正在处理你的问题...";
}

type AssistantMode = "ask" | "search";

export function AgentsPage() {
  const [searchParams] = useSearchParams();
  const { activeProfileId } = useActiveProfile();
  const { activeCourseId, activeCourseName } = useActiveCourse();
  const { streaming, askStream } = useKnowledgeStream();
  const initialTabParam = searchParams.get("tab");
  const [assistantMode, setAssistantMode] = useState<AssistantMode>(
    initialTabParam === "knowledge" ? "search" : "ask"
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [streamProgress, setStreamProgress] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<AssistantMessage[]>([]);

  useEffect(() => {
    setLoading(false);
  }, []);

  useEffect(() => {
    const presetQuestion = searchParams.get("q")?.trim();
    if (presetQuestion) {
      setQuestion(presetQuestion);
    }
  }, [searchParams]);

  const placeholder = useMemo(() => {
    if (assistantMode === "search") {
      return activeCourseName ? `输入《${activeCourseName}》中的概念或关键词...` : "输入要检索的知识点或关键词...";
    }
    if (activeCourseName) {
      return `输入你关于《${activeCourseName}》的学习问题...`;
    }
    return "输入你的问题...";
  }, [activeCourseName, assistantMode]);

  const latestUserQuestion = useMemo(() => {
    return [...messages].reverse().find((item) => item.role === "user")?.content ?? "";
  }, [messages]);

  async function submitQuestion(customQuestion?: string) {
    const nextQuestion = (customQuestion ?? question).trim();
    if (!nextQuestion || streaming || searching) {
      return;
    }

    if (assistantMode === "search") {
      await submitSearch(nextQuestion);
      return;
    }

    const userMessage: AssistantMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: nextQuestion,
    };
    const assistantId = `assistant-${Date.now()}`;

    setMessages((current) => [
      ...current,
      userMessage,
      { id: assistantId, role: "assistant", content: "", streaming: true },
    ]);
    setQuestion("");
    setError(null);
    setStreamProgress("正在准备回答...");

    await askStream(
      { question: nextQuestion, course_id: activeCourseId ?? undefined, limit: 4 },
      {
        onProgress: (progress) => {
          setStreamProgress(mapStreamProgress(progress.stage, progress.message));
        },
        onRetrieval: (payload) => {
          if (payload.count) {
            setStreamProgress(`已找到 ${payload.count} 条课程依据，正在生成回答...`);
          }
        },
        onToken: (_token, accumulated) => {
          setStreamProgress(null);
          setMessages((current) =>
            current.map((item) =>
              item.id === assistantId ? { ...item, content: localizeEnglishText(accumulated), streaming: true } : item
            )
          );
        },
        onResult: (answer) => {
          setMessages((current) =>
            current.map((item) =>
              item.id === assistantId
                ? {
                    ...item,
                    content: localizeEnglishText(answer.answer),
                    streaming: false,
                    sources: answer.sources,
                    grounded: answer.grounded,
                    reviewStatus: answer.review_status,
                  }
                : item
            )
          );
        },
        onError: (message) => {
          setError(message);
          setMessages((current) =>
            current.map((item) =>
              item.id === assistantId
                ? {
                    ...item,
                    content: "我这次没有成功拿到答案，你可以换个问法，或者把问题描述得更具体一点。",
                    streaming: false,
                  }
                : item
            )
          );
        },
        onDone: () => {
          setStreamProgress(null);
          setMessages((current) =>
            current.map((item) => (item.id === assistantId ? { ...item, streaming: false } : item))
          );
        },
      }
    );
  }

  async function submitSearch(query: string) {
    const userMessage: AssistantMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: query,
    };
    const assistantId = `search-${Date.now()}`;

    setMessages((current) => [
      ...current,
      userMessage,
      {
        id: assistantId,
        role: "assistant",
        content: "正在从课程知识库检索相关片段...",
        streaming: true,
      },
    ]);
    setQuestion("");
    setError(null);
    setStreamProgress("正在检索知识库...");
    setSearching(true);

    try {
      const results = await api.searchKnowledge({ query, course_id: activeCourseId ?? undefined, limit: 5 });
      setMessages((current) =>
        current.map((item) =>
          item.id === assistantId
            ? {
                ...item,
                content:
                  results.length > 0
                    ? `已从知识库检索到 ${results.length} 条相关内容。`
                    : "知识库暂时没有检索到相关内容，可以换一个更具体的关键词。",
                streaming: false,
                searchResults: results,
              }
            : item
        )
      );
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "知识库检索失败，请稍后重试。");
      setMessages((current) =>
        current.map((item) =>
          item.id === assistantId
            ? { ...item, content: "这次知识库检索失败了，请稍后重试。", streaming: false }
            : item
        )
      );
    } finally {
      setSearching(false);
      setStreamProgress(null);
    }
  }

  async function submitAssistantAction(actionPrompt: string) {
    const baseQuestion = latestUserQuestion || question.trim() || "请解释当前这个知识点";
    await submitQuestion(`${baseQuestion}\n\n${actionPrompt}`);
  }

  return (
    <section className="space-y-6">
      <StatusPanel title="学习助手" loading={loading} error={error} />

      {activeProfileId ? (
        <>
          <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
            <p className="text-sm  tracking-[0.25em] text-emerald-700">智能问答</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">学习助手</h2>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-600">
              支持大模型推理问答、课程知识库检索与多模态生成，可直接提问或从首页推荐语进入。
            </p>
          </div>

          <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
            {streamProgress ? (
              <div className="mb-4 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                {streamProgress}
              </div>
            ) : null}

            <div className="space-y-4">
              {messages.map((message) => (
                <div key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] rounded-3xl px-4 py-3 text-sm leading-7 ${
                      message.role === "user"
                        ? "rounded-tr-md bg-emerald-600 text-white"
                        : "rounded-tl-md bg-slate-100 text-slate-700"
                    }`}
                  >
                    <span className="mb-1 block text-xs font-medium opacity-80">
                      {message.role === "user" ? "我" : "助手"}
                      {message.streaming ? " · 输出中" : ""}
                    </span>
                    {message.role === "assistant" ? (
                      <MarkdownBody content={message.content || (message.streaming ? "..." : "")} />
                    ) : (
                      message.content
                    )}
                    {message.searchResults && message.searchResults.length > 0 ? (
                      <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                        {message.searchResults.map((result) => (
                          <div key={result.chunk_id} className="rounded-2xl border border-slate-200 bg-white px-3 py-3 text-slate-700">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-medium text-slate-900">{result.title}</p>
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
                                匹配度 {result.score}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                              {result.chapter} / {result.section} / chunk {result.chunk_id}
                            </p>
                            <p className="mt-2 text-sm leading-6 text-slate-700">{localizeEnglishText(result.content)}</p>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {message.sources && message.sources.length > 0 ? (
                      <div className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-xs text-slate-500">
                        <p className="font-medium text-slate-600">引用来源</p>
                        {message.sources.slice(0, 3).map((source) => (
                          <p key={`${source.chunk_id}-${source.title}`}>
                            {source.title} · {source.excerpt}
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 rounded-[1.75rem] border border-slate-200 bg-white px-4 py-3 shadow-sm transition focus-within:border-emerald-300">
              <input
                className="w-full bg-transparent text-sm text-slate-900 outline-none"
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void submitQuestion();
                  }
                }}
                placeholder={placeholder}
                value={question}
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    className={`rounded-full px-3 py-1.5 text-xs transition ${
                      assistantMode === "ask" ? "bg-emerald-100 text-emerald-700 shadow-sm" : "bg-slate-50 text-slate-600 hover:bg-emerald-50"
                    }`}
                    onClick={() => setAssistantMode("ask")}
                    type="button"
                  >
                    问答模式
                  </button>
                  <button
                    className={`rounded-full px-3 py-1.5 text-xs transition ${
                      assistantMode === "search" ? "bg-emerald-100 text-emerald-700 shadow-sm" : "bg-slate-50 text-slate-600 hover:bg-emerald-50"
                    }`}
                    onClick={() => setAssistantMode("search")}
                    type="button"
                  >
                    检索模式
                  </button>
                </div>
              <button
                className="rounded-full bg-emerald-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:bg-slate-300"
                disabled={streaming || searching}
                onClick={() => void submitQuestion()}
                type="button"
              >
                {assistantMode === "search" ? "检索" : "发送"}
              </button>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {QUICK_QUESTIONS.map((item) => (
                <button
                  key={item}
                  className="rounded-full border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                  onClick={() => void submitQuestion(item)}
                  type="button"
                >
                  {item}
                </button>
              ))}
            </div>

            {assistantMode === "ask" ? (
            <div className="mt-6 rounded-3xl border border-emerald-100 bg-emerald-50/70 p-4">
              <p className="text-sm font-medium text-slate-900">多模态学习辅助</p>
              <p className="mt-2 text-sm text-slate-600">选中一种辅助方式后，助手会把当前问题转成图解、短视频脚本或代码演示说明。</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {MULTIMODAL_ACTIONS.map((item) => (
                  <button
                    key={item.key}
                    className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700 disabled:opacity-50"
                    disabled={streaming}
                    onClick={() => void submitAssistantAction(item.prompt)}
                    type="button"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            ) : null}
          </div>
        </>
      ) : (
        <EmptyState
          actionHref="/profile"
          actionLabel="去创建画像"
          description="请先创建或选择一个学生画像，再使用学习助手。"
          title="学习助手"
        />
      )}
    </section>
  );
}
