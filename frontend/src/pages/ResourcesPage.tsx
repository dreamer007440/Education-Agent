import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { useActiveProfile } from "../activeProfile";
import { api } from "../api";
import { trackLearningBehavior } from "../behaviorTracking";
import { EmptyState } from "../components/EmptyState";
import { MarkdownBody } from "../components/MarkdownBody";
import { PracticeQuizPanel } from "../components/PracticeQuizPanel";
import { StatusPanel } from "../components/StatusPanel";
import { saveBlob } from "../exportUtils";
import { useI18n } from "../i18n";
import { localizeEnglishText } from "../localization";
import {
  RESOURCE_TYPES,
  RESOURCE_TYPE_CONFIG,
  getResourceTypeLabel,
  getResourceTypeColor,
  getResourceTypeBgColor,
} from "../resourceTypeLabels";
import { ResourceTypeBadge } from "../components/ResourceTypeIcon";
import { getResourceReviewDisplay, isPendingTeacherReview } from "../resourceReview";
import { parsePptOutline, exportPptOutlineAsMarkdown, exportPptOutlineAsPdf } from "../exportUtils";
import {
  countStageCompletion,
  getResourceStatus,
  mergeProgressFromBehaviors,
  setResourceProgress,
  statusLabel,
  statusTone,
} from "../resourceProgress";
import type { DiagramModelConfig, LearningBehavior, LearningResource } from "../types";

function containsAnyKeyword(text: string, keywords: readonly string[]) {
  return keywords.some((keyword) => text.includes(keyword));
}

const TEXT_DOWNLOAD_TYPES = new Set([
  "lesson_note",
  "reading",
  "exercise",
  "quiz",
  "code_case",
  "ppt_outline",
  "practice_project",
]);

function parseResourceMeta(metaJson: string) {
  try {
    const parsed = JSON.parse(metaJson) as {
      llm_fallback?: boolean;
      llm_error?: string | null;
      llm_mode?: string;
      asset_url?: string;
      asset_ready?: boolean;
      asset_type?: string;
      asset_kind?: string;
      diagram_error?: string | null;
      diagram_retries?: number;
      diagram_provider?: string;
      diagram_model?: string;
      video_draft_ready?: boolean;
      video_draft_json_url?: string;
      video_draft_markdown_url?: string;
      video_draft_error?: string | null;
      video_draft_retries?: number;
      video_draft_model?: string;
      video_draft_payload?: {
        title?: string;
        estimated_duration_sec?: number;
        scenes?: Array<{
          id?: number;
          title?: string;
          narration_zh?: string;
          visual_hint?: string;
          duration_sec?: number;
          key_takeaway?: string;
        }>;
      };
      source_chunks?: Array<{ title?: string; chunk_id?: number; excerpt?: string }>;
      recommendation_reasons?: string[];
      recommendation?: {
        recommendation_id?: string;
        strategy_version?: string;
        rank?: number;
        total_score?: number;
        feature_scores?: Record<string, number>;
        reasons?: string[];
      };
      matched_profile_signals?: string[];
      resource_role_in_loop?: string;
      profile_version?: number;
      stage_alignment?: { stage?: number; focus?: string; objective?: string };
      evidence_trace?: { evidence_count?: number; evidence_confidence?: number; top_titles?: string[] };
      safety_summary?: { status?: string; blocked?: boolean; message?: string };
      teacher_review_note?: string;
      teacher_review_at?: string;
      markdown_file_url?: string;
      markdown_file_ready?: boolean;
      document_file_url?: string;
      document_file_ready?: boolean;
      document_file_format?: string;
      document_file_error?: string | null;
      ppt_file_url?: string;
      ppt_file_ready?: boolean;
      ppt_generation_status?: string;
      ppt_generation_error?: string | null;
      ppt_total_pages?: number;
    };
    return {
      llmFallback: Boolean(parsed.llm_fallback),
      llmError: parsed.llm_error ?? null,
      llmMode: parsed.llm_mode ?? (parsed.llm_fallback ? "template_fallback" : "llm_generated"),
      assetUrl: parsed.asset_url ?? "",
      assetReady: Boolean(parsed.asset_ready),
      assetType: parsed.asset_type ?? "",
      assetKind: parsed.asset_kind ?? "",
      diagramError: parsed.diagram_error ?? null,
      diagramRetries: typeof parsed.diagram_retries === "number" ? parsed.diagram_retries : 0,
      diagramProvider: parsed.diagram_provider ?? "",
      diagramModel: parsed.diagram_model ?? "",
      videoDraftReady: Boolean(parsed.video_draft_ready),
      videoDraftJsonUrl: parsed.video_draft_json_url ?? "",
      videoDraftMarkdownUrl: parsed.video_draft_markdown_url ?? "",
      videoDraftError: parsed.video_draft_error ?? null,
      videoDraftRetries: typeof parsed.video_draft_retries === "number" ? parsed.video_draft_retries : 0,
      videoDraftModel: parsed.video_draft_model ?? "",
      videoDraftPayload:
        parsed.video_draft_payload && typeof parsed.video_draft_payload === "object" ? parsed.video_draft_payload : undefined,
      sourceChunks: Array.isArray(parsed.source_chunks) ? parsed.source_chunks : [],
      recommendationReasons: Array.isArray(parsed.recommendation_reasons) ? parsed.recommendation_reasons : [],
      recommendation:
        parsed.recommendation && typeof parsed.recommendation === "object"
          ? {
              recommendationId: parsed.recommendation.recommendation_id ?? "",
              strategyVersion: parsed.recommendation.strategy_version ?? "",
              rank: typeof parsed.recommendation.rank === "number" ? parsed.recommendation.rank : null,
              totalScore: typeof parsed.recommendation.total_score === "number" ? parsed.recommendation.total_score : null,
              featureScores:
                parsed.recommendation.feature_scores && typeof parsed.recommendation.feature_scores === "object"
                  ? parsed.recommendation.feature_scores
                  : {},
              reasons: Array.isArray(parsed.recommendation.reasons) ? parsed.recommendation.reasons : [],
            }
          : null,
      matchedProfileSignals: Array.isArray(parsed.matched_profile_signals) ? parsed.matched_profile_signals : [],
      resourceRoleInLoop: parsed.resource_role_in_loop ?? "",
      profileVersion: typeof parsed.profile_version === "number" ? parsed.profile_version : null,
      stageAlignment: parsed.stage_alignment ?? null,
      evidenceTrace: parsed.evidence_trace ?? {},
      safetySummary: parsed.safety_summary ?? null,
      teacherReviewNote: parsed.teacher_review_note ?? "",
      teacherReviewAt: parsed.teacher_review_at ?? "",
      markdownFileUrl: parsed.markdown_file_url ?? "",
      markdownFileReady: Boolean(parsed.markdown_file_ready),
      documentFileUrl: parsed.document_file_url ?? "",
      documentFileReady: Boolean(parsed.document_file_ready),
      documentFileFormat: parsed.document_file_format ?? "docx",
      documentFileError: parsed.document_file_error ?? null,
      pptFileUrl: parsed.ppt_file_url ?? "",
      pptFileReady: Boolean(parsed.ppt_file_ready),
      pptGenerationStatus: parsed.ppt_generation_status ?? "",
      pptGenerationError: parsed.ppt_generation_error ?? null,
      pptTotalPages: typeof parsed.ppt_total_pages === "number" ? parsed.ppt_total_pages : null,
    };
  } catch {
    return {
      llmFallback: false,
      llmError: null,
      llmMode: "llm_generated",
      assetUrl: "",
      assetReady: false,
      assetType: "",
      assetKind: "",
      diagramError: null,
      diagramRetries: 0,
      diagramProvider: "",
      diagramModel: "",
      videoDraftReady: false,
      videoDraftJsonUrl: "",
      videoDraftMarkdownUrl: "",
      videoDraftError: null,
      videoDraftRetries: 0,
      videoDraftModel: "",
      videoDraftPayload: undefined as
        | {
            title?: string;
            estimated_duration_sec?: number;
            scenes?: Array<{
              id?: number;
              title?: string;
              narration_zh?: string;
              visual_hint?: string;
              duration_sec?: number;
              key_takeaway?: string;
            }>;
          }
        | undefined,
      sourceChunks: [] as Array<{ title?: string; chunk_id?: number; excerpt?: string }>,
      recommendationReasons: [] as string[],
      recommendation: null as
        | {
            recommendationId: string;
            strategyVersion: string;
            rank: number | null;
            totalScore: number | null;
            featureScores: Record<string, number>;
            reasons: string[];
          }
        | null,
      matchedProfileSignals: [] as string[],
      resourceRoleInLoop: "",
      profileVersion: null as number | null,
      stageAlignment: null as { stage?: number; focus?: string; objective?: string } | null,
      evidenceTrace: {} as { evidence_count?: number; evidence_confidence?: number; top_titles?: string[] },
      safetySummary: null as { status?: string; blocked?: boolean; message?: string } | null,
      teacherReviewNote: "",
      teacherReviewAt: "",
      markdownFileUrl: "",
      markdownFileReady: false,
      documentFileUrl: "",
      documentFileReady: false,
      documentFileFormat: "docx",
      documentFileError: null,
      pptFileUrl: "",
      pptFileReady: false,
      pptGenerationStatus: "",
      pptGenerationError: null,
      pptTotalPages: null,
    };
  }
}

export function ResourcesPage() {
  const { t, language } = useI18n();
  const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string> }).env;
  const [searchParams] = useSearchParams();
  const { activeProfileId, setActiveProfileId } = useActiveProfile();
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [expandedIds, setExpandedIds] = useState<number[]>([]);
  const [rawContentExpandedIds, setRawContentExpandedIds] = useState<number[]>([]);
  const [detailsExpandedIds, setDetailsExpandedIds] = useState<number[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [sourceExpandedIds, setSourceExpandedIds] = useState<number[]>([]);
  const [behaviors, setBehaviors] = useState<LearningBehavior[]>([]);
  const [progressTick, setProgressTick] = useState(0);
  const initialTypeFilter = searchParams.get("resource_type") || "all";
  const initialStageFilter = Number(searchParams.get("stage") || 0);
  const initialProgressFilter = searchParams.get("status") === "incomplete" ? "incomplete" : "all";
  const focusResourceId = Number(searchParams.get("resource_id") || 0);
  const [typeFilter, setTypeFilter] = useState(initialTypeFilter);
  const [stageFilter, setStageFilter] = useState<number | null>(initialStageFilter > 0 ? initialStageFilter : null);
  const [progressFilter, setProgressFilter] = useState<"all" | "incomplete">(initialProgressFilter);
  const [reviewFilter, setReviewFilter] = useState<"all" | "needs_attention">("all");
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState<string[]>([]);
  const [generationPercent, setGenerationPercent] = useState(0);
  const [generationSubtask, setGenerationSubtask] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [diagramBusyId, setDiagramBusyId] = useState<number | null>(null);
  const [diagramProgress, setDiagramProgress] = useState<number>(0);
  const [diagramAttempt, setDiagramAttempt] = useState<number>(0);
  const [diagramMaxRetries, setDiagramMaxRetries] = useState<number>(3);
  const [diagramEngine, setDiagramEngine] = useState<string | null>(null);
  const [diagramProgressMessage, setDiagramProgressMessage] = useState<string | null>(null);
  const [diagramComparisonMode, setDiagramComparisonMode] = useState<boolean>(false);
  const [diagramComparisonData, setDiagramComparisonData] = useState<{
    structuredUrl: string | null;
    ttiUrl: string | null;
    structuredPros: string[];
    ttiPros: string[];
  } | null>(null);
  const [diagramModelConfig, setDiagramModelConfig] = useState<DiagramModelConfig | null>(null);
  const [selectedDiagramProvider, setSelectedDiagramProvider] = useState<"spark_tti" | "hidream">("spark_tti");
  const [videoDraftBusyId, setVideoDraftBusyId] = useState<number | null>(null);
  const [documentBusyId, setDocumentBusyId] = useState<number | null>(null);
  const [pptBusyId, setPptBusyId] = useState<number | null>(null);
  const [enrichingDocuments, setEnrichingDocuments] = useState(false);
  const [generationTaskStatus, setGenerationTaskStatus] = useState<
    Record<number, { kind: "diagram" | "video"; status: "idle" | "generating" | "retrying" | "completed" | "failed"; note: string }>
  >({});
  const [selectedResourceId, setSelectedResourceId] = useState<number | null>(null);
  const [previewImage, setPreviewImage] = useState<{ url: string; title: string } | null>(null);
  const [storyboardPreview, setStoryboardPreview] = useState<{
    title: string;
    durationSec: number;
    scenes: Array<{
      id: number;
      title: string;
      narration: string;
      visualHint: string;
      durationSec: number;
      keyTakeaway: string;
    }>;
    sceneIndex: number;
  } | null>(null);
  const [pptPreviewId, setPptPreviewId] = useState<number | null>(null);
  const [pptCurrentPage, setPptCurrentPage] = useState(0);
  const openedAtRef = useRef<Record<number, number>>({});
  const backendOrigin =
    (typeof import.meta !== "undefined" && viteEnv?.VITE_API_BASE_URL
      ? String(viteEnv.VITE_API_BASE_URL)
      : typeof window !== "undefined"
        ? window.location.origin
        : "") || "";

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

  function mapGenerationStage(stage?: string, fallback?: string) {
    if (stage === "validating") return t("resources_stage_validating");
    if (stage === "planning") return t("resources_stage_planning");
    if (stage === "generating") return t("resources_stage_generating");
    if (stage === "reviewing") return t("resources_stage_reviewing");
    return fallback ?? "";
  }

  function mapImageError(errorValue?: string | null) {
    if (!errorValue) return t("common_unknown");
    const normalized = errorValue.toLowerCase();
    if (normalized.includes("image_generation_not_available")) return t("resources_image_error_not_available");
    if (normalized.includes("image_http_401") || normalized.includes("hmac") || normalized.includes("unauthorized")) {
      return t("resources_image_error_auth");
    }
    if (normalized.includes("urlerror") || normalized.includes("ssl") || normalized.includes("timed out")) {
      return t("resources_image_error_network");
    }
    return errorValue;
  }

  const loadResources = useCallback(async () => {
    try {
      setLoading(true);
      if (activeProfileId == null) {
        const profileData = await api.listProfiles();
        if (profileData.length > 0) {
          setActiveProfileId(profileData[profileData.length - 1].id);
        }
        return;
      }

      const [resourceData, recommendedData, behaviorData] = await Promise.all([
        api.listResources(activeProfileId),
        api.listRecommendedResources(activeProfileId),
        api.listLearningBehaviors(activeProfileId),
      ]);
      const recommendedIds = new Set(recommendedData.map((item) => item.id));
      const mergedResourceData = [
        ...recommendedData,
        ...resourceData.filter((item) => !recommendedIds.has(item.id)),
      ];
      setResources((current) => {
        if (mergedResourceData.length === 0 && generating && current.length > 0) {
          return current;
        }
        return mergedResourceData;
      });
      mergeProgressFromBehaviors(activeProfileId, behaviorData);
      setBehaviors(behaviorData);
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t("resources_error_load"));
    } finally {
      setLoading(false);
    }
  }, [activeProfileId, generating, setActiveProfileId, t]);

  useEffect(() => {
    void loadResources();
  }, [loadResources]);

  useEffect(() => {
    api
      .getDiagramModelConfig()
      .then((config) => {
        setDiagramModelConfig(config);
        setSelectedDiagramProvider(config.default_provider);
      })
      .catch(() => {
        setDiagramModelConfig(null);
      });
  }, []);

  useEffect(() => {
    const profileFromQuery = Number(searchParams.get("profile_id") || 0);
    if (profileFromQuery > 0 && activeProfileId !== profileFromQuery) {
      setActiveProfileId(profileFromQuery);
    }
  }, [activeProfileId, searchParams, setActiveProfileId]);

  const activeResources =
    activeProfileId == null ? [] : resources.filter((resource) => resource.profile_id === activeProfileId);

  useEffect(() => {
    if (focusResourceId <= 0 || loading || activeResources.length === 0) {
      return;
    }
    const target = activeResources.find((item) => item.id === focusResourceId);
    if (!target) {
      return;
    }
    setExpandedIds((current) => (current.includes(focusResourceId) ? current : [...current, focusResourceId]));
    if (stageFilter !== null && stageFilter !== target.target_stage) {
      setStageFilter(null);
    }
    const timer = window.setTimeout(() => {
      document.getElementById(`resource-card-${focusResourceId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [activeResources, focusResourceId, loading, stageFilter]);

  const treeTopicKeywords = useMemo(
    () =>
      language === "zh"
        ? (["树", "二叉树", "遍历", "递归", "tree", "binary"] as const)
        : (["tree", "binary tree", "bst", "traversal", "recursion"] as const),
    [language]
  );

  const filteredResources = useMemo(() => {
    return activeResources.filter((resource) => {
      if (typeFilter !== "all" && resource.resource_type !== typeFilter) {
        return false;
      }
      if (stageFilter != null && resource.target_stage !== stageFilter) {
        return false;
      }
      if (
        progressFilter === "incomplete" &&
        getResourceStatus(activeProfileId, resource.id, behaviors) === "completed"
      ) {
        return false;
      }
      if (reviewFilter === "needs_attention" && !getResourceReviewDisplay(resource.review_status).needsAttention) {
        return false;
      }
      return true;
    });
  }, [activeProfileId, activeResources, behaviors, progressFilter, reviewFilter, stageFilter, typeFilter]);

  useEffect(() => {
    if (focusResourceId > 0) {
      setSelectedResourceId(focusResourceId);
      return;
    }
    if (filteredResources.length === 0) {
      setSelectedResourceId(null);
      return;
    }
    setSelectedResourceId((current) => {
      if (current != null && filteredResources.some((item) => item.id === current)) {
        return current;
      }
      return filteredResources[0]?.id ?? null;
    });
  }, [filteredResources, focusResourceId]);

  const needsAttentionCount = useMemo(
    () => activeResources.filter((item) => getResourceReviewDisplay(item.review_status).needsAttention).length,
    [activeResources]
  );

  const pendingReviewCount = useMemo(
    () => activeResources.filter((item) => isPendingTeacherReview(item.review_status)).length,
    [activeResources]
  );

  const focusedStageCompletion = useMemo(() => {
    if (activeProfileId == null || stageFilter == null) {
      return null;
    }
    return countStageCompletion(activeProfileId, stageFilter, activeResources, behaviors);
  }, [activeProfileId, activeResources, behaviors, stageFilter]);

  const selectedResources = filteredResources.filter((resource) => selectedIds.includes(resource.id));
  const resourceCountByType = useMemo(() => {
    return RESOURCE_TYPES.reduce<Record<string, number>>((acc, type) => {
      acc[type] = activeResources.filter((resource) => resource.resource_type === type).length;
      return acc;
    }, {});
  }, [activeResources]);

  const recommendationReasons = useMemo(() => {
    return filteredResources.reduce<Record<number, string[]>>((acc, resource) => {
      const meta = parseResourceMeta(resource.resource_meta_json);
      const reasons: string[] = [];
      const summary = `${resource.title} ${resource.summary} ${resource.content}`.toLowerCase();

      if (meta.recommendationReasons.length > 0) {
        acc[resource.id] = meta.recommendationReasons;
        return acc;
      }

      if (containsAnyKeyword(summary, treeTopicKeywords)) {
        reasons.push(t("resources_reason_weak"));
      }
      if (resource.resource_type === "exercise") {
        reasons.push(t("resources_reason_practice"));
      }
      if (resource.resource_type === "code_case") {
        reasons.push(t("resources_reason_code"));
      }
      if (resource.resource_type === "mindmap") {
        reasons.push(t("resources_reason_structure"));
      }
      if (resource.resource_type === "practice_project") {
        reasons.push("项目化实践，强化学以致用");
      }
      if (reasons.length === 0) {
        reasons.push(t("resources_reason_general"));
      }

      acc[resource.id] = reasons;
      return acc;
    }, {});
  }, [filteredResources, t, treeTopicKeywords]);

  function getLoopRoleLabel(role?: string) {
    if (role === "explain") {
      return t("resources_loop_role_explain");
    }
    if (role === "practice") {
      return t("resources_loop_role_practice");
    }
    if (role === "verify") {
      return t("resources_loop_role_verify");
    }
    return "-";
  }

  function mapGenerationSubtask(subtask?: string | null) {
    if (!subtask) {
      return null;
    }
    if (subtask === "grounded_package_ready") {
      return "资源包已就绪";
    }
    if (subtask === "portrait_and_context_check") {
      return "画像与上下文校验";
    }
    if (subtask === "stage_path_planning") {
      return "阶段路径规划";
    }
    if (subtask === "resource_bundle_generation") {
      return "资源包生成";
    }
    if (subtask === "safety_review_and_packaging") {
      return "安全审查与打包";
    }
    return null;
  }

  function getExplainabilityCopy() {
    return {
      title: "为什么推荐给你",
      loopRole: "资源作用",
      stageObjective: t("resources_explainability_stage_objective"),
      matchedSignals: "匹配到的学习特点",
      noSignals: "当前暂无额外匹配标签",
    };
  }

  useEffect(() => {
    setSelectedIds((current) => {
      const next = current.filter((id) => activeResources.some((resource) => resource.id === id));
      if (next.length === current.length && next.every((id, index) => id === current[index])) {
        return current;
      }
      return next;
    });
  }, [activeResources]);

  function toggleDetails(resourceId: number) {
    setDetailsExpandedIds((current) =>
      current.includes(resourceId) ? current.filter((id) => id !== resourceId) : [...current, resourceId]
    );
  }

  function markResourceComplete(resource: LearningResource) {
    if (activeProfileId == null) {
      return;
    }
    const eventType =
      resource.resource_type === "quiz"
        ? "quiz_submit"
        : resource.resource_type === "exercise" || resource.resource_type === "code_case"
          ? "practice_complete"
          : "lesson_complete";

    setResourceProgress(activeProfileId, resource.id, {
      status: "completed",
      completedAt: new Date().toISOString(),
      score: 85,
    });
    trackLearningBehavior({
      profileId: activeProfileId,
      eventType,
      stage: resource.target_stage,
      score: 85,
      engagementLevel: "high",
      note: `resource_complete:${resource.id}:${resource.resource_type}:${resource.title}`,
      triggerAdjustment: eventType === "quiz_submit",
    });
    setProgressTick((value) => value + 1);
    setActionMessage(`已标记「${localizeEnglishText(resource.title)}」为完成。`);
  }

  async function sendRecommendationFeedback(
    resource: LearningResource,
    feedbackType: "resource_too_hard" | "resource_too_easy" | "resource_irrelevant" | "resource_format_dislike",
    label: string
  ) {
    if (activeProfileId == null) {
      return;
    }
    const meta = parseResourceMeta(resource.resource_meta_json);
    try {
      await api.createRecommendationFeedback(resource.id, {
        profile_id: activeProfileId,
        feedback_type: feedbackType,
        recommendation_id: meta.recommendation?.recommendationId ?? null,
        note: label,
      });
      setActionMessage(`已记录反馈：${label}。系统会在后续推荐中降低该资源优先级。`);
      await loadResources();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "推荐反馈提交失败，请稍后重试。");
    }
  }

  function toggleExpanded(resourceId: number) {
    setExpandedIds((current) => {
      const alreadyExpanded = current.includes(resourceId);
      const resource = activeResources.find((item) => item.id === resourceId);
      if (alreadyExpanded) {
        const openedAt = openedAtRef.current[resourceId];
        delete openedAtRef.current[resourceId];
        setRawContentExpandedIds((ids) => ids.filter((id) => id !== resourceId));
        trackLearningBehavior({
          profileId: activeProfileId,
          eventType: "resource_open",
          stage: resource?.target_stage ?? 1,
          durationMinutes: openedAt ? (Date.now() - openedAt) / 60000 : 0,
          note: resource ? `resource_open:${resource.resource_type}:${resource.title}` : "resource_open",
        });
        return current.filter((id) => id !== resourceId);
      }
      openedAtRef.current[resourceId] = Date.now();
      return [...current, resourceId];
    });
  }

  function exportMarkdown(resource: LearningResource) {
    const markdown = `# ${resource.title}

> 资源类型: ${getResourceTypeLabel(resource.resource_type, "zh", t)}
> 画像编号: ${resource.profile_id}

## 摘要

${resource.summary}

## 内容

${resource.content}

## 来源引用

${resource.source_refs}
`;
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${resource.title.replace(/[\\/:*?"<>|]/g, "-")}.md`;
    link.click();
    URL.revokeObjectURL(url);
    trackLearningBehavior({
      profileId: activeProfileId,
      eventType: "resource_export",
      stage: resource.target_stage,
      note: `resource_export:${resource.resource_type}:${resource.title}`,
    });
    setActionMessage(t("resources_exported", { title: resource.title }));
  }

  async function downloadResourceDocument(
    resource: LearningResource,
    format: "docx" | "markdown" | "asset" | "pptx"
  ) {
    const fallbackSuffix = format === "docx" ? ".docx" : format === "markdown" ? ".md" : ".png";
    const fallbackName = `${resource.title.replace(/[\\/:*?"<>|]/g, "-")}${fallbackSuffix}`;
    try {
      setDocumentBusyId(resource.id);
      setError(null);
      let { blob, filename } = await api.downloadResourceFile(resource.id, format, fallbackName);
      if (format === "docx" && blob.size === 0) {
        throw new Error("Word 文件尚未生成");
      }
      saveBlob(blob, filename);
      trackLearningBehavior({
        profileId: activeProfileId,
        eventType: "resource_export",
        stage: resource.target_stage,
        note: `resource_download:${format}:${resource.resource_type}:${resource.title}`,
      });
      if (format === "docx") {
        setActionMessage(t("resources_downloaded_word", { title: resource.title }));
      } else if (format === "markdown") {
        setActionMessage(t("resources_downloaded_markdown", { title: resource.title }));
      } else if (format === "pptx") {
        setActionMessage(t("resources_downloaded_ppt", { title: resource.title }));
      } else {
        setActionMessage(t("resources_downloaded_asset", { title: resource.title }));
      }
    } catch (requestError) {
      try {
        if (format === "pptx") {
          throw requestError;
        }
        await api.generateResourceDocument(resource.id);
        const retry = await api.downloadResourceFile(resource.id, format, fallbackName);
        saveBlob(retry.blob, retry.filename);
        setActionMessage(
          format === "docx"
            ? t("resources_downloaded_word", { title: resource.title })
            : t("resources_downloaded_markdown", { title: resource.title })
        );
      } catch (retryError) {
        setError(retryError instanceof Error ? retryError.message : String(retryError));
      }
    } finally {
      setDocumentBusyId(null);
    }
  }

  async function handleGenerateOrDownloadPpt(resource: LearningResource) {
    const meta = parseResourceMeta(resource.resource_meta_json);
    if (meta.pptFileReady) {
      await downloadResourceDocument(resource, "pptx");
      return;
    }
    try {
      setPptBusyId(resource.id);
      setError(null);
      setActionMessage(t("resources_generating_ppt"));
      const result = await api.generatePptFile(resource.id);
      if (!result.ok || !result.ppt_file_ready) {
        throw new Error(result.error ?? "PPT 生成失败");
      }
      await loadResources();
      const retry = await api.downloadResourceFile(
        resource.id,
        "pptx",
        `${resource.title.replace(/[\\/:*?"<>|]/g, "-")}.pptx`
      );
      saveBlob(retry.blob, retry.filename);
      trackLearningBehavior({
        profileId: activeProfileId,
        eventType: "resource_export",
        stage: resource.target_stage,
        note: `resource_download:pptx:${resource.resource_type}:${resource.title}`,
      });
      setActionMessage(
        t("resources_ppt_generated", { title: resource.title, pages: result.total_pages ?? meta.pptTotalPages ?? "?" })
      );
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : String(requestError));
    } finally {
      setPptBusyId(null);
    }
  }

  async function handleEnrichDocuments() {
    if (activeProfileId == null) {
      return;
    }
    try {
      setEnrichingDocuments(true);
      setError(null);
      const result = await api.enrichResourceDocuments(activeProfileId);
      const refreshed = await api.listResources(activeProfileId);
      setResources(refreshed);
      setActionMessage(t("resources_enrich_documents_done", { count: result.processed }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : String(requestError));
    } finally {
      setEnrichingDocuments(false);
    }
  }

  function exportAllMarkdown() {
    if (activeResources.length === 0) {
      return;
    }

    const markdown = activeResources
      .map(
        (resource, index) => `# ${index + 1}. ${resource.title}

> 资源类型: ${getResourceTypeLabel(resource.resource_type, "zh", t)}
> 画像编号: ${resource.profile_id}

## 摘要

${resource.summary}

## 内容

${resource.content}

## 来源引用

${resource.source_refs}
`
      )
      .join("\n\n---\n\n");

    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `资源包-${activeProfileId ?? "未选择画像"}-全部资源.md`;
    link.click();
    URL.revokeObjectURL(url);
    trackLearningBehavior({
      profileId: activeProfileId,
      eventType: "resource_export",
      stage: stageFilter ?? 1,
      note: `resource_export:bundle:${activeResources.length}`,
    });
    setActionMessage(t("resources_export_all_done", { count: activeResources.length }));
  }

  function toggleSelected(resourceId: number) {
    setSelectedIds((current) =>
      current.includes(resourceId) ? current.filter((id) => id !== resourceId) : [...current, resourceId]
    );
  }

  function toggleSource(resourceId: number) {
    setSourceExpandedIds((current) =>
      current.includes(resourceId) ? current.filter((id) => id !== resourceId) : [...current, resourceId]
    );
  }

  function exportSelectedMarkdown() {
    if (selectedResources.length === 0) {
      return;
    }

    const markdown = selectedResources
      .map(
        (resource, index) => `# ${index + 1}. ${resource.title}

> 资源类型: ${getResourceTypeLabel(resource.resource_type, "zh", t)}
> 画像编号: ${resource.profile_id}

## 摘要

${resource.summary}

## 内容

${resource.content}

## 来源引用

${resource.source_refs}
`
      )
      .join("\n\n---\n\n");

    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `资源包-${activeProfileId ?? "未选择画像"}-已选资源.md`;
    link.click();
    URL.revokeObjectURL(url);
    trackLearningBehavior({
      profileId: activeProfileId,
      eventType: "resource_export",
      stage: stageFilter ?? 1,
      note: `resource_export:selected:${selectedResources.length}`,
    });
    setActionMessage(t("resources_export_selected_done", { count: selectedResources.length }));
  }

  async function openStoryboardPreview(resource: LearningResource) {
    const meta = parseResourceMeta(resource.resource_meta_json);
    let payload = meta.videoDraftPayload;
    if (!payload && meta.videoDraftJsonUrl) {
      const response = await fetch(
        meta.videoDraftJsonUrl.startsWith("http") ? meta.videoDraftJsonUrl : `${backendOrigin}${meta.videoDraftJsonUrl}`
      );
      if (!response.ok) {
        throw new Error(`${t("resources_error_video_draft")} (${response.status})`);
      }
      payload = (await response.json()) as typeof meta.videoDraftPayload;
    }
    if (!payload?.scenes || payload.scenes.length === 0) {
      throw new Error(t("resources_error_video_draft"));
    }
    setStoryboardPreview({
      title: payload.title || resource.title,
      durationSec: Number(payload.estimated_duration_sec ?? 0),
      sceneIndex: 0,
      scenes: payload.scenes.map((scene, index) => ({
        id: Number(scene.id ?? index + 1),
        title: String(scene.title ?? `第 ${index + 1} 幕`),
        narration: String(scene.narration_zh ?? ""),
        visualHint: String(scene.visual_hint ?? ""),
        durationSec: Number(scene.duration_sec ?? 20),
        keyTakeaway: String(scene.key_takeaway ?? ""),
      })),
    });
  }

  async function handleGenerateKnowledgeDiagram(resourceId: number) {
    try {
      setDiagramBusyId(resourceId);
      setDiagramProgress(0);
      setDiagramAttempt(0);
      setDiagramMaxRetries(3);
      setDiagramEngine(null);
      setDiagramProgressMessage(null);
      setDiagramComparisonMode(false);
      setDiagramComparisonData(null);
      setError(null);
      setGenerationTaskStatus((current) => ({
        ...current,
        [resourceId]: { kind: "diagram", status: "generating", note: t("resources_task_generating") },
      }));

      const provider = diagramModelConfig?.student_choice_enabled
        ? selectedDiagramProvider
        : diagramModelConfig?.default_provider;

      const response = await fetch(
        `${backendOrigin.replace(/\/$/, "")}/api/resources/${resourceId}/diagram-stream`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(provider ? { provider } : {}),
            force_tti: false,
          }),
        }
      );

      if (!response.ok || !response.body) {
        throw new Error(`流式请求失败：${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      let finalResult: {
        ok?: boolean;
        asset_url?: string;
        asset_kind?: string;
        provider?: string;
        diagram_engine?: string;
        retries_used?: number;
        error?: string;
      } | null = null;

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
          const payload = rawEvent
            .split("\n")
            .find((line) => line.startsWith("data:"))
            ?.replace("data:", "")
            .trim();
          if (!eventType || !payload) continue;

          const parsed = JSON.parse(payload) as Record<string, unknown>;

          if (eventType === "progress") {
            if (typeof parsed.progress_percent === "number") {
              setDiagramProgress(parsed.progress_percent);
            }
            if (typeof parsed.attempt === "number") {
              setDiagramAttempt(parsed.attempt);
            }
            if (typeof parsed.max_retries === "number") {
              setDiagramMaxRetries(parsed.max_retries);
            }
            if (typeof parsed.engine === "string") {
              setDiagramEngine(parsed.engine);
            }
            if (typeof parsed.message === "string") {
              setDiagramProgressMessage(parsed.message);
            }
            setGenerationTaskStatus((current) => ({
              ...current,
              [resourceId]: {
                kind: "diagram",
                status: typeof parsed.attempt === "number" && parsed.attempt > 0 ? "retrying" : "generating",
                note: typeof parsed.message === "string" ? parsed.message : t("resources_task_generating"),
              },
            }));
          }

          if (eventType === "result") {
            finalResult = parsed as typeof finalResult;
            setDiagramProgress(100);
          }

          if (eventType === "error") {
            finalResult = { ok: false, error: typeof parsed.error === "string" ? parsed.error : "unknown" };
          }
        }
      }

      if (finalResult?.ok && finalResult.asset_url) {
        const resource = activeResources.find((item) => item.id === resourceId);
        trackLearningBehavior({
          profileId: activeProfileId,
          eventType: "diagram_generate",
          stage: resource?.target_stage ?? 1,
          note: resource ? `diagram_generate:${resource.title}` : "diagram_generate",
        });
        if (finalResult.diagram_engine === "structured" || finalResult.provider === "structured_svg") {
          setActionMessage("当前仍返回结构化导图，请检查讯飞图像接口配置或切换图解主路径为 TTI。");
        } else {
          setActionMessage(
            t("resources_diagram_success", { retries: finalResult.retries_used ?? 0 }) +
              `（${finalResult.provider ?? "未知通道"}）`
          );
        }
        setGenerationTaskStatus((current) => ({
          ...current,
          [resourceId]: {
            kind: "diagram",
            status: "completed",
            note: t("resources_task_completed_with_retries", { retries: finalResult?.retries_used ?? 0 }),
          },
        }));
      } else {
        const errorMsg = finalResult?.error ?? t("resources_task_failed");
        setGenerationTaskStatus((current) => ({
          ...current,
          [resourceId]: {
            kind: "diagram",
            status: "failed",
            note: errorMsg,
          },
        }));
        setActionMessage(
          t("resources_diagram_failed", {
            error: mapImageError(errorMsg),
            retries: finalResult?.retries_used ?? 0,
          })
        );
      }

      await loadResources();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t("resources_error_diagram"));
      setGenerationTaskStatus((current) => ({
        ...current,
        [resourceId]: {
          kind: "diagram",
          status: "failed",
          note: requestError instanceof Error ? requestError.message : t("resources_task_failed"),
        },
      }));
    } finally {
      setDiagramBusyId(null);
      setDiagramProgress(0);
      setDiagramProgressMessage(null);
    }
  }

  function openDiagramComparison(structuredUrl: string | null, ttiUrl: string | null) {
    setDiagramComparisonData({
      structuredUrl,
      ttiUrl,
      structuredPros: ["渲染速度快，无需外部 API", "精确反映知识结构关系", "可离线生成，稳定性高"],
      ttiPros: ["视觉效果更精美", "图文并茂，适合展示", "适合社交媒体分享"],
    });
    setDiagramComparisonMode(true);
  }

  async function handleGenerateVideoDraft(resourceId: number) {
    try {
      setVideoDraftBusyId(resourceId);
      setError(null);
      setGenerationTaskStatus((current) => ({
        ...current,
        [resourceId]: { kind: "video", status: "generating", note: t("resources_task_generating") },
      }));
      const result = await api.generateVideoDraft(resourceId);
      if (result.ok && result.json_url && result.markdown_url) {
        const resource = activeResources.find((item) => item.id === resourceId);
        trackLearningBehavior({
          profileId: activeProfileId,
          eventType: "video_draft_generate",
          stage: resource?.target_stage ?? 1,
          note: resource ? `video_draft_generate:${resource.title}` : "video_draft_generate",
        });
        setActionMessage(
          t("resources_video_draft_success", { retries: result.retries_used }) + `（${result.model_used ?? "未知模型"}）`
        );
        setGenerationTaskStatus((current) => ({
          ...current,
          [resourceId]: {
            kind: "video",
            status: "completed",
            note: t("resources_task_completed_with_retries", { retries: result.retries_used }),
          },
        }));
      } else {
        setGenerationTaskStatus((current) => ({
          ...current,
          [resourceId]: {
            kind: "video",
            status: result.retries_used > 0 ? "retrying" : "failed",
            note: result.error ?? t("resources_task_failed"),
          },
        }));
        setActionMessage(
          t("resources_video_draft_failed", {
            error: result.error ?? t("common_unknown"),
            retries: result.retries_used,
          })
        );
      }
      await loadResources();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t("resources_error_video_draft"));
      setGenerationTaskStatus((current) => ({
        ...current,
        [resourceId]: {
          kind: "video",
          status: "failed",
          note: requestError instanceof Error ? requestError.message : t("resources_task_failed"),
        },
      }));
    } finally {
      setVideoDraftBusyId(null);
    }
  }

  async function handleGenerateResourcesStream() {
    if (activeProfileId == null) {
      return;
    }
    try {
      setGenerating(true);
      setGenerationProgress([t("resources_generate_started")]);
      setGenerationPercent(8);
      setGenerationSubtask(null);
      const response = await fetch(`${backendOrigin.replace(/\/$/, "")}/api/resources/generate-stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile_id: activeProfileId }),
      });
      if (!response.ok || !response.body) {
        throw new Error(`流式请求失败：${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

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
          const parsed = JSON.parse(payload) as
            | { stage?: string; message?: string; progress_percent?: number; subtask?: string }
            | { generated_count?: number; safety_blocked_count?: number; progress_percent?: number };

          if (eventType === "progress" && "message" in parsed && parsed.message) {
            setGenerationPercent(typeof parsed.progress_percent === "number" ? parsed.progress_percent : generationPercent);
            setGenerationSubtask(mapGenerationSubtask(typeof parsed.subtask === "string" ? parsed.subtask : null));
            setGenerationProgress((current) => [
              ...current,
              mapGenerationStage((parsed as { stage?: string }).stage, parsed.message ?? ""),
            ]);
          }
          if (eventType === "resource" && "title" in parsed) {
            const resourcePayload = parsed as { index?: number; total?: number; title?: string };
            setGenerationProgress((current) => [
              ...current,
              `已生成资源 ${resourcePayload.index ?? ""}/${resourcePayload.total ?? ""}：${localizeEnglishText(resourcePayload.title ?? "")}`,
            ]);
          }
          if (eventType === "result" && "generated_count" in parsed) {
            setGenerationPercent(typeof parsed.progress_percent === "number" ? parsed.progress_percent : 100);
            setGenerationSubtask("资源包已就绪");
            setActionMessage(`已为你更新 ${parsed.generated_count ?? 0} 项学习资源。`);
          }
        }
      }

      await loadResources();
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t("resources_error_generate"));
    } finally {
      setGenerating(false);
    }
  }

  return (
    <section className="space-y-6">
      <StatusPanel title={t("resources_status")} loading={loading} error={error} />

      {pendingReviewCount > 0 ? (
        <div className="rounded-[1.75rem] border border-violet-100 bg-violet-50/70 px-5 py-4 shadow-sm">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-violet-900">有 {pendingReviewCount} 项资源等待教师审核</p>
              <p className="mt-1 text-sm text-violet-800/90">你可以先预习内容，教师确认通过后建议优先学习已审核资源。</p>
            </div>
            <button
              className="shrink-0 rounded-2xl border border-violet-200 bg-white px-4 py-2 text-sm text-violet-700 transition hover:border-violet-300"
              onClick={() => setReviewFilter("all")}
              type="button"
            >
              查看全部资源
            </button>
          </div>
        </div>
      ) : null}

      {focusedStageCompletion && focusedStageCompletion.total > 0 ? (
        <div className="rounded-[1.75rem] border border-emerald-100 bg-gradient-to-r from-emerald-50/90 to-white px-5 py-4 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-slate-900">第 {stageFilter} 阶段学习进度</p>
              <p className="mt-1 text-sm text-slate-600">
                已完成 {focusedStageCompletion.completed}/{focusedStageCompletion.total} 项资源
              </p>
            </div>
            <span className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-emerald-700 shadow-sm">
              {focusedStageCompletion.percent}%
            </span>
          </div>
          <div className="mt-3 h-2 rounded-full bg-white">
            <div
              className="h-2 rounded-full bg-emerald-500 transition-all"
              style={{ width: `${Math.max(focusedStageCompletion.percent, 6)}%` }}
            />
          </div>
        </div>
      ) : null}

      <div className="panel">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{t("resources_badge")}</p>
            <h2 className="mt-3 text-2xl font-semibold text-slate-900 sm:text-3xl">{t("resources_title")}</h2>
            <p className="mt-3 text-sm text-slate-600">{t("resources_preview_word_hint")}</p>
          </div>
            <div className="flex w-full flex-col gap-3 lg:w-auto lg:items-end">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
                <p className="text-xs  tracking-[0.2em] text-emerald-700">{t("current_profile")}</p>
              <p className="mt-2">
                {activeProfileId == null ? t("no_active_profile") : t("current_profile_id", { id: activeProfileId })}
              </p>
              <p className="mt-2 text-xs text-slate-500">{t("resources_count", { count: activeResources.length })}</p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
              <button
                className="rounded-2xl border border-emerald-200 px-4 py-2 text-sm text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400"
                disabled={activeProfileId == null || generating}
                onClick={handleGenerateResourcesStream}
                type="button"
              >
                {generating ? t("resources_generating") : t("resources_generate_button")}
              </button>
              <button
                className="rounded-2xl border border-slate-200 px-4 py-2 text-sm text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400"
                disabled={activeProfileId == null || enrichingDocuments || activeResources.length === 0}
                onClick={() => void handleEnrichDocuments()}
                type="button"
              >
                {enrichingDocuments ? t("resources_generating") : t("resources_enrich_documents")}
              </button>
              <button
                className="rounded-2xl border border-emerald-200 px-4 py-2 text-sm text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400"
                disabled={activeResources.length === 0}
                onClick={exportAllMarkdown}
                type="button"
              >
                {t("resources_export_all")}
              </button>
            </div>
          </div>
        </div>
        {generationProgress.length > 0 ? (
          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
            <div className="flex items-center justify-between gap-3">
              <p className="font-medium">正在为你生成资源...</p>
              <span className="rounded-full bg-white px-3 py-1 text-xs text-emerald-700">{generationPercent}%</span>
            </div>
            <div className="mt-3 h-2 rounded-full bg-emerald-100">
              <div className="h-2 rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.max(generationPercent, 6)}%` }} />
            </div>
            {generationSubtask ? <p className="mt-3 text-xs text-emerald-800">{generationSubtask}</p> : null}
            <div className="mt-3 rounded-2xl border border-dashed border-emerald-300 bg-white/80 p-4">
              <p className="text-xs  tracking-[0.2em] text-emerald-700">生成进度追踪</p>
              <div className="mt-3 space-y-2">
              {generationProgress.slice(-4).map((item, index) => (
                  <p key={`${item}-${index}`} className="text-sm text-slate-700">
                    {index < generationProgress.slice(-4).length - 1 ? "已完成：" : "进行中："} {item}
                  </p>
              ))}
              </div>
            </div>
          </div>
        ) : null}
        {actionMessage ? <p className="mt-4 text-sm text-emerald-700">{actionMessage}</p> : null}
      </div>

      {activeResources.length > 0 ? (
        <>
          <div className="panel">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-sm  tracking-[0.2em] text-emerald-700">{t("resources_filter_label")}</p>
                <div className="mt-3 flex flex-nowrap gap-1.5">
                  <button
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs transition ${
                      typeFilter === "all" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"
                    }`}
                    onClick={() => setTypeFilter("all")}
                    type="button"
                  >
                    {t("resources_filter_all")}（{activeResources.length}）
                  </button>
                  {RESOURCE_TYPES.map((type) => {
                    const config = RESOURCE_TYPE_CONFIG[type];
                    const Icon = config?.icon;
                    return (
                      <button
                        key={type}
                        className={`shrink-0 rounded-full px-3 py-1.5 text-xs transition ${
                          typeFilter === type ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"
                        }`}
                        onClick={() => setTypeFilter(type)}
                        type="button"
                      >
                        {Icon && <Icon className="mr-1 inline h-3.5 w-3.5" />}
                        {getResourceTypeLabel(type, "zh", t)}（{resourceCountByType[type] ?? 0}）
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    className={`rounded-full px-4 py-2 text-sm transition ${
                      stageFilter == null ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"
                    }`}
                    onClick={() => setStageFilter(null)}
                    type="button"
                  >
                    {t("resources_stage_all")}
                  </button>
                  {Array.from(new Set(activeResources.map((item) => item.target_stage)))
                    .sort((a, b) => a - b)
                    .map((stage) => (
                      <button
                        key={stage}
                        className={`rounded-full px-4 py-2 text-sm transition ${
                          stageFilter === stage ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"
                        }`}
                      onClick={() => setStageFilter(stage)}
                      type="button"
                    >
                        第{stage}阶段
                      </button>
                    ))}
                </div>
              </div>
              <div className="shrink-0 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
                {t("resources_selected_count", { count: selectedResources.length })}
              </div>
            </div>
          </div>

          {filteredResources.length > 0 ? (
            <div className="xl:grid xl:grid-cols-[minmax(260px,300px)_minmax(0,1fr)] xl:gap-6">
              <aside className="hidden xl:block">
                <div className="sticky top-4 space-y-2 rounded-[1.75rem] border border-emerald-100 bg-white/90 p-3 shadow-sm">
                  <p className="px-2 py-1 text-xs  tracking-[0.2em] text-emerald-700">资源列表</p>
                  {filteredResources.map((resource) => {
                    const listStatus = getResourceStatus(activeProfileId, resource.id, behaviors);
                    const isListSelected = selectedResourceId === resource.id;
                    return (
                      <button
                        key={`list-${resource.id}`}
                        className={`w-full rounded-2xl border px-3 py-3 text-left transition ${
                          isListSelected
                            ? "border-emerald-200 bg-emerald-50"
                            : "border-transparent bg-white hover:border-emerald-100 hover:bg-slate-50"
                        }`}
                        onClick={() => {
                          setSelectedResourceId(resource.id);
                          setExpandedIds((current) =>
                            current.includes(resource.id) ? current : [...current, resource.id]
                          );
                        }}
                        type="button"
                      >
                        <p className="line-clamp-2 text-sm font-medium text-slate-900">
                          {localizeEnglishText(resource.title)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          第 {resource.target_stage} 阶段 · {statusLabel(listStatus)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </aside>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-1">
              {filteredResources.map((resource) => {
                void progressTick;
                const meta = parseResourceMeta(resource.resource_meta_json);
                const copy = getExplainabilityCopy();
                const reviewDisplay = getResourceReviewDisplay(resource.review_status);
                const progressStatus = getResourceStatus(activeProfileId, resource.id, behaviors);
                const isPracticeType =
                  resource.resource_type === "exercise" ||
                  resource.resource_type === "quiz" ||
                  resource.resource_type === "code_case";
                const assetSrc = meta.assetUrl
                  ? meta.assetUrl.startsWith("http")
                    ? meta.assetUrl
                    : `${backendOrigin}${meta.assetUrl}`
                  : "";
                const videoDraftJsonHref = meta.videoDraftJsonUrl
                  ? meta.videoDraftJsonUrl.startsWith("http")
                    ? meta.videoDraftJsonUrl
                    : `${backendOrigin}${meta.videoDraftJsonUrl}`
                  : "";
                const videoDraftMdHref = meta.videoDraftMarkdownUrl
                  ? meta.videoDraftMarkdownUrl.startsWith("http")
                    ? meta.videoDraftMarkdownUrl
                    : `${backendOrigin}${meta.videoDraftMarkdownUrl}`
                  : "";
                const isFocused = focusResourceId > 0 && resource.id === focusResourceId;
                const isDesktopSelected = selectedResourceId == null || selectedResourceId === resource.id;
                return (
                  <div
                    key={resource.id}
                    className={`panel border-slate-200 bg-white transition ${
                      isFocused ? "ring-2 ring-emerald-300 ring-offset-2" : ""
                    } ${isDesktopSelected ? "" : "xl:hidden"}`}
                    id={`resource-card-${resource.id}`}
                  >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <ResourceTypeBadge type={resource.resource_type} />
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs ${statusTone(progressStatus)}`}>
                        {statusLabel(progressStatus)}
                      </span>
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs ${reviewDisplay.tone}`}>
                        {reviewDisplay.label}
                      </span>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-500">
                      <input
                        checked={selectedIds.includes(resource.id)}
                        className="h-4 w-4 rounded border-slate-300"
                        onChange={() => toggleSelected(resource.id)}
                        type="checkbox"
                      />
                      {t("resources_select")}
                    </label>
                  </div>
                  <h3 className="mt-3 text-xl font-medium text-slate-900">{localizeEnglishText(resource.title)}</h3>
                  <p className="mt-2 text-slate-600">{localizeEnglishText(resource.summary)}</p>
                  {reviewDisplay.needsAttention && meta.teacherReviewNote ? (
                    <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-900">
                      <p className="text-xs font-medium  tracking-[0.15em] text-amber-700">教师审核意见</p>
                      <p className="mt-2 leading-6">{meta.teacherReviewNote}</p>
                    </div>
                  ) : null}
                  {(recommendationReasons[resource.id] ?? []).length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(recommendationReasons[resource.id] ?? []).slice(0, 3).map((reason) => (
                        <span
                          key={`${resource.id}-reason-${reason}`}
                          className="rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1 text-xs text-emerald-800"
                        >
                          {localizeEnglishText(reason)}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {meta.recommendation ? (
                    <div className="mt-3 rounded-2xl border border-emerald-100 bg-emerald-50/60 px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium tracking-[0.15em] text-emerald-700">推荐证据</p>
                        <div className="flex flex-wrap gap-2 text-xs text-emerald-800">
                          {meta.recommendation.rank != null ? (
                            <span className="rounded-full bg-white px-2.5 py-1">排序 #{meta.recommendation.rank}</span>
                          ) : null}
                          {meta.recommendation.totalScore != null ? (
                            <span className="rounded-full bg-white px-2.5 py-1">
                              综合分 {Math.round(meta.recommendation.totalScore * 100)}
                            </span>
                          ) : null}
                          {meta.recommendation.strategyVersion ? (
                            <span className="rounded-full bg-white px-2.5 py-1">{meta.recommendation.strategyVersion}</span>
                          ) : null}
                        </div>
                      </div>
                      {Object.keys(meta.recommendation.featureScores).length > 0 ? (
                        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                          {Object.entries(meta.recommendation.featureScores)
                            .filter(([key]) => key !== "repeat_penalty")
                            .slice(0, 6)
                            .map(([key, value]) => (
                              <div key={`${resource.id}-${key}`} className="rounded-xl bg-white px-3 py-2 text-xs text-slate-600">
                                <span className="text-slate-400">{key}</span>
                                <span className="ml-2 font-semibold text-slate-800">{Math.round(value * 100)}分</span>
                              </div>
                            ))}
                        </div>
                      ) : null}
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="text-xs text-slate-500">反馈这条推荐：</span>
                        {[
                          ["resource_too_hard", "太难"],
                          ["resource_too_easy", "太简单"],
                          ["resource_irrelevant", "不相关"],
                          ["resource_format_dislike", "形式不喜欢"],
                        ].map(([feedbackType, label]) => (
                          <button
                            key={`${resource.id}-${feedbackType}`}
                            className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 transition hover:border-emerald-300 hover:text-emerald-700"
                            onClick={() =>
                              void sendRecommendationFeedback(
                                resource,
                                feedbackType as "resource_too_hard" | "resource_too_easy" | "resource_irrelevant" | "resource_format_dislike",
                                label
                              )
                            }
                            type="button"
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
                    <span className="rounded-full bg-slate-100 px-3 py-1">第 {resource.target_stage} 阶段</span>
                    <span className="rounded-full bg-slate-100 px-3 py-1">约 {resource.estimated_minutes} 分钟</span>
                  </div>
                  {meta.assetReady && assetSrc ? (
                    <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      <p className="border-b border-slate-100 px-3 py-2 text-xs  tracking-[0.2em] text-slate-500">
                        {meta.assetKind === "structured_mindmap_diagram"
                          ? "结构化导图"
                          : meta.assetKind === "llm_knowledge_diagram"
                            ? "AI 精美图解"
                            : t("resources_visual_card")}
                      </p>
                      <img
                        alt={localizeEnglishText(resource.title)}
                        className="h-auto w-full cursor-zoom-in"
                        loading="lazy"
                        onClick={() => setPreviewImage({ url: assetSrc, title: localizeEnglishText(resource.title) })}
                        src={assetSrc}
                      />
                    </div>
                  ) : null}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      className="rounded-2xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500"
                      onClick={() => toggleExpanded(resource.id)}
                      type="button"
                    >
                      {expandedIds.includes(resource.id)
                        ? "收起正文"
                        : isPracticeType
                          ? "开始练习"
                          : "开始学习"}
                    </button>
                    {progressStatus !== "completed" && !isPracticeType ? (
                      <button
                        className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700 transition hover:bg-emerald-100"
                        onClick={() => markResourceComplete(resource)}
                        type="button"
                      >
                        标记完成
                      </button>
                    ) : null}
                    <button
                      className="rounded-2xl border border-slate-200 px-4 py-2 text-sm text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                      onClick={() => toggleDetails(resource.id)}
                      type="button"
                    >
                      {detailsExpandedIds.includes(resource.id) ? "收起工具" : "学习工具"}
                    </button>
                  </div>
                  {expandedIds.includes(resource.id) ? (
                    <div className="mt-4 space-y-4">
                      {isPracticeType ? (
                        <PracticeQuizPanel
                          profileId={activeProfileId}
                          resource={resource}
                          onCompleted={() => setProgressTick((value) => value + 1)}
                        />
                      ) : null}
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-xs tracking-[0.2em] text-slate-500">
                            {isPracticeType ? "题目原文" : t("resources_full_content")}
                          </p>
                          {isPracticeType ? (
                            <button
                              className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 transition hover:border-emerald-300 hover:text-emerald-700"
                              onClick={() =>
                                setRawContentExpandedIds((current) =>
                                  current.includes(resource.id)
                                    ? current.filter((id) => id !== resource.id)
                                    : [...current, resource.id]
                                )
                              }
                              type="button"
                            >
                              {rawContentExpandedIds.includes(resource.id) ? "收起原文" : "查看原文"}
                            </button>
                          ) : null}
                        </div>
                        {(!isPracticeType || rawContentExpandedIds.includes(resource.id)) && (
                          <MarkdownBody className="mt-3" content={resource.content} tone="paper" />
                        )}
                      </div>
                    </div>
                  ) : null}
                  {detailsExpandedIds.includes(resource.id) ? (
                    <div className="mt-4 space-y-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 p-4">
                  {generationTaskStatus[resource.id] ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-3">
                      <p className="text-xs  tracking-[0.2em] text-slate-500">{t("resources_task_title")}</p>
                      <p className="mt-2 text-xs text-slate-700">
                        {generationTaskStatus[resource.id].kind === "diagram"
                          ? t("resources_task_kind_diagram")
                          : t("resources_task_kind_video")}{" "}
                        ·{" "}
                        {generationTaskStatus[resource.id].status === "generating"
                          ? t("resources_task_status_generating")
                          : generationTaskStatus[resource.id].status === "retrying"
                            ? t("resources_task_status_retrying")
                            : generationTaskStatus[resource.id].status === "completed"
                              ? t("resources_task_status_completed")
                              : t("resources_task_status_failed")}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">{generationTaskStatus[resource.id].note}</p>
                    </div>
                  ) : null}
                  {resource.resource_type === "mindmap" ? (
                    <div className="mt-3 space-y-3">
                      <div className="flex flex-wrap items-center gap-3">
                        {diagramModelConfig?.student_choice_enabled ? (
                          <label className="flex min-h-10 flex-wrap items-center gap-2 text-xs text-slate-600">
                            <span className="shrink-0">{t("resources_diagram_model_label")}</span>
                            <select
                              className="h-10 min-w-56 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-800"
                              disabled={diagramBusyId === resource.id}
                              onChange={(event) =>
                                setSelectedDiagramProvider(event.target.value as "spark_tti" | "hidream")
                              }
                              value={selectedDiagramProvider}
                            >
                              {diagramModelConfig.available_providers
                                .filter((item) => item.enabled && item.available)
                                .map((item) => (
                                  <option key={item.id} value={item.id}>
                                    {item.label}
                                  </option>
                                ))}
                            </select>
                          </label>
                        ) : diagramModelConfig ? (
                          <span className="flex min-h-10 items-center text-xs text-slate-500">
                            {t("resources_diagram_model_fixed", {
                              value:
                                diagramModelConfig.available_providers.find(
                                  (item) => item.id === diagramModelConfig.default_provider
                                )?.label ?? diagramModelConfig.default_provider,
                            })}
                          </span>
                        ) : null}
                        <button
                          className="h-10 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                          disabled={diagramBusyId === resource.id}
                          onClick={() => void handleGenerateKnowledgeDiagram(resource.id)}
                          type="button"
                        >
                          {diagramBusyId === resource.id
                            ? t("resources_diagram_generating")
                            : "生成图解（默认稳定模式）"}
                        </button>
                        {meta.diagramError ? (
                          <span className="text-xs text-rose-600">
                            {t("resources_diagram_last_error", { value: meta.diagramError })}
                          </span>
                        ) : null}
                      </div>
                      {diagramBusyId === resource.id && diagramProgress > 0 ? (
                        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4">
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-xs font-medium tracking-[0.15em] text-indigo-700">图解生成进度</p>
                            <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-indigo-700 shadow-sm">
                              {diagramProgress}%
                            </span>
                          </div>
                          <div className="mt-2 h-2 rounded-full bg-indigo-100">
                            <div
                              className="h-2 rounded-full bg-indigo-500 transition-all"
                              style={{ width: `${Math.max(diagramProgress, 6)}%` }}
                            />
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                            {diagramEngine ? (
                              <span className="rounded-full bg-white px-3 py-1 text-indigo-700">
                                引擎：{diagramEngine === "structured" ? "结构化 SVG" : diagramEngine === "spark_tti" ? "Spark TTI" : diagramEngine === "hidream" ? "HiDream" : diagramEngine}
                              </span>
                            ) : null}
                            {diagramAttempt > 0 ? (
                              <span className="rounded-full bg-white px-3 py-1 text-amber-700">
                                重试：{diagramAttempt}/{diagramMaxRetries}
                              </span>
                            ) : null}
                          </div>
                          {diagramProgressMessage ? (
                            <p className="mt-2 text-xs text-indigo-800">{diagramProgressMessage}</p>
                          ) : null}
                        </div>
                      ) : null}
                      {generationTaskStatus[resource.id]?.status === "completed" && (meta.assetUrl || meta.assetReady) ? (
                        <div className="flex flex-wrap gap-2">
                          <button
                            className="rounded-2xl border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-medium text-violet-700 transition hover:bg-violet-100"
                            onClick={() =>
                              openDiagramComparison(
                                meta.assetKind === "structured_mindmap_diagram" ? (meta.assetUrl.startsWith("http") ? meta.assetUrl : `${backendOrigin}${meta.assetUrl}`) : null,
                                meta.assetKind === "llm_knowledge_diagram" ? (meta.assetUrl.startsWith("http") ? meta.assetUrl : `${backendOrigin}${meta.assetUrl}`) : null
                              )
                            }
                            type="button"
                          >
                            查看生成对比
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {resource.resource_type === "lesson_note" ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={videoDraftBusyId === resource.id}
                        onClick={() => void handleGenerateVideoDraft(resource.id)}
                        type="button"
                      >
                        {videoDraftBusyId === resource.id
                          ? t("resources_video_draft_generating")
                          : t("resources_video_draft_button")}
                      </button>
                      {meta.videoDraftReady && videoDraftJsonHref ? (
                        <a
                          className="rounded-2xl border border-slate-200 px-3 py-2 text-xs text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
                          href={videoDraftJsonHref}
                          rel="noreferrer"
                          target="_blank"
                        >
                          {t("resources_video_draft_json")}
                        </a>
                      ) : null}
                      {meta.videoDraftReady && videoDraftMdHref ? (
                        <a
                          className="rounded-2xl border border-slate-200 px-3 py-2 text-xs text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
                          href={videoDraftMdHref}
                          rel="noreferrer"
                          target="_blank"
                        >
                          {t("resources_video_draft_markdown")}
                        </a>
                      ) : null}
                      {meta.videoDraftReady ? (
                        <button
                          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 hover:bg-emerald-100"
                          onClick={() => void openStoryboardPreview(resource).catch((requestError) => {
                            setError(requestError instanceof Error ? requestError.message : t("resources_error_video_draft"));
                          })}
                          type="button"
                        >
                          查看讲解脚本
                        </button>
                      ) : null}
                      {meta.videoDraftModel ? (
                        <span className="text-xs text-slate-500">{t("resources_video_draft_model", { value: meta.videoDraftModel })}</span>
                      ) : null}
                      {meta.videoDraftError ? (
                        <span className="text-xs text-rose-600">
                          {t("resources_video_draft_last_error", { value: meta.videoDraftError })}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                  {resource.resource_type === "lesson_note" && meta.videoDraftPayload?.scenes?.length ? (
                    <div className="mt-4 rounded-2xl border border-fuchsia-100 bg-fuchsia-50/60 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs  tracking-[0.2em] text-fuchsia-700">讲解脚本分镜</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {meta.videoDraftPayload.estimated_duration_sec ?? 0} 秒 / {meta.videoDraftPayload.scenes.length} 幕
                          </p>
                        </div>
                        <button
                          className="rounded-xl border border-fuchsia-200 bg-white px-3 py-1 text-xs text-fuchsia-700 hover:bg-fuchsia-50"
                          onClick={() => void openStoryboardPreview(resource).catch((requestError) => {
                            setError(requestError instanceof Error ? requestError.message : t("resources_error_video_draft"));
                          })}
                          type="button"
                        >
                          展开预览
                        </button>
                      </div>
                      <div className="mt-3 space-y-2">
                        {meta.videoDraftPayload.scenes.slice(0, 3).map((scene, index) => (
                          <div key={`${resource.id}-scene-${index}`} className="rounded-xl bg-white px-3 py-3">
                            <p className="text-sm font-medium text-slate-900">
                              第 {scene.id ?? index + 1} 幕: {localizeEnglishText(scene.title ?? "-")}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">{scene.duration_sec ?? 20} 秒</p>
                            <p className="mt-2 text-sm text-slate-700 line-clamp-3">{localizeEnglishText(scene.narration_zh ?? "-")}</p>
                            <p className="mt-2 text-xs text-fuchsia-700">{localizeEnglishText(scene.visual_hint ?? "-")}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {resource.resource_type === "ppt_outline" ? (
                    <div className="mt-3 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
                          onClick={() => {
                            setPptPreviewId(resource.id);
                            setPptCurrentPage(0);
                          }}
                          type="button"
                        >
                          分页预览
                        </button>
                        <button
                          className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                          onClick={() => {
                            exportPptOutlineAsMarkdown(localizeEnglishText(resource.title), resource.content);
                            setActionMessage(`已导出 PPT 大纲 Markdown：${localizeEnglishText(resource.title)}`);
                          }}
                          type="button"
                        >
                          导出 Markdown
                        </button>
                        <button
                          className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                          onClick={() => {
                            exportPptOutlineAsPdf(localizeEnglishText(resource.title), resource.content);
                            setActionMessage(`已导出 PPT 大纲 PDF：${localizeEnglishText(resource.title)}`);
                          }}
                          type="button"
                        >
                          导出 PDF
                        </button>
                      </div>
                      {(() => {
                        const pptPages = parsePptOutline(resource.content);
                        if (pptPages.length === 0) return null;
                        return (
                          <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-4">
                            <div className="flex items-center justify-between gap-3">
                              <div>
                                <p className="text-xs  tracking-[0.2em] text-amber-700">PPT 大纲概览</p>
                                <p className="mt-1 text-xs text-slate-500">{pptPages.length} 页</p>
                              </div>
                            </div>
                            <div className="mt-3 space-y-2">
                              {pptPages.slice(0, 3).map((page, pageIndex) => (
                                <div key={`${resource.id}-ppt-page-${pageIndex}`} className="rounded-xl bg-white px-3 py-3">
                                  <p className="text-sm font-medium text-slate-900">
                                    第 {pageIndex + 1} 页：{localizeEnglishText(page.title)}
                                  </p>
                                  <div className="mt-2 space-y-1">
                                    {page.points.slice(0, 3).map((point, pointIndex) => (
                                      <p key={`${resource.id}-ppt-point-${pageIndex}-${pointIndex}`} className="text-xs text-slate-600">
                                        - {localizeEnglishText(point)}
                                      </p>
                                    ))}
                                    {page.points.length > 3 ? (
                                      <p className="text-xs text-slate-400">... 共 {page.points.length} 个要点</p>
                                    ) : null}
                                  </div>
                                </div>
                              ))}
                              {pptPages.length > 3 ? (
                                <p className="text-xs text-slate-500 text-center">... 共 {pptPages.length} 页，点击「分页预览」查看全部</p>
                              ) : null}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  ) : null}
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-2xl border border-emerald-100 bg-white p-4">
                      <p className="text-xs  tracking-[0.2em] text-emerald-700">{copy.title}</p>
                      <div className="mt-3 space-y-1 text-sm text-slate-700">
                        <p>{copy.loopRole}: {getLoopRoleLabel(meta.resourceRoleInLoop)}</p>
                        {meta.stageAlignment?.objective ? (
                          <p>{copy.stageObjective}: {localizeEnglishText(meta.stageAlignment.objective)}</p>
                        ) : null}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-amber-100 bg-white p-4">
                      <p className="text-xs  tracking-[0.2em] text-amber-700">{copy.matchedSignals}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {meta.matchedProfileSignals.length > 0 ? (
                          meta.matchedProfileSignals.map((signal) => (
                            <span key={`${resource.id}-${signal}`} className="rounded-full bg-amber-50 px-3 py-1 text-xs text-slate-700">
                              {localizeEnglishText(signal)}
                            </span>
                          ))
                        ) : (
                          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs text-slate-500">{copy.noSignals}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                  {TEXT_DOWNLOAD_TYPES.has(resource.resource_type) ? (
                    <>
                      <button
                        className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={documentBusyId === resource.id}
                        onClick={() => void downloadResourceDocument(resource, "docx")}
                        type="button"
                      >
                        {documentBusyId === resource.id ? t("resources_generating") : t("resources_download_word")}
                      </button>
                      <button
                        className="rounded-2xl border border-slate-200 px-4 py-2 text-sm text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={documentBusyId === resource.id}
                        onClick={() => void downloadResourceDocument(resource, "markdown")}
                        type="button"
                      >
                        {t("resources_download_markdown")}
                      </button>
                    </>
                  ) : null}
                  {resource.resource_type === "ppt_outline" ? (
                    <button
                      className="rounded-2xl border border-violet-200 bg-violet-50 px-4 py-2 text-sm text-violet-700 transition hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={pptBusyId === resource.id || documentBusyId === resource.id}
                      onClick={() => void handleGenerateOrDownloadPpt(resource)}
                      type="button"
                    >
                      {pptBusyId === resource.id
                        ? t("resources_generating_ppt")
                        : meta.pptFileReady
                          ? t("resources_download_ppt")
                          : t("resources_generate_ppt")}
                    </button>
                  ) : null}
                  {meta.assetReady && meta.assetUrl ? (
                    <button
                      className="rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm text-indigo-700 transition hover:bg-indigo-100"
                      onClick={() => void downloadResourceDocument(resource, "asset")}
                      type="button"
                    >
                      {t("resources_download_asset")}
                    </button>
                  ) : null}
                  <button
                    className="rounded-2xl border border-slate-200 px-4 py-2 text-sm text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                    onClick={() => exportMarkdown(resource)}
                    type="button"
                  >
                    {t("resources_export")}
                  </button>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs  tracking-[0.2em] text-slate-500">{t("resources_source")}</p>
                      <button
                        className="rounded-xl border border-slate-300 px-3 py-1 text-xs text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                        onClick={() => toggleSource(resource.id)}
                        type="button"
                      >
                        {sourceExpandedIds.includes(resource.id)
                          ? t("resources_source_chunks_collapse")
                          : t("resources_source_chunks_expand")}
                      </button>
                    </div>
                    <p className="mt-2 text-sm text-slate-700">{resource.source_refs}</p>
                    {sourceExpandedIds.includes(resource.id) ? (
                      <div className="mt-3 space-y-2">
                        {meta.sourceChunks.length > 0
                          ? meta.sourceChunks.map((chunk, idx) => (
                              <div
                                key={`${resource.id}-chunk-${idx}`}
                                className="rounded-xl border border-emerald-100 bg-slate-50 px-3 py-2 text-xs text-slate-600"
                              >
                                <p className="font-medium text-slate-700">
                                  {t("resources_source_chunk_prefix")}: {chunk.title || t("resources_source_chunk_untitled")} · 片段{" "}
                                  {chunk.chunk_id ?? "-"}
                                </p>
                                <p className="mt-1">{chunk.excerpt || "-"}</p>
                              </div>
                            ))
                          : resource.source_refs
                              .split("\n")
                              .filter((line) => line.trim().length > 0)
                              .slice(0, 4)
                              .map((line) => (
                                <div
                                  key={`${resource.id}-${line}`}
                                  className="rounded-xl border border-emerald-100 bg-slate-50 px-3 py-2 text-xs text-slate-600"
                                >
                                  {t("resources_source_chunk_prefix")}: {line}
                                </div>
                              ))}
                      </div>
                    ) : null}
                  </div>
                    </div>
                  ) : null}
                  </div>
                );
              })}
              </div>
            </div>
          ) : (
            <EmptyState title={t("resources_filter_label")} description={t("resources_none_desc")} />
          )}
        </>
      ) : (
        <EmptyState
          title={
            activeProfileId == null
              ? t("no_active_profile")
              : generating
                ? "正在重新生成资源包"
                : t("resources_none_title")
          }
          description={
            activeProfileId == null
              ? t("profile_select_label")
              : generating
                ? "旧资源已清空，新资源生成完成后会自动刷新列表。若等待较久，请确认后端服务正常运行。"
                : loading
                  ? "正在加载资源列表，请稍候…"
                  : t("resources_none_desc")
          }
        />
      )}
      {!loading && activeProfileId != null && activeResources.length === 0 && !generating ? (
        <div className="flex flex-wrap gap-3">
          <button
            className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700 transition hover:bg-emerald-100"
            onClick={() => void loadResources()}
            type="button"
          >
            重新加载资源
          </button>
          <button
            className="rounded-2xl border border-emerald-200 px-4 py-2 text-sm text-emerald-700 transition hover:bg-emerald-50"
            disabled={generating}
            onClick={() => void handleGenerateResourcesStream()}
            type="button"
          >
            生成资源包（流式）
          </button>
        </div>
      ) : null}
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
              {t("resources_preview_close")}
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
      {storyboardPreview ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          onClick={() => setStoryboardPreview(null)}
          role="presentation"
        >
          <div
            className="relative w-full max-w-5xl rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              className="absolute right-4 top-4 rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
              onClick={() => setStoryboardPreview(null)}
              type="button"
            >
              {t("resources_preview_close")}
            </button>
            <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
              <div className="rounded-3xl border border-emerald-100 bg-gradient-to-br from-emerald-50 via-white to-indigo-50 p-5">
                <p className="text-xs  tracking-[0.2em] text-emerald-700">讲解脚本分镜预览</p>
                <h3 className="mt-3 text-2xl font-semibold text-slate-900">{storyboardPreview.title}</h3>
                <p className="mt-2 text-sm text-slate-500">
                  {storyboardPreview.durationSec} 秒 / {storyboardPreview.scenes.length} 幕
                </p>
                <div className="mt-5 rounded-3xl border border-slate-200 bg-slate-950 px-5 py-6 text-white">
                  <p className="text-xs  tracking-[0.2em] text-emerald-300">
                    第 {storyboardPreview.scenes[storyboardPreview.sceneIndex]?.id} 幕
                  </p>
                  <p className="mt-3 text-2xl font-semibold">
                    {storyboardPreview.scenes[storyboardPreview.sceneIndex]?.title}
                  </p>
                  <p className="mt-3 text-sm leading-7 text-slate-200">
                    {storyboardPreview.scenes[storyboardPreview.sceneIndex]?.narration}
                  </p>
                  <div className="mt-4 rounded-2xl bg-white/10 p-3 text-xs text-emerald-100">
                    画面提示：{storyboardPreview.scenes[storyboardPreview.sceneIndex]?.visualHint || "-"}
                  </div>
                  {storyboardPreview.scenes[storyboardPreview.sceneIndex]?.keyTakeaway ? (
                    <div className="mt-3 rounded-2xl bg-emerald-400/10 p-3 text-xs text-emerald-100">
                      关键结论：{storyboardPreview.scenes[storyboardPreview.sceneIndex]?.keyTakeaway}
                    </div>
                  ) : null}
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <button
                    className="rounded-2xl border border-slate-200 px-4 py-2 text-sm text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
                    disabled={storyboardPreview.sceneIndex === 0}
                    onClick={() =>
                      setStoryboardPreview((current) =>
                        current ? { ...current, sceneIndex: Math.max(0, current.sceneIndex - 1) } : current
                      )
                    }
                    type="button"
                  >
                    上一幕
                  </button>
                  <button
                    className="rounded-2xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
                    disabled={storyboardPreview.sceneIndex >= storyboardPreview.scenes.length - 1}
                    onClick={() =>
                      setStoryboardPreview((current) =>
                        current
                          ? { ...current, sceneIndex: Math.min(current.scenes.length - 1, current.sceneIndex + 1) }
                          : current
                      )
                    }
                    type="button"
                  >
                    下一幕
                  </button>
                </div>
              </div>
              <div className="space-y-3">
                {storyboardPreview.scenes.map((scene, index) => (
                  <button
                    key={`storyboard-scene-${scene.id}`}
                    className={`w-full rounded-2xl border p-4 text-left transition ${
                      index === storyboardPreview.sceneIndex
                        ? "border-emerald-300 bg-emerald-50"
                        : "border-slate-200 bg-slate-50 hover:border-emerald-200"
                    }`}
                    onClick={() =>
                      setStoryboardPreview((current) => (current ? { ...current, sceneIndex: index } : current))
                    }
                    type="button"
                  >
                    <p className="text-sm font-medium text-slate-900">
                      第 {scene.id} 幕: {scene.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{scene.durationSec} 秒</p>
                    <p className="mt-2 line-clamp-3 text-sm text-slate-700">{scene.narration}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
      {pptPreviewId != null ? (() => {
        const resource = activeResources.find((item) => item.id === pptPreviewId);
        if (!resource) return null;
        const pptPages = parsePptOutline(resource.content);
        if (pptPages.length === 0) return null;
        const currentPage = pptPages[pptCurrentPage];
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
            onClick={() => setPptPreviewId(null)}
            role="presentation"
          >
            <div
              className="relative w-full max-w-5xl rounded-3xl bg-white p-6 shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                className="absolute right-4 top-4 rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
                onClick={() => setPptPreviewId(null)}
                type="button"
              >
                关闭预览
              </button>
              <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
                <div className="rounded-3xl border border-emerald-100 bg-gradient-to-br from-emerald-50 via-white to-amber-50 p-5">
                  <p className="text-xs  tracking-[0.2em] text-emerald-700">PPT 大纲分页预览</p>
                  <h3 className="mt-3 text-2xl font-semibold text-slate-900">{localizeEnglishText(resource.title)}</h3>
                  <p className="mt-2 text-sm text-slate-500">
                    共 {pptPages.length} 页 · 当前第 {pptCurrentPage + 1} 页
                  </p>
                  <div className="mt-5 rounded-3xl border border-slate-200 bg-slate-950 px-5 py-6 text-white">
                    <p className="text-xs  tracking-[0.2em] text-emerald-300">
                      第 {pptCurrentPage + 1} 页
                    </p>
                    <p className="mt-3 text-2xl font-semibold">
                      {localizeEnglishText(currentPage.title)}
                    </p>
                    <div className="mt-4 space-y-2">
                      {currentPage.points.map((point, pointIndex) => (
                        <div key={`ppt-modal-point-${pointIndex}`} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                          <p className="text-sm leading-7 text-slate-200">{localizeEnglishText(point)}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <button
                      className="rounded-2xl border border-slate-200 px-4 py-2 text-sm text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
                      disabled={pptCurrentPage === 0}
                      onClick={() => setPptCurrentPage((current) => Math.max(0, current - 1))}
                      type="button"
                    >
                      上一页
                    </button>
                    <button
                      className="rounded-2xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
                      disabled={pptCurrentPage >= pptPages.length - 1}
                      onClick={() => setPptCurrentPage((current) => Math.min(pptPages.length - 1, current + 1))}
                      type="button"
                    >
                      下一页
                    </button>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
                      onClick={() => {
                        exportPptOutlineAsMarkdown(localizeEnglishText(resource.title), resource.content);
                        setActionMessage(`已导出 PPT 大纲 Markdown：${localizeEnglishText(resource.title)}`);
                      }}
                      type="button"
                    >
                      导出 Markdown
                    </button>
                    <button
                      className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
                      onClick={() => {
                        exportPptOutlineAsPdf(localizeEnglishText(resource.title), resource.content);
                        setActionMessage(`已导出 PPT 大纲 PDF：${localizeEnglishText(resource.title)}`);
                      }}
                      type="button"
                    >
                      导出 PDF
                    </button>
                  </div>
                </div>
                <div className="space-y-3">
                  {pptPages.map((page, index) => (
                    <button
                      key={`ppt-page-${index}`}
                      className={`w-full rounded-2xl border p-4 text-left transition ${
                        index === pptCurrentPage
                          ? "border-emerald-300 bg-emerald-50"
                          : "border-slate-200 bg-slate-50 hover:border-emerald-200"
                      }`}
                      onClick={() => setPptCurrentPage(index)}
                      type="button"
                    >
                      <p className="text-sm font-medium text-slate-900">
                        第 {index + 1} 页：{localizeEnglishText(page.title)}
                      </p>
                      <div className="mt-2 space-y-1">
                        {page.points.slice(0, 4).map((point, pointIndex) => (
                          <p key={`ppt-list-${index}-${pointIndex}`} className="text-xs text-slate-600 line-clamp-1">
                            - {localizeEnglishText(point)}
                          </p>
                        ))}
                        {page.points.length > 4 ? (
                          <p className="text-xs text-slate-400">... 共 {page.points.length} 个要点</p>
                        ) : null}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      })() : null}
      {diagramComparisonMode && diagramComparisonData ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          onClick={() => setDiagramComparisonMode(false)}
          role="presentation"
        >
          <div
            className="relative w-full max-w-5xl rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              className="absolute right-4 top-4 rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
              onClick={() => setDiagramComparisonMode(false)}
              type="button"
            >
              {t("resources_preview_close")}
            </button>
            <p className="text-xs tracking-[0.2em] text-emerald-700">图解生成方案对比</p>
            <h3 className="mt-2 text-xl font-semibold text-slate-900">结构化 SVG vs TTI 图像</h3>
            <div className="mt-5 grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs tracking-[0.15em] font-medium text-slate-700">结构化 SVG 导图</p>
                {diagramComparisonData.structuredUrl ? (
                  <img
                    alt="结构化 SVG 导图"
                    className="mt-3 h-auto w-full rounded-xl border border-slate-100"
                    src={diagramComparisonData.structuredUrl}
                  />
                ) : (
                  <div className="mt-3 flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-400">
                    本次生成未使用结构化引擎
                  </div>
                )}
                <div className="mt-3 space-y-1">
                  {diagramComparisonData.structuredPros.map((pro) => (
                    <p key={`sp-${pro}`} className="text-xs text-emerald-700">
                      + {pro}
                    </p>
                  ))}
                  <p className="text-xs text-amber-700">- 视觉效果较朴素</p>
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs tracking-[0.15em] font-medium text-slate-700">TTI 图像生成</p>
                {diagramComparisonData.ttiUrl ? (
                  <img
                    alt="TTI 图像"
                    className="mt-3 h-auto w-full rounded-xl border border-slate-100"
                    src={diagramComparisonData.ttiUrl}
                  />
                ) : (
                  <div className="mt-3 flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-400">
                    本次生成未使用 TTI 引擎
                  </div>
                )}
                <div className="mt-3 space-y-1">
                  {diagramComparisonData.ttiPros.map((pro) => (
                    <p key={`tp-${pro}`} className="text-xs text-emerald-700">
                      + {pro}
                    </p>
                  ))}
                  <p className="text-xs text-amber-700">- 依赖外部 API，可能重试</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
