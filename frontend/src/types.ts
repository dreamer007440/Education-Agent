export type Course = {
  id: number;
  name: string;
  description: string;
};

export type UserRole = "student" | "teacher" | "admin";

export type UserAccount = {
  id: number;
  username: string;
  display_name: string;
  role: UserRole;
  created_at: string;
};

export type AuthCredentials = {
  username: string;
  password: string;
  role: UserRole;
};

export type AuthRegisterPayload = AuthCredentials & {
  display_name: string;
};

export type ResetPasswordPayload = {
  username: string;
  role: UserRole;
  new_password: string;
};

export type AuthResult = {
  token: string;
  user: UserAccount;
};

export type Profile = {
  id: number;
  user_id?: number | null;
  course_id: number;
  major: string;
  grade: string;
  learning_goal: string;
  foundation_level: string;
  weak_points: string;
  learning_preference: string;
  weekly_hours: number;
  common_mistakes: string;
  coding_ability: string;
  cognitive_style: string;
  attention_span: string;
  preferred_modality: string;
  practice_preference: string;
  self_regulation_level: string;
  emotion_risk: string;
  current_focus: string;
  mastery_snapshot_json: string;
  behavior_summary_json: string;
  profile_version: number;
  profile_summary: string;
  dynamic_insight: string;
  recommended_actions_json: string;
  risk_alerts_json: string;
};

export type ProfilePayload = Omit<
  Profile,
  "id" | "profile_summary" | "mastery_snapshot_json" | "behavior_summary_json" | "profile_version" | "dynamic_insight" | "recommended_actions_json" | "risk_alerts_json"
>;

export type ProfileConversationPayload = {
  course_id?: number;
  conversation_text: string;
};

export type ProfileFieldChange = {
  field: string;
  label: string;
  previous: string;
  current: string;
};

export type ProfileConversationResult = {
  extracted_profile: Record<string, string | number>;
  profile_summary: string;
  dynamic_insight: string;
  recommended_actions: string[];
  risk_alerts: string[];
  update_log: ProfileFieldChange[];
  /** llm：LLM 结构化 JSON；rules_fallback：规则兜底（旧后端可能缺省） */
  extraction_mode?: string;
  field_confidence?: Record<string, number>;
  extraction_note?: string | null;
};

/** POST /profile-ai/conversation/create：解析并直接建档 */
export type ProfileConversationCreateResult = ProfileConversationResult & {
  created_profile_id: number;
  created_profile: Profile;
};

/** POST /profile-ai/conversation/round：单轮对话解析（实时预览） */
export type ProfileConversationRoundPayload = {
  course_id?: number;
  conversation_text: string;
  current_round?: number;
};

export type ProfileConversationRoundResult = {
  extracted_profile: Record<string, string | number>;
  profile_summary: string;
  field_confidence: Record<string, number>;
  follow_up_suggestions: string[];
  low_confidence_fields: string[];
  extraction_mode: string;
  extraction_note: string | null;
  completeness_score: number;
};

export type LearningPath = {
  id: number;
  course_id: number;
  profile_id: number;
  title: string;
  goal: string;
  total_stages: number;
  status: string;
  current_stage: number;
  path_version: number;
  adjust_reason: string;
  weekly_plan_json: string;
  stages_json: string;
  stages: LearningStage[];
};

export type LearningBehaviorEventType =
  | "lesson_complete"
  | "practice_complete"
  | "quiz_submit"
  | "qa_interaction"
  | "reflection_note"
  | "resource_open"
  | "resource_export"
  | "diagram_generate"
  | "video_draft_generate"
  | "resource_exposure"
  | "resource_click"
  | "resource_start"
  | "resource_complete"
  | "resource_favorite"
  | "resource_skip"
  | "resource_too_hard"
  | "resource_too_easy"
  | "resource_irrelevant"
  | "resource_format_dislike";

export type LearningEngagementLevel = "high" | "medium" | "low";

export type LearningBehavior = {
  id: number;
  profile_id: number;
  path_id: number | null;
  event_type: LearningBehaviorEventType;
  stage: number;
  duration_minutes: number;
  score: number | null;
  engagement_level: LearningEngagementLevel;
  note: string;
  trigger_adjustment: boolean;
  created_at: string;
};

export type LearningBehaviorCreateResult = {
  behavior: LearningBehavior;
  profile_update: {
    profile_version_before: number;
    profile_version_after: number;
    changed_fields: string[];
    summary: string;
  } | null;
  path_update: LearningPath | null;
  resource_regenerated: boolean;
};

export type LearningBehaviorPayload = {
  profile_id: number;
  event_type: LearningBehaviorEventType;
  stage?: number;
  duration_minutes?: number;
  score?: number | null;
  engagement_level?: LearningEngagementLevel;
  note?: string;
  trigger_adjustment?: boolean;
};

export type LearningPathAdjustResult = {
  path: LearningPath;
  adjustment_summary: string;
  behavior_summary: string[];
};

export type TeacherMessageType = "reminder" | "resource_review";

export type TeacherMessage = {
  id: number;
  profile_id: number;
  resource_id?: number | null;
  message_type: TeacherMessageType;
  title: string;
  content: string;
  review_status?: "approved" | "rejected" | null;
  read: boolean;
  created_at: string;
};

export type TeacherMessagePayload = {
  profile_id: number;
  resource_id?: number | null;
  message_type: TeacherMessageType;
  title: string;
  content: string;
  review_status?: "approved" | "rejected" | null;
};

export type LearningStage = {
  stage: number;
  title: string;
  objective: string;
  prerequisites: string[];
  recommended_resource_types: string[];
  estimated_minutes: number;
  completion_criteria: string[];
  next_action: string;
  focus_topic: string;
};

export type DiagramModelOption = {
  id: string;
  label: string;
  enabled: boolean;
  available: boolean;
  description: string;
};

export type DiagramModelConfig = {
  spark_tti_enabled: boolean;
  hidream_enabled: boolean;
  allow_student_choice: boolean;
  default_provider: "spark_tti" | "hidream";
  primary_mode: "structured" | "tti";
  tti_enhance: boolean;
  prompt_version: string;
  student_choice_enabled: boolean;
  available_providers: DiagramModelOption[];
  spark_tti_available: boolean;
  hidream_available: boolean;
};

export type KnowledgeDiagramResult = {
  ok: boolean;
  resource_id: number;
  asset_url: string | null;
  asset_kind: string | null;
  provider: string | null;
  model_used: string | null;
  diagram_engine?: string | null;
  retries_used: number;
  error: string | null;
};

export type VideoDraftResult = {
  ok: boolean;
  resource_id: number;
  json_url: string | null;
  markdown_url: string | null;
  model_used: string | null;
  retries_used: number;
  error: string | null;
};

export type ResourceDocumentResult = {
  ok: boolean;
  resource_id: number;
  markdown_file_url: string | null;
  document_file_url: string | null;
  document_file_ready: boolean;
  error: string | null;
};

export type PptFileResult = {
  ok: boolean;
  resource_id: number;
  ppt_file_url: string | null;
  ppt_file_ready: boolean;
  sid: string | null;
  total_pages: number | null;
  error: string | null;
};

export type ResourceDocumentBatchResult = {
  ok: boolean;
  profile_id: number;
  processed: number;
  ready_count: number;
};

export type LearningResource = {
  id: number;
  course_id: number;
  profile_id: number;
  resource_type: string;
  title: string;
  content: string;
  summary: string;
  difficulty_level: string;
  estimated_minutes: number;
  target_stage: number;
  generation_reason: string;
  review_status: string;
  modality: string;
  resource_meta_json: string;
  source_refs: string;
};

export type ResourceRecommendationFeedbackType =
  | "resource_exposure"
  | "resource_click"
  | "resource_start"
  | "resource_complete"
  | "resource_favorite"
  | "resource_skip"
  | "resource_too_hard"
  | "resource_too_easy"
  | "resource_irrelevant"
  | "resource_format_dislike";

export type ResourceRecommendationFeedbackPayload = {
  profile_id: number;
  feedback_type: ResourceRecommendationFeedbackType;
  recommendation_id?: string | null;
  note?: string;
};

export type ResourceRecommendationFeedbackResult = {
  ok: boolean;
  behavior_id: number;
  resource_id: number;
  feedback_type: ResourceRecommendationFeedbackType;
};

export type InterventionTask = {
  id: number;
  profile_id: number;
  resource_id: number | null;
  teacher_user_id: number | null;
  trigger_reason: string;
  target_knowledge_points: string;
  task_payload_json: string;
  priority: string;
  status: string;
  teacher_note: string;
  student_feedback: string;
  pre_score: number | null;
  post_score: number | null;
  improvement: number | null;
  due_at: string | null;
  created_at: string;
  updated_at: string;
};

export type InterventionPayload = {
  profile_id: number;
  resource_id?: number | null;
  trigger_reason: string;
  target_knowledge_points?: string[];
  task_type?: string;
  assigned_resource_ids?: number[];
  assessment_batch_id?: number | null;
  priority?: "low" | "medium" | "high";
  due_at?: string | null;
  teacher_note?: string;
};

export type AssessmentBatch = {
  id: number;
  profile_id: number;
  course_id: number;
  batch_type: string;
  stage: number;
  knowledge_points_json: string;
  question_set_json: string;
  status: string;
  score: number | null;
  evidence_summary: string;
  created_at: string;
  completed_at: string | null;
};

export type AssessmentAnswerPayload = {
  question_id?: number | null;
  knowledge_point?: string;
  difficulty?: string;
  answer_text?: string;
  score?: number | null;
  duration_seconds?: number;
  hint_count?: number;
  mistake_tag?: string;
  rubric_feedback?: string;
};

export type AssessmentAnswer = {
  id: number;
  batch_id: number;
  profile_id: number;
  question_id: number | null;
  knowledge_point: string;
  difficulty: string;
  answer_text: string;
  score: number;
  duration_seconds: number;
  hint_count: number;
  mistake_tag: string;
  rubric_feedback: string;
  created_at: string;
};

export type AssessmentCorrection = {
  id: number;
  answer_id: number;
  batch_id: number;
  profile_id: number;
  question_id: number | null;
  knowledge_point: string;
  mistake_tag: string;
  original_answer: string;
  correction_text: string;
  reflection_summary: string;
  teacher_feedback: string;
  status: string;
  created_at: string;
  updated_at: string;
};

export type AssessmentCorrectionPayload = {
  answer_id: number;
  correction_text: string;
  reflection_summary?: string;
};

export type AssessmentQuality = {
  question_count: number;
  answer_count: number;
  average_score: number;
  average_duration_seconds: number;
  average_hint_count: number;
  difficulty_distribution: Record<string, number>;
  abnormal_question_count: number;
  top_mistake_tags: Record<string, number>;
  discrimination_average: number;
  reliability_average: number;
  cooling_question_count: number;
  quality_status_distribution: Record<string, number>;
  question_samples: Array<Record<string, string | number | null>>;
};

export type AssessmentQuestion = {
  id: number;
  course_id: number;
  knowledge_point: string;
  difficulty: string;
  cognitive_level: string;
  question_type: string;
  equivalent_group: string;
  version: string;
  prompt: string;
  standard_answer: string;
  rubric: string;
  exposure_count: number;
  discrimination_index: number;
  reliability_score: number;
  quality_status: string;
  status: string;
  created_at: string;
};

export type AssessmentQuestionUploadResponse = {
  ok: boolean;
  filename: string;
  course_id: number;
  parsed_count: number;
  imported_count: number;
  skipped_count: number;
};

export type ClassCohort = {
  id: number;
  course_id: number;
  name: string;
  class_code: string;
  description: string;
  created_at: string;
};

export type TeacherAuthorization = {
  id: number;
  teacher_user_id: number;
  course_id: number;
  cohort_id: number | null;
  class_scope: string;
  authorization_role: string;
  status: string;
  expires_at: string | null;
  granted_by_user_id: number | null;
  created_at: string;
};

export type TeacherAuthorizationPayload = {
  teacher_user_id: number;
  course_id: number;
  cohort_id?: number | null;
  class_scope?: string;
  authorization_role?: "teacher" | "assistant" | "temporary";
  expires_at?: string | null;
};

export type TeacherAuthorizationUpdatePayload = Partial<
  Pick<TeacherAuthorization, "cohort_id" | "class_scope" | "authorization_role" | "status" | "expires_at">
>;

export type AuditLog = {
  id: number;
  actor_user_id: number | null;
  action: string;
  target_type: string;
  target_id: string;
  result: string;
  detail_json: string;
  created_at: string;
};

export type AssessmentBatchPayload = {
  profile_id: number;
  batch_type: "diagnostic" | "stage" | "delayed" | "transfer";
  stage?: number;
  knowledge_points?: string[];
  question_count?: number;
};

export type RecommendationStrategy = {
  strategy_version: string;
  weights: Record<string, number>;
  cooldown_days: number;
  exploration_rate: number;
  updated_at: string;
};

export type RecommendationStrategyVersion = RecommendationStrategy & {
  id: number;
  status: string;
  change_note: string;
};

export type GovernanceDashboard = {
  recommendation: Record<string, string | number>;
  learning_effect: Record<string, string | number>;
  intervention: Record<string, string | number>;
  assessment: Record<string, string | number>;
  strategy: RecommendationStrategy;
  ab_test: Record<string, string | number | boolean>;
  drilldown: Record<string, unknown>;
  strategy_effect_curve?: Array<Record<string, string | number>>;
};

export type KnowledgeDocument = {
  id: number;
  course_id: number;
  title: string;
  source_type: string;
  source_path: string;
  chapter: string;
  source_label: string;
  status: string;
  review_status: string;
};

export type KnowledgeDocumentDetail = KnowledgeDocument & {
  content: string;
};

export type KnowledgeSearchPayload = {
  query: string;
  course_id?: number;
  limit?: number;
};

export type KnowledgeSearchResult = {
  chunk_id: number;
  document_id: number;
  title: string;
  chapter: string;
  section: string;
  content: string;
  keywords: string;
  score: number;
};

export type KnowledgeSource = {
  document_id: number;
  title: string;
  chapter: string;
  section: string;
  chunk_id: number;
  excerpt: string;
  evidence_weight: number;
};

export type KnowledgeAskPayload = {
  question: string;
  course_id?: number;
  limit?: number;
};

export type KnowledgeAnswer = {
  question: string;
  answer: string;
  source_refs: string[];
  sources: KnowledgeSource[];
  basis_summary: string;
  grounded: boolean;
  confidence: number;
  review_status: string;
  evidence: string[];
  evidence_map: Array<{
    index: number;
    title: string;
    chunk_id: number;
    chapter: string;
    section: string;
    support: string;
    score: number;
    evidence_weight: number;
  }>;
  safety_strategy: string[];
  review_trace: string[];
  insufficiency_reason: string | null;
  llm_fallback: boolean;
  llm_error: string | null;
  llm_mode: string;
};

export type KnowledgeExplainDiagramResult = {
  ok: boolean;
  asset_url: string | null;
  error: string | null;
  asset_kind: string | null;
};

export type KnowledgeUploadResponse = {
  filename: string;
  saved_path: string;
  imported_documents: number;
  imported_chunks: number;
};

export type KnowledgeReindexResponse = {
  imported_documents: number;
  imported_chunks: number;
  total_documents: number;
  total_chunks: number;
};

export type KnowledgeDeleteResponse = {
  document_id: number;
  title: string;
  deleted: boolean;
};

export type SystemStatus = {
  app_name: string;
  app_env: string;
  llm_enabled: boolean;
  llm_available: boolean;
  knowledge_document_count: number;
  knowledge_chunk_count: number;
  stream_enabled: boolean;
  workflow_checkpoint_enabled?: boolean;
  workflow_trace_enabled?: boolean;
  workflow_trace_count?: number;
  langfuse_configured?: boolean;
  safety_blocked_resource_count: number;
  multimodal_asset_total: number;
  multimodal_asset_new_7d: number;
  multimodal_asset_type_ratio: Record<string, number>;
};

export type FixedEvalItem = {
  id: string;
  question?: string | null;
  expected_mode: string;
  grounded: boolean;
  cited: boolean;
  review_status: string;
  confidence: number;
  result: string;
  insufficiency_reason?: string | null;
};

export type FixedEvalSummary = {
  total_questions: number;
  grounded_total: number;
  grounded_hit: number;
  grounded_cited: number;
  reject_total: number;
  reject_correct: number;
  hit_rate: number;
  citation_rate: number;
  correct_reject_rate: number;
  overall_reject_rate: number;
  generated_at: string | null;
  knowledge_document_count: number | null;
  knowledge_chunk_count: number | null;
  knowledge_version?: string | null;
  import_batch?: string | null;
  output_markdown: string | null;
  items: FixedEvalItem[];
};

export type AgentCard = {
  key: string;
  name: string;
  title: string;
  status: string;
  responsibility: string;
  input_summary: string;
  output_summary: string;
  highlight: string;
  decision_basis: string[];
  handoff_summary: string;
  failure_strategy: string;
  evidence_count: number;
};

export type AgentStep = {
  step: number;
  agent_key: string;
  agent_name: string;
  status: string;
  description: string;
};

export type AgentStatus = {
  active_profile_id: number | null;
  flow_title: string;
  agents: AgentCard[];
  steps: AgentStep[];
  latest_workflow_task?: AgentWorkflowTask | null;
};

export type AgentWorkflowTaskStep = {
  key: string;
  name: string;
  status: string;
  message: string;
  elapsed_ms: number;
  input_summary: string;
  output_summary: string;
  artifact_refs: string[];
  handoff_to: string;
  retry_count: number;
};

export type WorkflowTraceEvent = {
  id: number;
  trace_id: string;
  task_id: string;
  profile_id: number;
  step_key: string | null;
  event_type: string;
  status: string;
  elapsed_ms: number;
  message: string;
  metadata: Record<string, unknown>;
  created_at_ms: number;
};

export type WorkflowTraceTimelineStep = {
  step_key: string | null;
  event_type: string;
  status: string;
  elapsed_ms: number;
  message: string;
  created_at_ms: number;
};

export type WorkflowTraceTimeline = {
  task_id: string;
  profile_id: number;
  status: string;
  total_elapsed_ms: number;
  created_at_ms: number;
  steps: WorkflowTraceTimelineStep[];
  event_count: number;
};

export type AgentWorkflowTask = {
  task_id: string;
  profile_id: number;
  status: string;
  created_at_ms: number;
  updated_at_ms: number;
  started_at_ms: number | null;
  finished_at_ms: number | null;
  error: string | null;
  retry_count: number;
  failed_step_key: string | null;
  checkpoints: Record<string, Record<string, unknown>>;
  steps: AgentWorkflowTaskStep[];
};

export type EvaluationMetric = {
  key: string;
  label: string;
  value: number;
  trend: string;
};

export type EvaluationRecommendation = {
  title: string;
  description: string;
};

export type EvaluationInsight = {
  title: string;
  description: string;
};

export type EvaluationComparison = {
  label: string;
  before: number;
  after: number;
  delta: number;
};

export type EvaluationLoopClosure = {
  portrait_updated: boolean;
  path_adjusted: boolean;
  resource_recommended_again: boolean;
  adjustment_trigger_count: number;
  latest_action: string;
  latest_summary: string;
};

export type KnowledgeMasteryEvidence = {
  knowledge_point: string;
  mastery: number;
  evidence_count: number;
  confidence: string;
  basis: string;
};

export type EvaluationLayer = {
  key: string;
  label: string;
  score: number;
  sample_count: number;
  confidence_interval: string;
  model: string;
  evidence: string;
};

export type EvaluationReport = {
  profile_id: number | null;
  report_title: string;
  summary: string;
  metrics: EvaluationMetric[];
  evaluation_basis: string[];
  path_adjustments: EvaluationInsight[];
  weak_point_change: string[];
  resource_usage: Array<Record<string, string | number>>;
  recommendations: EvaluationRecommendation[];
  comparisons: EvaluationComparison[];
  loop_closure: EvaluationLoopClosure | null;
  stream_enabled: boolean;
  workflow_checkpoint_enabled?: boolean;
  safety_blocked_count: number;
  safety_block_rate: number;
  multimodal_asset_total: number;
  multimodal_asset_new_7d: number;
  multimodal_asset_type_ratio: Record<string, number>;
  credibility_signals: string[];
  safety_layers: string[];
  demo_storyline: string[];
  knowledge_mastery_evidence: KnowledgeMasteryEvidence[];
  layered_effects?: EvaluationLayer[];
};

export type ProfileUpdateTimelineItem = {
  timestamp: string;
  event_type: string;
  changed_fields: string[];
  summary: string;
  score: number | null;
  engagement_level: string;
};

export type ProfileUpdateTimelineResponse = {
  timeline: ProfileUpdateTimelineItem[];
};
