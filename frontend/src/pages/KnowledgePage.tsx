import { FormEvent, useEffect, useMemo, useState } from "react";

import { useActiveCourse } from "../activeCourse";
import { useActiveProfile } from "../activeProfile";
import { api } from "../api";
import { trackLearningBehavior } from "../behaviorTracking";
import { EmptyState } from "../components/EmptyState";
import { MarkdownBody } from "../components/MarkdownBody";
import { StatusPanel } from "../components/StatusPanel";
import { useKnowledgeStream } from "../hooks/useKnowledgeStream";
import { useI18n } from "../i18n";
import { localizeEnglishText } from "../localization";
import type { KnowledgeAnswer, KnowledgeDocument, KnowledgeSearchResult, KnowledgeSource } from "../types";

const QUICK_QUESTIONS = [
  "二叉树前序、中序、后序遍历有什么区别？",
  "栈和队列分别适合解决什么问题？",
  "帮我用例子解释图的广度优先搜索。",
];

type ChatMessage = {
  id: string;
  role: "user" | "search" | "assistant";
  content: string;
  meta?: string[];
  sources?: KnowledgeSource[];
  basisSummary?: string;
  confidence?: number;
  grounded?: boolean;
  reviewStatus?: string;
  evidence?: string[];
  evidenceMap?: KnowledgeAnswer["evidence_map"];
  insufficiencyReason?: string | null;
  llmFallback?: boolean;
  llmError?: string | null;
  llmMode?: string;
  diagramUrl?: string | null;
  diagramStatus?: "idle" | "generating" | "done" | "failed";
  diagramError?: string | null;
  diagramKind?: string | null;
};

export function KnowledgePage() {
  const { t } = useI18n();
  const { activeCourseId, activeCourseName } = useActiveCourse();
  const { activeProfileId } = useActiveProfile();
  const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string> }).env;
  const backendOrigin =
    (typeof import.meta !== "undefined" && viteEnv?.VITE_API_BASE_URL
      ? String(viteEnv.VITE_API_BASE_URL)
      : typeof window !== "undefined"
        ? window.location.origin
        : "") || "";
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [mode, setMode] = useState<"search" | "ask">("ask");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [streamProgress, setStreamProgress] = useState<string | null>(null);
  const { askStream } = useKnowledgeStream();
  const [error, setError] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<{ url: string; title: string } | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const [documentData] = await Promise.all([api.listKnowledgeDocuments()]);
        setDocuments(documentData);
        setError(null);
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : t("knowledge_error_load"));
      } finally {
        setLoading(false);
      }
    }

    void loadData();
  }, []);

  const canSend = useMemo(() => draft.trim().length > 0 && !sending, [draft, sending]);

  useEffect(() => {
    if (!draft.trim()) {
      setDraft(t("knowledge_draft_ask"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);

  function mapAskStreamStage(stage?: string, fallback?: string) {
    if (stage === "validating") return "正在校验提问内容...";
    if (stage === "retrieving") return t("knowledge_stage_retrieving");
    if (stage === "generating") return t("knowledge_stage_generating");
    return fallback ?? "";
  }

  function mapLlmError(errorValue?: string | null) {
    if (!errorValue) {
      return t("common_unknown");
    }
    const normalized = errorValue.toLowerCase();
    if (normalized.includes("hmac secret key does not match") || normalized.includes("http_401")) {
      return t("knowledge_llm_error_auth_mismatch");
    }
    if (normalized.includes("invalid param model")) {
      return t("knowledge_llm_error_model_invalid");
    }
    if (normalized.includes("llm_not_available")) {
      return t("knowledge_llm_error_not_available");
    }
    if (
      normalized.includes("ssl")
      || normalized.includes("handshake")
      || normalized.includes("timed out")
      || normalized.includes("urlerror")
    ) {
      return t("knowledge_llm_error_network");
    }
    if (normalized.includes("invalid_json") || normalized.includes("empty_or_unrecognized_content")) {
      return t("knowledge_llm_error_response_invalid");
    }
    return errorValue;
  }

  function mapDiagramError(errorValue?: string | null) {
    if (!errorValue) return t("common_unknown");
    const normalized = errorValue.toLowerCase();
    if (normalized.includes("image_generation_not_available")) return t("knowledge_diagram_error_not_available");
    if (normalized.includes("image_http_401") || normalized.includes("hmac") || normalized.includes("unauthorized")) {
      return t("knowledge_diagram_error_auth");
    }
    if (normalized.includes("urlerror") || normalized.includes("ssl") || normalized.includes("timed out")) {
      return t("knowledge_diagram_error_network");
    }
    return errorValue;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim()) {
      return;
    }

    const userContent = draft.trim();
    setMessages((current) => [
      ...current,
      {
        id: `user-${Date.now()}`,
        role: "user",
        content: userContent,
      },
    ]);

    try {
      setSending(true);
      setStreamProgress(null);
      if (mode === "search") {
        const results = await api.searchKnowledge({ query: userContent, course_id: activeCourseId ?? undefined, limit: 5 });
        appendSearchMessage(results);
      } else {
        await askKnowledgeWithStream(userContent);
      }
      setDraft("");
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t("knowledge_error_request"));
    } finally {
      setSending(false);
    }
  }

  function appendSearchMessage(results: KnowledgeSearchResult[]) {
    if (results.length === 0) {
      setMessages((current) => [
        ...current,
        {
          id: `search-empty-${Date.now()}`,
          role: "search",
          content: t("knowledge_no_results"),
        },
      ]);
      return;
    }

    const content = results
      .map((item, index) => `${index + 1}. ${item.title}\n${item.content}\n(score: ${item.score})`)
      .join("\n\n");

    setMessages((current) => [
      ...current,
      {
        id: `search-${Date.now()}`,
        role: "search",
        content,
      },
    ]);
  }

  function appendAnswerMessage(answer: KnowledgeAnswer) {
    trackLearningBehavior({
      profileId: activeProfileId,
      eventType: "qa_interaction",
      stage: 1,
      engagementLevel: answer.grounded ? "high" : "medium",
      note: `${answer.question} => ${answer.review_status}`,
      triggerAdjustment: true,
    });
    setMessages((current) => [
      ...current,
      {
        id: `assistant-${Date.now()}`,
        role: "assistant",
        content: answer.answer,
        meta: answer.source_refs,
        sources: answer.sources,
        basisSummary: answer.basis_summary,
        grounded: answer.grounded,
        evidence: answer.evidence,
        evidenceMap: answer.evidence_map,
        insufficiencyReason: answer.insufficiency_reason,
        llmFallback: answer.llm_fallback,
        llmError: answer.llm_error,
        diagramStatus: "idle",
        diagramUrl: null,
        diagramError: null,
        diagramKind: null,
      },
    ]);
  }

  async function handleGenerateDiagram(messageId: string) {
    const target = messages.find((item) => item.id === messageId);
    if (!target || target.role !== "assistant") {
      return;
    }
    setMessages((current) =>
      current.map((item) => (item.id === messageId ? { ...item, diagramStatus: "generating", diagramError: null } : item))
    );
    try {
      const result = await api.generateKnowledgeExplainDiagram({
        question: messages
          .filter((item) => item.role === "user")
          .slice(-1)[0]
          ?.content ?? t("knowledge_mode_ask"),
        answer: target.content,
        evidence: target.evidence ?? [],
      });
      if (result.ok && result.asset_url) {
        setMessages((current) =>
          current.map((item) =>
            item.id === messageId
              ? {
                  ...item,
                  diagramStatus: "done",
                  diagramUrl:
                    result.asset_url && result.asset_url.startsWith("http")
                      ? result.asset_url
                      : result.asset_url
                        ? `${backendOrigin}${result.asset_url}`
                        : null,
                  diagramKind: result.asset_kind ?? null,
                }
              : item
          )
        );
      } else {
        setMessages((current) =>
          current.map((item) =>
            item.id === messageId ? { ...item, diagramStatus: "failed", diagramError: result.error ?? t("common_unknown") } : item
          )
        );
      }
    } catch (requestError) {
      setMessages((current) =>
        current.map((item) =>
          item.id === messageId
            ? {
                ...item,
                diagramStatus: "failed",
                diagramError: requestError instanceof Error ? requestError.message : t("knowledge_error_request"),
              }
            : item
        )
      );
    }
  }

  async function askKnowledgeWithStream(question: string) {
    const assistantId = `assistant-${Date.now()}`;
    setMessages((current) => [
      ...current,
      {
        id: assistantId,
        role: "assistant",
        content: "",
        diagramStatus: "idle",
        diagramUrl: null,
        diagramError: null,
        diagramKind: null,
      },
    ]);

    await askStream(
      { question, course_id: activeCourseId ?? undefined, limit: 3 },
      {
        onProgress: (progress) => {
          setStreamProgress(mapAskStreamStage(progress.stage, progress.message));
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
              item.id === assistantId ? { ...item, content: localizeEnglishText(accumulated) } : item
            )
          );
        },
        onResult: (answer) => {
          trackLearningBehavior({
            profileId: activeProfileId,
            eventType: "qa_interaction",
            stage: 1,
            engagementLevel: answer.grounded ? "high" : "medium",
            note: `${answer.question} => ${answer.review_status}`,
            triggerAdjustment: true,
          });
          setMessages((current) =>
            current.map((item) =>
              item.id === assistantId
                ? {
                    ...item,
                    content: localizeEnglishText(answer.answer),
                    meta: answer.source_refs,
                    sources: answer.sources,
                    basisSummary: answer.basis_summary,
                    grounded: answer.grounded,
                    evidence: answer.evidence,
                    evidenceMap: answer.evidence_map,
                    insufficiencyReason: answer.insufficiency_reason,
                    llmFallback: answer.llm_fallback,
                    llmError: answer.llm_error,
                  }
                : item
            )
          );
        },
        onError: (message) => {
          throw new Error(message);
        },
        onDone: () => {
          setStreamProgress(null);
        },
      }
    );
  }

  return (
    <>
    <section className="space-y-6">
      <StatusPanel title={t("knowledge_status")} loading={loading} error={error} />

      <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
        <p className="text-sm tracking-[0.25em] text-emerald-600">{t("knowledge_badge")}</p>
        <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-slate-900">{t("knowledge_title")}</h2>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-600">{t("knowledge_desc")}</p>
            <p className="mt-2 text-sm text-emerald-700">{t("knowledge_active_course", { value: activeCourseName || t("course_default_name") })}</p>
          </div>
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 px-4 py-3 text-sm text-slate-700">
            {t("knowledge_documents", { count: documents.length })}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="space-y-6">
          <div className="rounded-[1.75rem] border border-emerald-100 bg-white/92 p-5 shadow-sm">
            <p className="text-sm tracking-[0.2em] text-emerald-600">使用提示</p>
            <div className="mt-4 grid gap-3">
              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-sm leading-6 text-slate-700">
                直接描述你不会的题目、想补的知识点或卡住的步骤，助手会优先结合当前课程资料给出解释。
              </div>
              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-sm leading-6 text-slate-700">
                当前课程已接入 {documents.length} 份学习资料。你可以继续追问「再简单一点」「给我一个例子」「帮我拆步骤」。
              </div>
            </div>
          </div>

          <div className="rounded-[1.75rem] border border-emerald-100 bg-white/92 p-5 shadow-sm">
            <p className="text-sm tracking-[0.2em] text-emerald-600">快捷提问</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {QUICK_QUESTIONS.map((item) => (
                <button
                  key={item}
                  className="rounded-full border border-emerald-100 bg-emerald-50 px-3 py-2 text-left text-xs text-emerald-800 transition hover:border-emerald-200 hover:bg-emerald-100"
                  onClick={() => setDraft(item)}
                  type="button"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-[1.75rem] border border-emerald-100 bg-white/92 p-5 shadow-sm">
            <p className="text-sm tracking-[0.2em] text-emerald-600">提问方式</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                className={`rounded-full px-4 py-2 text-sm ${
                  mode === "ask" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"
                }`}
                onClick={() => {
                  setMode("ask");
                  setDraft(t("knowledge_draft_ask"));
                }}
                type="button"
              >
                {t("knowledge_mode_ask")}
              </button>
              <button
                className={`rounded-full px-4 py-2 text-sm ${
                  mode === "search" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"
                }`}
                onClick={() => {
                  setMode("search");
                  setDraft(t("knowledge_draft_search"));
                }}
                type="button"
              >
                {t("knowledge_mode_search")}
              </button>
            </div>
          </div>
        </div>

        <div className="flex min-h-[640px] flex-col rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
          <div className="flex-1 space-y-4 overflow-y-auto pr-1">
            {messages.length > 0 ? (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={`rounded-3xl p-4 ${
                    message.role === "user"
                      ? "ml-12 bg-emerald-600 text-white"
                      : message.role === "search"
                        ? "mr-12 border border-slate-200 bg-slate-50 text-slate-800"
                        : "mr-12 border border-emerald-200 bg-emerald-50 text-slate-800"
                  }`}
                >
                  <p className="text-xs tracking-[0.2em] opacity-70">
                    {message.role === "user"
                      ? t("chat_role_user")
                      : message.role === "search"
                        ? t("chat_role_search")
                        : t("chat_role_assistant")}
                  </p>
                  <div className="mt-3 text-sm">
                    <MarkdownBody
                      content={message.content}
                      tone={message.role === "user" ? "inverted" : message.role === "search" ? "neutral" : "sky"}
                    />
                  </div>
                  {message.role === "assistant" ? (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs ${
                          message.grounded ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {message.grounded ? t("knowledge_grounded_yes") : t("knowledge_grounded_no")}
                      </span>
                      <button
                        className="rounded-full border border-emerald-200 bg-white px-3 py-1 text-xs text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50"
                        disabled={message.diagramStatus === "generating"}
                        onClick={() => void handleGenerateDiagram(message.id)}
                        type="button"
                      >
                        {message.diagramStatus === "generating"
                          ? t("knowledge_diagram_generating")
                          : message.diagramStatus === "done"
                            ? t("knowledge_diagram_regenerate")
                            : t("knowledge_diagram_generate")}
                      </button>
                    </div>
                  ) : null}
                  {message.role === "assistant" && message.diagramStatus === "failed" ? (
                    <p className="mt-3 text-xs text-rose-600">
                      {t("knowledge_diagram_failed", { value: mapDiagramError(message.diagramError || t("common_unknown")) })}
                    </p>
                  ) : null}
                  {message.role === "assistant" && message.diagramUrl ? (
                    <div className="mt-4 overflow-hidden rounded-2xl border border-emerald-200 bg-white">
                      <p className="border-b border-emerald-100 px-3 py-2 text-xs tracking-[0.2em] text-emerald-700">
                        {t("knowledge_diagram_title")}
                      </p>
                      {message.diagramKind ? (
                        <p className="border-b border-slate-100 px-3 py-2 text-xs text-slate-500">
                          {t("knowledge_diagram_source", { value: message.diagramKind })}
                        </p>
                      ) : null}
                      <img
                        alt={t("knowledge_diagram_title")}
                        className="h-auto w-full cursor-zoom-in"
                        onClick={() => setPreviewImage({ url: message.diagramUrl ?? "", title: t("knowledge_diagram_title") })}
                        src={message.diagramUrl}
                      />
                    </div>
                  ) : null}
                  {message.role === "assistant" && !message.grounded ? (
                    <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3">
                      <p className="text-xs tracking-[0.2em] text-amber-700">{t("knowledge_grounded_no")}</p>
                      <p className="mt-2 text-sm text-amber-800">{t("knowledge_followup_hint")}</p>
                    </div>
                  ) : null}
                  {message.meta && message.meta.length > 0 ? (
                    <div className="mt-4 rounded-2xl border border-slate-200 bg-white/90 p-3">
                      <p className="text-xs tracking-[0.2em] text-slate-500">{t("knowledge_sources")}</p>
                      <div className="mt-2 space-y-2">
                        {message.meta.map((item) => (
                          <p key={item} className="text-sm text-slate-700">
                            {item}
                          </p>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {message.sources && message.sources.length > 0 ? (
                    <div className="mt-4 rounded-2xl border border-slate-200 bg-white/90 p-3">
                      <p className="text-xs tracking-[0.2em] text-slate-500">{t("knowledge_structured_sources")}</p>
                      <div className="mt-2 space-y-2">
                        {message.sources.map((item) => (
                          <div key={`${item.chunk_id}-${item.document_id}`} className="rounded-2xl bg-slate-50 p-3 text-sm text-slate-700">
                            <p className="font-medium text-slate-900">{item.title}</p>
                            <p className="mt-1 text-xs text-slate-500">
                              {item.chapter} / {item.section} / chunk {item.chunk_id}
                            </p>
                            <p className="mt-2">{item.excerpt}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {message.evidence && message.evidence.length > 0 ? (
                    <div className="mt-4 rounded-2xl border border-slate-200 bg-white/90 p-3">
                      <p className="text-xs tracking-[0.2em] text-slate-500">{t("knowledge_evidence")}</p>
                      <div className="mt-2 space-y-2">
                        {message.evidence.map((item) => (
                          <p key={item} className="text-sm text-slate-700">
                            {item}
                          </p>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {message.evidenceMap && message.evidenceMap.length > 0 ? (
                    <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3">
                      <p className="text-xs tracking-[0.2em] text-emerald-700">{t("knowledge_evidence_map_title")}</p>
                      <div className="mt-2 space-y-2">
                        {message.evidenceMap.map((item) => (
                          <div key={`${message.id}-evidence-map-${item.index}`} className="rounded-2xl bg-white p-3 text-sm text-slate-700">
                            <p className="font-medium text-slate-900">
                              [{item.index}] {item.title}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                              {item.chapter} / {item.section} / chunk {item.chunk_id} / score {item.score}
                            </p>
                            <p className="mt-2">{t("knowledge_evidence_support")}: {item.support}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {message.role === "assistant" ? (
                    <div className="mt-4 rounded-2xl border border-slate-200 bg-white/90 p-3">
                      <p className="text-xs tracking-[0.2em] text-slate-500">{t("knowledge_answer_basis")}</p>
                      <p className="mt-2 text-sm text-slate-700">
                        {message.basisSummary || (message.grounded ? t("knowledge_basis_grounded") : t("knowledge_basis_limited"))}
                      </p>
                      {message.insufficiencyReason ? (
                        <p className="mt-2 text-xs text-amber-700">
                          {t("knowledge_insufficiency_reason", { value: message.insufficiencyReason })}
                        </p>
                      ) : null}
                      {message.llmFallback && message.llmError ? (
                        <p className="mt-2 text-xs text-amber-700">
                          {t("knowledge_llm_error", { value: mapLlmError(message.llmError) })}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ))
            ) : (
              <EmptyState
                title={t("knowledge_chat_title")}
                description={mode === "ask" ? t("knowledge_answer_placeholder") : t("knowledge_search_placeholder")}
              />
            )}
          </div>

          <form className="mt-6 space-y-4 border-t border-slate-200 pt-6" onSubmit={handleSubmit}>
            {streamProgress ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{streamProgress}</div>
            ) : null}
            <textarea
              className="min-h-28 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900"
              onChange={(event) => setDraft(event.target.value)}
              placeholder={mode === "ask" ? t("knowledge_input_ask") : t("knowledge_input_search")}
              value={draft}
            />
            <div className="flex justify-end">
              <button
                className="rounded-2xl bg-emerald-600 px-5 py-3 font-medium text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                disabled={!canSend}
                type="submit"
              >
                {sending ? `${t("knowledge_send")}...` : t("knowledge_send")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
    {previewImage ? (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
        onClick={() => setPreviewImage(null)}
        role="presentation"
      >
        <div className="relative max-h-[92vh] w-full max-w-6xl">
          <button
            className="absolute right-2 top-2 z-10 rounded-full bg-white/90 px-3 py-1 text-xs text-slate-700 hover:bg-white"
            onClick={() => setPreviewImage(null)}
            type="button"
          >
            {t("knowledge_preview_close")}
          </button>
          <img
            alt={previewImage.title}
            className="max-h-[92vh] w-full rounded-2xl object-contain"
            onClick={(event) => event.stopPropagation()}
            src={previewImage.url}
          />
        </div>
      </div>
    ) : null}
    </>
  );
}
