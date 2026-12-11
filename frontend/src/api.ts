import type {
  AgentStatus,
  AgentWorkflowTask,
  WorkflowTraceEvent,
  WorkflowTraceTimeline,
  AuthCredentials,
  AuthRegisterPayload,
  AuthResult,
  AssessmentBatch,
  AssessmentAnswer,
  AssessmentCorrection,
  AssessmentCorrectionPayload,
  AssessmentAnswerPayload,
  AssessmentBatchPayload,
  AssessmentQuality,
  AssessmentQuestion,
  AssessmentQuestionUploadResponse,
  ResetPasswordPayload,
  Course,
  ClassCohort,
  DiagramModelConfig,
  EvaluationReport,
  FixedEvalSummary,
  KnowledgeAnswer,
  GovernanceDashboard,
  InterventionPayload,
  InterventionTask,
  KnowledgeAskPayload,
  KnowledgeDeleteResponse,
  KnowledgeDocumentDetail,
  KnowledgeExplainDiagramResult,
  KnowledgeDocument,
  KnowledgeReindexResponse,
  KnowledgeUploadResponse,
  KnowledgeSearchPayload,
  KnowledgeSearchResult,
  LearningBehavior,
  LearningBehaviorCreateResult,
  LearningBehaviorPayload,
  LearningPathAdjustResult,
  KnowledgeDiagramResult,
  VideoDraftResult,
  ResourceDocumentBatchResult,
  ResourceDocumentResult,
  PptFileResult,
  LearningPath,
  LearningResource,
  ResourceRecommendationFeedbackPayload,
  ResourceRecommendationFeedbackResult,
  RecommendationStrategy,
  RecommendationStrategyVersion,
  Profile,
  ProfileConversationCreateResult,
  ProfileConversationPayload,
  ProfileConversationResult,
  ProfileConversationRoundPayload,
  ProfileConversationRoundResult,
  ProfilePayload,
  ProfileUpdateTimelineResponse,
  SystemStatus,
  TeacherMessage,
  TeacherAuthorization,
  TeacherAuthorizationPayload,
  TeacherAuthorizationUpdatePayload,
  AuditLog,
  TeacherMessagePayload,
  UserAccount,
} from "./types";

const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string> }).env;

const API_ORIGIN =
  (typeof import.meta !== "undefined" && viteEnv?.VITE_API_BASE_URL
    ? String(viteEnv.VITE_API_BASE_URL)
    : typeof window !== "undefined"
      ? window.location.origin
      : "") || "";

const API_BASE_URL = API_ORIGIN ? `${API_ORIGIN.replace(/\/$/, "")}/api` : "/api";
let authToken: string | null = null;

function withQuery(path: string, params: Record<string, string | number | undefined>) {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") {
      searchParams.set(key, String(value));
    }
  });
  const query = searchParams.toString();
  return query ? `${path}?${query}` : path;
}

async function request<T>(path: string, init?: RequestInit, timeoutMs = 45000): Promise<T> {
  const hasBody = init?.body !== undefined;
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      headers: {
        ...(hasBody && !isFormData ? { "Content-Type": "application/json" } : {}),
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(init?.headers ?? {}),
      },
      ...init,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("请求超时。请确认后端已在 127.0.0.1:8000 运行，然后刷新页面重试。");
    }
    throw new Error("无法连接后端服务。请确认后端已在 127.0.0.1:8000 运行。");
  } finally {
    window.clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    const text = await response.text();
    const compact = text.trim().slice(0, 120).replace(/\s+/g, " ");
    if (/^\s*</.test(text) || /<!doctype html/i.test(text)) {
      throw new Error(
        "API returned an HTML page instead of JSON. Please check Vite proxy or VITE_API_BASE_URL configuration."
      );
    }
    throw new Error(compact || "API returned a non-JSON response.");
  }

  return response.json() as Promise<T>;
}

function parseDownloadFilename(response: Response, fallback: string) {
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = disposition.match(/filename="([^"]+)"/);
  return match?.[1] ?? fallback;
}

async function downloadFile(path: string, fallbackFilename: string) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Download failed: ${response.status}`);
  }
  const blob = await response.blob();
  const filename = parseDownloadFilename(response, fallbackFilename);
  return { blob, filename };
}

export const api = {
  setAuthToken: (token: string | null) => {
    authToken = token;
  },
  login: (payload: AuthCredentials) =>
    request<AuthResult>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  register: (payload: AuthRegisterPayload) =>
    request<AuthResult>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getCurrentUser: () => request<UserAccount>("/auth/me"),
  logout: () =>
    request<{ ok: boolean }>("/auth/logout", {
      method: "POST",
    }),
  resetPassword: (payload: ResetPasswordPayload) =>
    request<{ ok: boolean; message: string }>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listCourses: () => request<Course[]>("/courses"),
  getSystemStatus: () => request<SystemStatus>("/system/status"),
  getDiagramModelConfig: () => request<DiagramModelConfig>("/system/diagram-models"),
  updateDiagramModelConfig: (
    payload: Pick<
      DiagramModelConfig,
      "spark_tti_enabled" | "hidream_enabled" | "allow_student_choice" | "default_provider" | "primary_mode" | "tti_enhance" | "prompt_version"
    >
  ) =>
    request<DiagramModelConfig>("/system/diagram-models", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  getFixedEvalSummary: () => request<FixedEvalSummary | null>("/system/fixed-eval"),
  getAgentStatus: (profileId?: number) =>
    request<AgentStatus>(withQuery("/agents/status", { profile_id: profileId })),
  startAgentWorkflowTask: (profileId: number) =>
    request<AgentWorkflowTask>("/agents/tasks/start", {
      method: "POST",
      body: JSON.stringify({ profile_id: profileId }),
    }),
  getAgentWorkflowTask: (taskId: string) => request<AgentWorkflowTask>(`/agents/tasks/${taskId}`),
  listAgentWorkflowTasks: (profileId?: number, limit = 10) =>
    request<AgentWorkflowTask[]>(withQuery("/agents/tasks", { profile_id: profileId, limit })),
  retryAgentWorkflowTask: (
    taskId: string,
    payload?: { from_step?: string; force_full?: boolean }
  ) =>
    request<AgentWorkflowTask>(`/agents/tasks/${taskId}/retry`, {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),
  listWorkflowTraces: (taskId?: string, limit = 50) =>
    request<WorkflowTraceEvent[]>(withQuery("/agents/traces", { task_id: taskId, limit })),
  listWorkflowTraceTimeline: (limit = 10) =>
    request<WorkflowTraceTimeline[]>(withQuery("/agents/traces/timeline", { limit })),
  getEvaluationReport: (profileId?: number) =>
    request<EvaluationReport>(withQuery("/evaluation/report", { profile_id: profileId })),
  getGovernanceDashboard: () => request<GovernanceDashboard>("/governance/dashboard"),
  getRecommendationStrategy: () => request<RecommendationStrategy>("/governance/recommendation-strategy"),
  updateRecommendationStrategy: (payload: Partial<Pick<RecommendationStrategy, "weights" | "cooldown_days" | "exploration_rate">>) =>
    request<RecommendationStrategy>("/governance/recommendation-strategy", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  listRecommendationStrategyVersions: () =>
    request<RecommendationStrategyVersion[]>("/governance/recommendation-strategy/versions"),
  rollbackRecommendationStrategy: (strategyVersion: string) =>
    request<RecommendationStrategy>(`/governance/recommendation-strategy/versions/${encodeURIComponent(strategyVersion)}/rollback`, {
      method: "POST",
    }),
  listInterventions: (profileId?: number) =>
    request<InterventionTask[]>(withQuery("/interventions", { profile_id: profileId })),
  createIntervention: (payload: InterventionPayload) =>
    request<InterventionTask>("/interventions", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateInterventionStatus: (taskId: number, payload: { status: string; student_feedback?: string; post_score?: number | null }) =>
    request<InterventionTask>(`/interventions/${taskId}/status`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateIntervention: (taskId: number, payload: Partial<InterventionPayload & { status: string }>) =>
    request<InterventionTask>(`/interventions/${taskId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  listAssessmentBatches: (profileId?: number) =>
    request<AssessmentBatch[]>(withQuery("/assessments", { profile_id: profileId })),
  createAssessmentBatch: (payload: AssessmentBatchPayload) =>
    request<AssessmentBatch>("/assessments", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  submitAssessmentBatch: (batchId: number, payload: { score: number; evidence_summary?: string }) =>
    request<AssessmentBatch>(`/assessments/${batchId}/submit`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  submitAssessmentAnswer: (batchId: number, payload: AssessmentAnswerPayload) =>
    request<AssessmentAnswer>(`/assessments/${batchId}/answers`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listAssessmentAnswers: (batchId: number) =>
    request<AssessmentAnswer[]>(`/assessments/${batchId}/answers`),
  listAssessmentCorrections: (profileId?: number) =>
    request<AssessmentCorrection[]>(withQuery("/assessments/corrections", { profile_id: profileId })),
  createAssessmentCorrection: (payload: AssessmentCorrectionPayload) =>
    request<AssessmentCorrection>("/assessments/corrections", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getAssessmentQuality: () => request<AssessmentQuality>("/assessments/quality"),
  listAssessmentQuestions: (courseId?: number) =>
    request<AssessmentQuestion[]>(withQuery("/assessments/questions", { course_id: courseId })),
  uploadAssessmentQuestions: async (file: File, courseId = 1) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("course_id", String(courseId));
    return request<AssessmentQuestionUploadResponse>("/assessments/questions/upload", {
      method: "POST",
      body: formData,
    });
  },
  listClassCohorts: () => request<ClassCohort[]>("/authorizations/classes"),
  listTeacherAuthorizations: () => request<TeacherAuthorization[]>("/authorizations/teacher-course"),
  createTeacherAuthorization: (payload: TeacherAuthorizationPayload) =>
    request<TeacherAuthorization>("/authorizations/teacher-course", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateTeacherAuthorization: (authorizationId: number, payload: TeacherAuthorizationUpdatePayload) =>
    request<TeacherAuthorization>(`/authorizations/teacher-course/${authorizationId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  revokeTeacherAuthorization: (authorizationId: number) =>
    request<TeacherAuthorization>(`/authorizations/teacher-course/${authorizationId}/revoke`, { method: "POST" }),
  activateTeacherAuthorization: (authorizationId: number) =>
    request<TeacherAuthorization>(`/authorizations/teacher-course/${authorizationId}/activate`, { method: "POST" }),
  expireOverdueTeacherAuthorizations: () =>
    request<{ ok: boolean; expired_count: number }>("/authorizations/teacher-course/expire-overdue", { method: "POST" }),
  listAuditLogs: (limit = 50) => request<AuditLog[]>(withQuery("/authorizations/audit-logs", { limit })),
  updateRecommendationAbTest: (payload: Record<string, string | number | boolean>) =>
    request<Record<string, string | number | boolean>>("/governance/recommendation-ab-test", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  listKnowledgeDocuments: () => request<KnowledgeDocument[]>("/knowledge/documents"),
  getKnowledgeDocument: (documentId: number) => request<KnowledgeDocumentDetail>(`/knowledge/documents/${documentId}`),
  searchKnowledge: (payload: KnowledgeSearchPayload) =>
    request<KnowledgeSearchResult[]>("/knowledge/search", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  askKnowledge: (payload: KnowledgeAskPayload) =>
    request<KnowledgeAnswer>("/knowledge/ask", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  generateKnowledgeExplainDiagram: (payload: { question: string; answer: string; evidence?: string[] }) =>
    request<KnowledgeExplainDiagramResult>("/knowledge/diagram", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  uploadKnowledgeFile: async (file: File, courseName = "当前课程") => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("course_name", courseName);

    return request<KnowledgeUploadResponse>("/knowledge/upload", {
      method: "POST",
      body: formData,
    });
  },
  reindexKnowledge: () =>
    request<KnowledgeReindexResponse>("/knowledge/reindex", {
      method: "POST",
    }),
  deleteKnowledgeDocument: (documentId: number) =>
    request<KnowledgeDeleteResponse>(`/knowledge/documents/${documentId}`, {
      method: "DELETE",
    }),
  listProfiles: () => request<Profile[]>("/profiles"),
  getProfileUpdateTimeline: (profileId: number) =>
    request<ProfileUpdateTimelineResponse>(`/profiles/${profileId}/update-timeline`),
  createProfile: (payload: ProfilePayload) =>
    request<Profile>("/profiles", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  parseProfileConversation: (payload: ProfileConversationPayload) =>
    request<ProfileConversationResult>("/profile-ai/conversation", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  parseProfileConversationRound: (payload: ProfileConversationRoundPayload) =>
    request<ProfileConversationRoundResult>("/profile-ai/conversation/round", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createProfileFromConversation: (payload: ProfileConversationPayload) =>
    request<ProfileConversationCreateResult>("/profile-ai/conversation/create", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listLearningPaths: (profileId?: number) =>
    request<LearningPath[]>(withQuery("/learning-paths", { profile_id: profileId })),
  adjustLearningPath: (profileId: number, reason?: string) =>
    request<LearningPathAdjustResult>("/learning-paths/adjust", {
      method: "POST",
      body: JSON.stringify({ profile_id: profileId, reason }),
    }),
  replanLearningPath: (profileId: number, reason?: string) =>
    request<LearningPathAdjustResult>("/learning-paths/replan", {
      method: "POST",
      body: JSON.stringify({ profile_id: profileId, reason }),
    }),
  listLearningBehaviors: (profileId?: number) =>
    request<LearningBehavior[]>(withQuery("/learning-behaviors", { profile_id: profileId })),
  createLearningBehavior: (payload: LearningBehaviorPayload) =>
    request<LearningBehaviorCreateResult>("/learning-behaviors", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listResources: (profileId?: number, resourceType?: string, stage?: number) =>
    request<LearningResource[]>(
      withQuery("/resources", { profile_id: profileId, resource_type: resourceType, stage })
    ),
  listRecommendedResources: (profileId: number, stage?: number) =>
    request<LearningResource[]>(withQuery("/resources/recommended", { profile_id: profileId, stage })),
  createRecommendationFeedback: (resourceId: number, payload: ResourceRecommendationFeedbackPayload) =>
    request<ResourceRecommendationFeedbackResult>(`/resources/${resourceId}/recommendation-feedback`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  generateKnowledgeDiagram: (
    resourceId: number,
    options?: { provider?: string; force_tti?: boolean }
  ) =>
    request<KnowledgeDiagramResult>(`/resources/${resourceId}/knowledge-diagram`, {
      method: "POST",
      body: JSON.stringify({
        ...(options?.provider ? { provider: options.provider } : {}),
        force_tti: options?.force_tti ?? false,
      }),
    }),
  generateVideoDraft: (resourceId: number) =>
    request<VideoDraftResult>(`/resources/${resourceId}/video-draft`, {
      method: "POST",
    }),
  generateResourceDocument: (resourceId: number) =>
    request<ResourceDocumentResult>(`/resources/${resourceId}/document`, {
      method: "POST",
    }),
  generatePptFile: (resourceId: number) =>
    request<PptFileResult>(`/resources/${resourceId}/ppt-file`, { method: "POST" }, 300000),
  enrichResourceDocuments: (profileId: number) =>
    request<ResourceDocumentBatchResult>(`/resources/enrich-documents?profile_id=${profileId}`, {
      method: "POST",
    }),
  downloadResourceFile: (
    resourceId: number,
    format: "docx" | "markdown" | "asset" | "pptx",
    fallbackFilename: string
  ) => downloadFile(`/resources/${resourceId}/download?format=${format}`, fallbackFilename),
  listTeacherMessages: (profileId: number, unreadOnly = false) =>
    request<TeacherMessage[]>(
      withQuery("/teacher-messages", {
        profile_id: profileId,
        unread_only: unreadOnly ? "true" : undefined,
      })
    ),
  createTeacherMessage: (payload: TeacherMessagePayload) =>
    request<TeacherMessage>("/teacher-messages", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  markTeacherMessagesRead: (profileId: number) =>
    request<{ ok: boolean; updated_count: number }>("/teacher-messages/mark-read", {
      method: "POST",
      body: JSON.stringify({ profile_id: profileId }),
    }),
  reviewResource: (resourceId: number, payload: { status: "teacher_approved" | "teacher_rejected"; note?: string }) =>
    request<LearningResource>(`/resources/${resourceId}/review`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
