import { useEffect, useMemo, useState } from "react";

import { api } from "../api";
import { ZhixueLogo } from "../components/brand/ZhixueLogo";
import { FeedbackEntry } from "../components/FeedbackEntry";
import { localizeEnglishText } from "../localization";
import { sendTeacherMessage } from "../teacherFeedback";
import { getResourceTypeLabelZh } from "../resourceTypeLabels";
import type {
  Course,
  FixedEvalSummary,
  AssessmentQuality,
  AssessmentQuestion,
  InterventionTask,
  AssessmentCorrection,
  KnowledgeDocument,
  KnowledgeDocumentDetail,
  LearningBehavior,
  LearningPath,
  LearningResource,
  Profile,
  UserAccount,
} from "../types";

type TeacherTab = "overview" | "students" | "knowledge" | "review" | "evaluation";
type MasteryFilter = "all" | "warning" | "normal" | "excellent";
type ReviewFilter = "all" | "pending" | "approved" | "rejected";

type TeacherStudentRow = {
  id: number;
  name: string;
  major: string;
  grade: string;
  courseName: string;
  mastery: number;
  currentStage: number;
  totalStages: number;
  weakPoints: string[];
  activity: string;
  currentFocus: string;
  generatedResources: number;
  pendingResources: number;
};

type ReviewDecision = {
  status: "approved" | "rejected";
  note: string;
  handledAt: string;
};

const tabs: Array<{ key: TeacherTab; label: string }> = [
  { key: "overview", label: "班级概览" },
  { key: "students", label: "学生管理" },
  { key: "knowledge", label: "知识库管理" },
  { key: "review", label: "资源审核" },
  { key: "evaluation", label: "评测管理" },
];

const reminderTemplates = [
  "本周请优先完成当前阶段的核心练习，并在学习后补充反思记录。",
  "你最近在薄弱知识点上停留较久，建议先回看讲义，再完成一组基础题。",
  "你的学习进度略慢于计划，请按学习路径补齐第当前阶段的关键任务。",
];

const rejectReasonTemplates = [
  "内容表达偏泛，缺少贴合学生当前阶段的讲解重点。",
  "练习题梯度不够清晰，建议补充基础题和进阶题的区分。",
  "资源结构较松散，需要补充学习目标和使用建议。",
  "示例不够贴近课程场景，建议结合当前章节案例重写。",
];

function parseJsonArray<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function getMasteryScore(profile: Profile) {
  const snapshot = parseJsonArray<Array<{ value?: number }>>(profile.mastery_snapshot_json, []);
  const values = snapshot.map((item) => Number(item.value ?? 0)).filter((item) => Number.isFinite(item) && item > 0);
  if (values.length === 0) {
    return 0;
  }
  return Math.round(values.reduce((sum, item) => sum + item, 0) / values.length);
}

function splitWeakPoints(raw: string) {
  return raw
    .split(/[，、；;\n]/)
    .map((item) => localizeEnglishText(item).trim())
    .filter(Boolean);
}

function parseInterventionKnowledgePoints(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.map((item) => localizeEnglishText(String(item)).trim()).filter(Boolean);
    }
  } catch {
    // 兼容历史普通文本
  }

  return value
    .split(/[,，、;；\n]/)
    .map((item) => localizeEnglishText(item).trim())
    .filter(Boolean);
}

function formatInterventionKnowledgePoints(value: string) {
  const points = parseInterventionKnowledgePoints(value);
  return points.length > 0 ? points.join("、") : "暂无目标知识点";
}

function interventionStatusLabel(status: string) {
  if (status === "pending") return "草稿";
  if (status === "issued") return "已下发";
  if (status === "student_confirmed") return "学生已确认";
  if (status === "in_progress") return "执行中";
  if (status === "completed") return "已完成";
  if (status === "ineffective_escalated") return "效果不足，需升级";
  return localizeEnglishText(status || "未设置");
}

function interventionPriorityLabel(priority: string) {
  if (priority === "high") return "高优先级";
  if (priority === "low") return "低优先级";
  return "中优先级";
}

function functionSourceLabel(triggerReason: string) {
  if (!triggerReason) return "暂无触发原因";
  return localizeEnglishText(triggerReason);
}

function buildActivityLabel(items: LearningBehavior[]) {
  if (items.length === 0) {
    return "暂无学习记录";
  }

  const latest = [...items].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
  const latestTime = Date.parse(latest.created_at);
  if (Number.isFinite(latestTime)) {
    const diffDays = Math.floor((Date.now() - latestTime) / (24 * 60 * 60 * 1000));
    if (diffDays >= 3) {
      return `${diffDays}天未学习`;
    }
  }

  if (latest.engagement_level === "low") {
    return "近期参与度偏低";
  }

  if (latest.score != null) {
    return `最近测验 ${latest.score} 分`;
  }

  return "近期有学习活动";
}

function scoreLevel(mastery: number) {
  if (mastery >= 90) return "优秀";
  if (mastery >= 75) return "良好";
  if (mastery >= 60) return "中等";
  return "预警";
}

function reviewLabel(resource: LearningResource, decision?: ReviewDecision) {
  if (decision?.status === "approved" || resource.review_status === "teacher_approved") return "已通过";
  if (decision?.status === "rejected" || resource.review_status === "teacher_rejected") return "已驳回";
  if (resource.review_status.includes("blocked")) return "已拦截";
  if (resource.review_status === "pending_teacher_review") return "待审核";
  if (resource.review_status.includes("grounded")) return "已通过";
  return "待审核";
}

function previewContent(content: string, limit = 220) {
  const plain = localizeEnglishText(content).replace(/\s+/g, " ").trim();
  if (plain.length <= limit) {
    return plain || "暂无内容摘要";
  }
  return `${plain.slice(0, limit)}...`;
}

function parseReviewMeta(metaJson: string) {
  try {
    const parsed = JSON.parse(metaJson) as {
      recommendation_reasons?: string[];
      matched_profile_signals?: string[];
      stage_alignment?: { objective?: string; focus?: string };
      resource_role_in_loop?: string;
    };
    return {
      recommendationReasons: Array.isArray(parsed.recommendation_reasons) ? parsed.recommendation_reasons : [],
      matchedSignals: Array.isArray(parsed.matched_profile_signals) ? parsed.matched_profile_signals : [],
      stageObjective: parsed.stage_alignment?.objective ?? "",
      focus: parsed.stage_alignment?.focus ?? "",
      loopRole: parsed.resource_role_in_loop ?? "",
    };
  } catch {
    return {
      recommendationReasons: [] as string[],
      matchedSignals: [] as string[],
      stageObjective: "",
      focus: "",
      loopRole: "",
    };
  }
}

function formatDateTime(value?: string | null) {
  if (!value) return "暂无";
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return value;
  return new Date(timestamp).toLocaleString("zh-CN", { hour12: false });
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function buildDiffLines(previous: string, current: string) {
  const before = previous.split(/\r?\n/);
  const after = current.split(/\r?\n/);
  const maxLength = Math.max(before.length, after.length);

  return Array.from({ length: maxLength }, (_, index) => {
    const previousLine = before[index] ?? "";
    const currentLine = after[index] ?? "";

    if (!previousLine && currentLine) {
      return { type: "added" as const, previousLine: "", currentLine };
    }
    if (previousLine && !currentLine) {
      return { type: "removed" as const, previousLine, currentLine: "" };
    }
    if (previousLine !== currentLine) {
      return { type: "changed" as const, previousLine, currentLine };
    }
    return { type: "same" as const, previousLine, currentLine };
  });
}

export function TeacherDashboardPage({ user, onLogout }: { user: UserAccount; onLogout: () => void }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<TeacherTab>("overview");
  const [courses, setCourses] = useState<Course[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [paths, setPaths] = useState<LearningPath[]>([]);
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [behaviors, setBehaviors] = useState<LearningBehavior[]>([]);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [fixedEval, setFixedEval] = useState<FixedEvalSummary | null>(null);
  const [assessmentQuality, setAssessmentQuality] = useState<AssessmentQuality | null>(null);
  const [assessmentQuestions, setAssessmentQuestions] = useState<AssessmentQuestion[]>([]);
  const [assessmentQuestionFile, setAssessmentQuestionFile] = useState<File | null>(null);
  const [assessmentQuestionUploading, setAssessmentQuestionUploading] = useState(false);
  const [interventions, setInterventions] = useState<InterventionTask[]>([]);
  const [corrections, setCorrections] = useState<AssessmentCorrection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const [searchKeyword, setSearchKeyword] = useState("");
  const [masteryFilter, setMasteryFilter] = useState<MasteryFilter>("all");
  const [studentStageFilter, setStudentStageFilter] = useState<number | "all">("all");
  const [detailStudentId, setDetailStudentId] = useState<number | null>(null);
  const [remindStudentId, setRemindStudentId] = useState<number | null>(null);
  const [remindMessage, setRemindMessage] = useState(reminderTemplates[0]);
  const [pathAdjustStudentId, setPathAdjustStudentId] = useState<number | null>(null);
  const [pathAdjustReason, setPathAdjustReason] = useState("");
  const [adjustingPath, setAdjustingPath] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  const [editingInterventionId, setEditingInterventionId] = useState<number | null>(null);
  const [interventionEditForm, setInterventionEditForm] = useState({
    trigger_reason: "",
    target_knowledge_points: "",
    assigned_resource_ids: "",
    assessment_batch_id: "",
    priority: "medium",
    due_at: "",
    teacher_note: "",
    status: "issued",
  });

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [documentPreviewId, setDocumentPreviewId] = useState<number | null>(null);
  const [documentPreview, setDocumentPreview] = useState<KnowledgeDocumentDetail | null>(null);
  const [documentPreviewLoading, setDocumentPreviewLoading] = useState(false);
  const [versionCompareIds, setVersionCompareIds] = useState<[number | null, number | null]>([null, null]);
  const [versionCompareDetails, setVersionCompareDetails] = useState<Record<number, KnowledgeDocumentDetail>>({});
  const [versionCompareLoading, setVersionCompareLoading] = useState(false);

  const [reviewTypeFilter, setReviewTypeFilter] = useState<string>("all");
  const [reviewStageFilter, setReviewStageFilter] = useState<number | "all">("all");
  const [reviewStatusFilter, setReviewStatusFilter] = useState<ReviewFilter>("all");
  const [reviewDecisions, setReviewDecisions] = useState<Record<number, ReviewDecision>>({});
  const [reviewPreviewTarget, setReviewPreviewTarget] = useState<LearningResource | null>(null);
  const [reviewRejectTarget, setReviewRejectTarget] = useState<LearningResource | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  async function loadAll() {
    try {
      setLoading(true);
      const [courseData, profileData, pathData, resourceData, behaviorData, documentData, fixedEvalData, assessmentQualityData, assessmentQuestionData, interventionData, correctionData] = await Promise.all([
        api.listCourses(),
        api.listProfiles(),
        api.listLearningPaths(),
        api.listResources(),
        api.listLearningBehaviors(),
        api.listKnowledgeDocuments(),
        api.getFixedEvalSummary(),
        api.getAssessmentQuality(),
        api.listAssessmentQuestions(),
        api.listInterventions(),
        api.listAssessmentCorrections(),
      ]);

      setCourses(courseData);
      setProfiles(profileData);
      setPaths(pathData);
      setResources(resourceData);
      setBehaviors(behaviorData);
      setDocuments(documentData);
      setFixedEval(fixedEvalData);
      setAssessmentQuality(assessmentQualityData);
      setAssessmentQuestions(assessmentQuestionData);
      setInterventions(interventionData);
      setCorrections(correctionData);
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "教师端数据加载失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    const compareIds = versionCompareIds.filter((item): item is number => item != null);
    const missingIds = compareIds.filter((item) => !versionCompareDetails[item]);
    if (missingIds.length === 0) return;

    let cancelled = false;

    async function loadCompareDetails() {
      try {
        setVersionCompareLoading(true);
        const results = await Promise.all(missingIds.map((id) => api.getKnowledgeDocument(id)));
        if (cancelled) return;
        setVersionCompareDetails((current) => {
          const next = { ...current };
          results.forEach((detail) => {
            next[detail.id] = detail;
          });
          return next;
        });
      } catch (requestError) {
        if (!cancelled) {
          setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "加载版本对比内容失败");
        }
      } finally {
        if (!cancelled) {
          setVersionCompareLoading(false);
        }
      }
    }

    void loadCompareDetails();

    return () => {
      cancelled = true;
    };
  }, [versionCompareDetails, versionCompareIds]);

  const courseMap = useMemo(() => new Map(courses.map((course) => [course.id, course.name])), [courses]);
  const profileMap = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);

  const latestPathMap = useMemo(() => {
    const map = new Map<number, LearningPath>();
    paths.forEach((path) => {
      const current = map.get(path.profile_id);
      if (!current || path.path_version > current.path_version || path.id > current.id) {
        map.set(path.profile_id, path);
      }
    });
    return map;
  }, [paths]);

  const studentRows = useMemo<TeacherStudentRow[]>(() => {
    return profiles.map((profile) => {
      const path = latestPathMap.get(profile.id) ?? null;
      const profileBehaviors = behaviors.filter((item) => item.profile_id === profile.id);
      const profileResources = resources.filter((item) => item.profile_id === profile.id);

      return {
        id: profile.id,
        name: `学生${String(profile.id).padStart(2, "0")}`,
        major: localizeEnglishText(profile.major),
        grade: localizeEnglishText(profile.grade),
        courseName: courseMap.get(profile.course_id) ?? "当前课程",
        mastery: getMasteryScore(profile),
        currentStage: path?.current_stage ?? 0,
        totalStages: path?.total_stages ?? 0,
        weakPoints: splitWeakPoints(profile.weak_points),
        activity: buildActivityLabel(profileBehaviors),
        currentFocus: localizeEnglishText(profile.current_focus || profile.learning_goal),
        generatedResources: profileResources.length,
        pendingResources: profileResources.filter((item) => reviewLabel(item, reviewDecisions[item.id]) === "待审核").length,
      };
    });
  }, [behaviors, courseMap, latestPathMap, profiles, resources, reviewDecisions]);

  const availableStages = useMemo(() => {
    return [...new Set(studentRows.map((item) => item.currentStage).filter((item) => item > 0))].sort((a, b) => a - b);
  }, [studentRows]);

  const filteredStudents = useMemo(() => {
    const keyword = searchKeyword.trim().toLowerCase();
    return studentRows.filter((item) => {
      if (keyword) {
        const joined = [item.name, item.major, item.grade, item.courseName, item.currentFocus, item.weakPoints.join(" ")].join(" ").toLowerCase();
        if (!joined.includes(keyword)) {
          return false;
        }
      }

      if (masteryFilter === "warning" && item.mastery >= 60) return false;
      if (masteryFilter === "normal" && (item.mastery < 60 || item.mastery >= 90)) return false;
      if (masteryFilter === "excellent" && item.mastery < 90) return false;
      if (studentStageFilter !== "all" && item.currentStage !== studentStageFilter) return false;

      return true;
    });
  }, [masteryFilter, searchKeyword, studentRows, studentStageFilter]);

  const filteredStudentIds = useMemo(() => filteredStudents.map((item) => item.id), [filteredStudents]);
  const selectedStudents = useMemo(
    () => studentRows.filter((item) => selectedStudentIds.includes(item.id)),
    [selectedStudentIds, studentRows]
  );
  const allFilteredSelected = filteredStudentIds.length > 0 && filteredStudentIds.every((id) => selectedStudentIds.includes(id));

  const detailStudent = studentRows.find((item) => item.id === detailStudentId) ?? null;
  const detailProfile = detailStudent ? profileMap.get(detailStudent.id) ?? null : null;
  const remindStudent = studentRows.find((item) => item.id === remindStudentId) ?? null;
  const pathAdjustStudent = studentRows.find((item) => item.id === pathAdjustStudentId) ?? null;

  const averageMastery = useMemo(() => {
    if (studentRows.length === 0) return 0;
    return Math.round(studentRows.reduce((sum, item) => sum + item.mastery, 0) / studentRows.length);
  }, [studentRows]);

  const lowEngagementCount = studentRows.filter((item) => item.activity.includes("未学习") || item.activity.includes("偏低")).length;
  const warningStudentCount = studentRows.filter((item) => item.mastery < 60).length;

  const weakPointTop3 = useMemo(() => {
    const counter = new Map<string, number>();
    profiles.forEach((profile) => {
      splitWeakPoints(profile.weak_points).forEach((item) => {
        counter.set(item, (counter.get(item) ?? 0) + 1);
      });
    });
    return [...counter.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  }, [profiles]);

  const interventionByKnowledge = useMemo(() => {
    const counter = new Map<string, { count: number; gain: number }>();
    interventions.forEach((item) => {
      splitWeakPoints(item.target_knowledge_points).forEach((point) => {
        const current = counter.get(point) ?? { count: 0, gain: 0 };
        current.count += 1;
        current.gain += item.improvement ?? 0;
        counter.set(point, current);
      });
    });
    return [...counter.entries()].slice(0, 6);
  }, [interventions]);

  const riskStudents = useMemo(
    () =>
      [...studentRows]
        .sort((a, b) => {
          const scoreA = (a.mastery < 60 ? 40 : 0) + (a.activity.includes("未") ? 30 : 0) + a.pendingResources * 3;
          const scoreB = (b.mastery < 60 ? 40 : 0) + (b.activity.includes("未") ? 30 : 0) + b.pendingResources * 3;
          return scoreB - scoreA;
        })
        .slice(0, 5),
    [studentRows]
  );

  const heatmapKnowledgePoints = useMemo(() => {
    const points = new Set<string>();
    studentRows.forEach((student) => student.weakPoints.slice(0, 4).forEach((point) => points.add(point)));
    corrections.forEach((item) => {
      if (item.knowledge_point) points.add(item.knowledge_point);
    });
    return [...points].slice(0, 6);
  }, [corrections, studentRows]);

  const classHeatmapRows = useMemo(
    () =>
      studentRows.slice(0, 8).map((student) => {
        const studentCorrections = corrections.filter((item) => item.profile_id === student.id);
        return {
          student,
          cells: heatmapKnowledgePoints.map((point) => {
            const weakHit = student.weakPoints.includes(point);
            const correctionHit = studentCorrections.some((item) => item.knowledge_point === point);
            const mastery = weakHit ? Math.max(35, student.mastery - 18) : correctionHit ? Math.max(45, student.mastery - 10) : student.mastery;
            return { point, mastery, weakHit, correctionHit };
          }),
        };
      }),
    [corrections, heatmapKnowledgePoints, studentRows]
  );

  const scoreBuckets = useMemo(() => {
    const buckets = [
      { label: "90-100 分", count: 0, color: "bg-emerald-500" },
      { label: "75-89 分", count: 0, color: "bg-blue-500" },
      { label: "60-74 分", count: 0, color: "bg-amber-500" },
      { label: "60 分以下", count: 0, color: "bg-rose-500" },
    ];

    studentRows.forEach((item) => {
      if (item.mastery >= 90) buckets[0].count += 1;
      else if (item.mastery >= 75) buckets[1].count += 1;
      else if (item.mastery >= 60) buckets[2].count += 1;
      else buckets[3].count += 1;
    });

    return buckets;
  }, [studentRows]);

  const documentStats = useMemo(() => {
    const chapters = new Set(documents.map((item) => item.chapter).filter(Boolean));
    const verified = documents.filter((item) => item.review_status.includes("verified")).length;
    return {
      total: documents.length,
      chapters: chapters.size,
      verified,
    };
  }, [documents]);

  const classRecommendations = useMemo(() => {
    const recommendations: Array<{ title: string; description: string; action: string }> = [];
    const topWeakPoint = weakPointTop3[0];
    const pendingCount = resources.filter((item) => reviewLabel(item, reviewDecisions[item.id]) === "待审核").length;

    if (topWeakPoint) {
      recommendations.push({
        title: `全班 ${topWeakPoint[1]} 人在“${topWeakPoint[0]}”上较薄弱`,
        description: "建议安排一次针对性讲解，并配套一组基础练习做即时巩固。",
        action: "安排一次专题讲解",
      });
    }

    if (lowEngagementCount > 0) {
      recommendations.push({
        title: `${lowEngagementCount} 人近 3 天参与度偏低`,
        description: "建议先批量发送提醒，再检查这些学生当前阶段是否存在卡点。",
        action: "批量发送提醒",
      });
    }

    if (pendingCount > 0) {
      recommendations.push({
        title: `当前有 ${pendingCount} 份资源待审核`,
        description: "建议今天完成资源审核，避免班级练习材料发放延迟。",
        action: "优先完成审核",
      });
    }

    if (recommendations.length === 0) {
      recommendations.push({
        title: "班级整体状态稳定",
        description: "当前未发现明显风险项，建议保持教学节奏并观察下一轮评测。",
        action: "继续观察",
      });
    }

    return recommendations.slice(0, 3);
  }, [lowEngagementCount, resources, reviewDecisions, weakPointTop3]);

  const knowledgeVersionGroups = useMemo(() => {
    const groups = new Map<string, KnowledgeDocument[]>();
    documents.forEach((document) => {
      const key = document.source_label || document.source_path || document.title;
      const list = groups.get(key) ?? [];
      list.push(document);
      groups.set(key, list);
    });

    return Array.from(groups.entries())
      .map(([key, items]) => ({
        key,
        title: items[0]?.title || key,
        items: [...items].sort((a, b) => b.id - a.id),
      }))
      .sort((a, b) => b.items.length - a.items.length || b.items[0].id - a.items[0].id);
  }, [documents]);

  const selectedCompareDocs = versionCompareIds.map((id) => (id ? versionCompareDetails[id] ?? null : null));
  const compareDiffLines = useMemo(() => {
    const [left, right] = selectedCompareDocs;
    if (!left || !right) return [];
    return buildDiffLines(left.content || "", right.content || "").slice(0, 80);
  }, [selectedCompareDocs]);

  const reviewResources = useMemo(() => {
    return resources.filter((resource) => {
      const decision = reviewDecisions[resource.id];
      const status = reviewLabel(resource, decision);

      if (reviewTypeFilter !== "all" && resource.resource_type !== reviewTypeFilter) return false;
      if (reviewStageFilter !== "all" && resource.target_stage !== reviewStageFilter) return false;
      if (reviewStatusFilter === "pending" && status !== "待审核") return false;
      if (reviewStatusFilter === "approved" && status !== "已通过") return false;
      if (reviewStatusFilter === "rejected" && status !== "已驳回") return false;

      return true;
    });
  }, [resources, reviewDecisions, reviewStageFilter, reviewStatusFilter, reviewTypeFilter]);

  const pendingReviewCount = useMemo(() => {
    return resources.filter((item) => reviewLabel(item, reviewDecisions[item.id]) === "待审核").length;
  }, [resources, reviewDecisions]);

  const approvedReviewCount = useMemo(() => {
    return resources.filter((item) => reviewLabel(item, reviewDecisions[item.id]) === "已通过").length;
  }, [resources, reviewDecisions]);

  const rejectedReviewCount = useMemo(() => {
    return resources.filter((item) => reviewLabel(item, reviewDecisions[item.id]) === "已驳回").length;
  }, [resources, reviewDecisions]);

  async function handleUpload() {
    if (!selectedFile) {
      setActionMessage("请先选择要上传的课程资料。");
      return;
    }
    try {
      setUploading(true);
      const courseName = courses[0]?.name ?? "当前课程";
      const result = await api.uploadKnowledgeFile(selectedFile, courseName);
      setActionMessage(`上传成功：${result.filename}，已导入 ${result.imported_documents} 份文档 / ${result.imported_chunks} 个切块。`);
      setSelectedFile(null);
      await loadAll();
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "上传课程资料失败");
    } finally {
      setUploading(false);
    }
  }

  async function handleUploadAssessmentQuestions() {
    if (!assessmentQuestionFile) {
      setActionMessage("请先选择 UTF-8 编码的题库文件。");
      return;
    }
    try {
      setAssessmentQuestionUploading(true);
      const result = await api.uploadAssessmentQuestions(assessmentQuestionFile, courses[0]?.id ?? 1);
      setActionMessage(`题库导入完成：解析 ${result.parsed_count} 题，新增 ${result.imported_count} 题，跳过 ${result.skipped_count} 题。`);
      setAssessmentQuestionFile(null);
      await loadAll();
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "题库上传失败");
    } finally {
      setAssessmentQuestionUploading(false);
    }
  }

  async function handleReindex() {
    try {
      setReindexing(true);
      const result = await api.reindexKnowledge();
      setActionMessage(`重建索引完成，当前共 ${result.total_documents} 份文档 / ${result.total_chunks} 个知识切块。`);
      await loadAll();
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "重建索引失败");
    } finally {
      setReindexing(false);
    }
  }

  async function handleDeleteDocument(documentId: number) {
    try {
      const result = await api.deleteKnowledgeDocument(documentId);
      setActionMessage(`已删除文档：${result.title}`);
      if (documentPreviewId === documentId) {
        setDocumentPreviewId(null);
        setDocumentPreview(null);
      }
      await loadAll();
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "删除文档失败");
    }
  }

  async function handlePreviewDocument(documentId: number) {
    try {
      setDocumentPreviewId(documentId);
      setDocumentPreviewLoading(true);
      const detail = await api.getKnowledgeDocument(documentId);
      setDocumentPreview(detail);
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "加载文档详情失败");
    } finally {
      setDocumentPreviewLoading(false);
    }
  }

  async function handleApprove(resource: LearningResource) {
    const note = "教师审核通过，可进入学生资源池。";
    try {
      await api.reviewResource(resource.id, { status: "teacher_approved", note });
      setReviewDecisions((current) => ({
        ...current,
        [resource.id]: {
          status: "approved",
          note,
          handledAt: new Date().toISOString(),
        },
      }));
      void sendTeacherMessage({
        profile_id: resource.profile_id,
        resource_id: resource.id,
        message_type: "resource_review",
        title: `资源审核通过：${resource.title}`,
        content: note,
        review_status: "approved",
      });
      setResources((current) =>
        current.map((item) => (item.id === resource.id ? { ...item, review_status: "teacher_approved" } : item))
      );
      setActionMessage(`已通过资源《${resource.title}》。`);
      if (reviewPreviewTarget?.id === resource.id) {
        setReviewPreviewTarget(null);
      }
    } catch (requestError) {
      setActionMessage(requestError instanceof Error ? requestError.message : "资源审核失败，请稍后重试。");
    }
  }

  async function handleRejectSubmit() {
    if (!reviewRejectTarget) return;
    const note = rejectReason.trim() || "教师要求补充当前阶段重点、练习梯度或资源结构说明。";
    try {
      await api.reviewResource(reviewRejectTarget.id, { status: "teacher_rejected", note });
      setReviewDecisions((current) => ({
        ...current,
        [reviewRejectTarget.id]: {
          status: "rejected",
          note,
          handledAt: new Date().toISOString(),
        },
      }));
      void sendTeacherMessage({
        profile_id: reviewRejectTarget.profile_id,
        resource_id: reviewRejectTarget.id,
        message_type: "resource_review",
        title: `资源需修改：${reviewRejectTarget.title}`,
        content: note,
        review_status: "rejected",
      });
      setResources((current) =>
        current.map((item) =>
          item.id === reviewRejectTarget.id ? { ...item, review_status: "teacher_rejected" } : item
        )
      );
      setActionMessage(`已驳回资源《${reviewRejectTarget.title}》。`);
      setReviewRejectTarget(null);
      setReviewPreviewTarget(null);
      setRejectReason("");
    } catch (requestError) {
      setActionMessage(requestError instanceof Error ? requestError.message : "资源驳回失败，请稍后重试。");
    }
  }

  async function handleSendReminder() {
    if (!remindStudent) return;
    const content = remindMessage.trim() || reminderTemplates[0];
    await sendTeacherMessage({
      profile_id: remindStudent.id,
      message_type: "reminder",
      title: "教师学习提醒",
      content,
    });
    const task = await api.createIntervention({
      profile_id: remindStudent.id,
      trigger_reason: remindStudent.activity,
      target_knowledge_points: remindStudent.weakPoints.slice(0, 3),
      priority: remindStudent.mastery < 60 ? "high" : "medium",
      teacher_note: content,
      task_type: "remediation",
    });
    setInterventions((current) => [task, ...current]);
    setActionMessage(`已向 ${remindStudent.name} 发送学习提醒：${content}`);
    setRemindStudentId(null);
    setRemindMessage(reminderTemplates[0]);
  }

  async function handleCompleteIntervention(task: InterventionTask) {
    const postScore = task.pre_score != null ? Math.min(100, task.pre_score + 12) : 80;
    try {
      const updated = await api.updateInterventionStatus(task.id, {
        status: "completed",
        student_feedback: task.student_feedback || "学生已确认完成补救任务，等待后续复测。",
        post_score: postScore,
      });
      void sendTeacherMessage({
        profile_id: updated.profile_id,
        message_type: "reminder",
        title: "教师干预任务已更新",
        content: [
          `任务状态：${interventionStatusLabel(updated.status)}`,
          `补强内容：${formatInterventionKnowledgePoints(updated.target_knowledge_points)}`,
          `教师说明：${updated.teacher_note || "请进入个人中心查看并按要求完成干预任务。"}`,
        ].join("\n"),
      });
      setInterventions((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setActionMessage(`干预任务 #${updated.id} 已完成回执，增益：${updated.improvement ?? 0} 分`);
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "干预任务状态更新失败");
    }
  }

  function startEditIntervention(task: InterventionTask) {
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(task.task_payload_json || "{}") as Record<string, unknown>;
    } catch {
      payload = {};
    }
    setEditingInterventionId(task.id);
    setInterventionEditForm({
      trigger_reason: task.trigger_reason,
      target_knowledge_points: parseInterventionKnowledgePoints(task.target_knowledge_points).join("、"),
      assigned_resource_ids: Array.isArray(payload.assigned_resource_ids) ? payload.assigned_resource_ids.join(",") : "",
      assessment_batch_id: payload.assessment_batch_id != null ? String(payload.assessment_batch_id) : "",
      priority: task.priority || "medium",
      due_at: task.due_at ? task.due_at.slice(0, 16) : "",
      teacher_note: task.teacher_note || "",
      status: task.status || "issued",
    });
  }

  async function handleSaveInterventionEdit(task: InterventionTask) {
    try {
      const updated = await api.updateIntervention(task.id, {
        trigger_reason: interventionEditForm.trigger_reason,
        target_knowledge_points: parseInterventionKnowledgePoints(interventionEditForm.target_knowledge_points),
        assigned_resource_ids: interventionEditForm.assigned_resource_ids
          .split(/[,，、\s]+/)
          .map((item) => Number(item))
          .filter((item) => Number.isFinite(item) && item > 0),
        assessment_batch_id: interventionEditForm.assessment_batch_id ? Number(interventionEditForm.assessment_batch_id) : null,
        priority: interventionEditForm.priority as "low" | "medium" | "high",
        due_at: interventionEditForm.due_at ? new Date(interventionEditForm.due_at).toISOString() : null,
        teacher_note: interventionEditForm.teacher_note,
        status: interventionEditForm.status,
      });
      setInterventions((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setEditingInterventionId(null);
      setActionMessage(`干预任务 #${updated.id} 已保存。`);
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "干预任务编辑失败");
    }
  }

  function toggleStudentSelection(studentId: number) {
    setSelectedStudentIds((current) =>
      current.includes(studentId) ? current.filter((id) => id !== studentId) : [...current, studentId]
    );
  }

  function toggleSelectAllFiltered() {
    setSelectedStudentIds((current) => {
      if (allFilteredSelected) {
        return current.filter((id) => !filteredStudentIds.includes(id));
      }
      return Array.from(new Set([...current, ...filteredStudentIds]));
    });
  }

  function handleBatchReminder() {
    if (selectedStudents.length === 0) {
      setActionMessage("请先勾选学生，再执行批量提醒。");
      return;
    }
    selectedStudents.forEach((student) => {
      void sendTeacherMessage({
        profile_id: student.id,
        message_type: "reminder",
        title: "教师学习提醒",
        content: remindMessage.trim() || reminderTemplates[0],
      });
    });
    setActionMessage(`已向 ${selectedStudents.length} 名学生发送批量学习提醒。`);
  }

  function handleExportClassReport() {
    const targetRows = selectedStudents.length > 0 ? selectedStudents : filteredStudents;
    const rows = targetRows.map((item) =>
      [item.name, item.courseName, `${item.mastery}%`, item.activity, item.weakPoints.join("、") || "暂无"].join(",")
    );
    const header = "学生,课程,掌握度,最近状态,薄弱点";
    downloadTextFile(`teacher-class-report-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows].join("\n"));
    setActionMessage(`已导出班级报告，共 ${rows.length} 条记录。`);
  }

  function handleBatchAdjustPath() {
    if (selectedStudents.length === 0) {
      setActionMessage("请先勾选学生，再执行批量调路径。");
      return;
    }
    const focus = selectedStudents
      .flatMap((item) => item.weakPoints.slice(0, 1))
      .filter(Boolean)
      .slice(0, 3)
      .join("、");
    setActionMessage(`已为 ${selectedStudents.length} 名学生生成批量调路径建议，重点关注：${focus || "当前阶段巩固"}`);
  }

  function handleRollbackVersion(document: KnowledgeDocument) {
    setActionMessage(`已将《${document.title}》的 v${document.id} 标记为回滚目标，当前为前端演示态。`);
  }

  async function handleAdjustPath() {
    if (!pathAdjustStudent) return;
    const reason = pathAdjustReason.trim() || `${pathAdjustStudent.name} 当前阶段学习节奏需要重新规划。`;
    try {
      setAdjustingPath(true);
      const result = await api.replanLearningPath(pathAdjustStudent.id, reason);
      setActionMessage(`已为 ${pathAdjustStudent.name} 重新规划学习路径：${result.adjustment_summary}`);
      setPathAdjustStudentId(null);
      setPathAdjustReason("");
      await loadAll();
    } catch (requestError) {
      setError(requestError instanceof Error ? localizeEnglishText(requestError.message) : "调整学习路径失败");
    } finally {
      setAdjustingPath(false);
    }
  }

  function renderOverview() {
    const kpiCards: Array<{ label: string; value: string; trend: string; trendUp: boolean; bars: number[] }> = [
      {
        label: "班级人数",
        value: `${profiles.length}`,
        trend: `+${Math.min(profiles.length, 3)} 较上月`,
        trendUp: true,
        bars: [40, 55, 35, 65, 80, 70, Math.min(profiles.length * 10, 100)],
      },
      {
        label: "平均掌握度",
        value: `${averageMastery}%`,
        trend: averageMastery >= 60 ? "整体良好" : "需关注",
        trendUp: averageMastery >= 60,
        bars: [50, 60, 45, 70, averageMastery, Math.max(averageMastery - 5, 20), averageMastery],
      },
      {
        label: "待审核资源",
        value: `${pendingReviewCount}`,
        trend: `${warningStudentCount} 人需重点关注`,
        trendUp: pendingReviewCount === 0,
        bars: [30, 50, 70, 40, 60, 45, Math.min(pendingReviewCount * 15, 100)],
      },
    ];

    return (
      <>
        <section className="grid gap-4 lg:grid-cols-3">
          {kpiCards.map((card) => (
            <div key={card.label} className="rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">{card.label}</p>
              <div className="mt-3 flex items-end justify-between gap-4">
                <p className="text-3xl font-semibold tabular-nums text-slate-900">{card.value}</p>
                <div className="flex items-end gap-[3px]">
                  {card.bars.map((h, i) => (
                    <div
                      key={i}
                      className="w-[5px] rounded-full bg-blue-500/70"
                      style={{ height: `${Math.max(h * 0.36, 4)}px` }}
                    />
                  ))}
                </div>
              </div>
              <p className={`mt-3 text-xs ${card.trendUp ? "text-emerald-600" : "text-rose-600"}`}>
                {card.trendUp ? "↗ " : "↘ "}{card.trend}
              </p>
            </div>
          ))}
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-[1fr_1fr]">
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm tracking-[0.2em] text-slate-500">掌握度分布</p>
              <span className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-500">按分段</span>
            </div>
            <div className="mt-5 flex items-center gap-6">
              {/* 环形图 */}
              <div className="relative flex-shrink-0">
                <svg viewBox="0 0 120 120" width="140" height="140">
                  {(() => {
                    const total = Math.max(profiles.length, 1);
                    const slices = scoreBuckets.map((b) => b.count / total);
                    const colors = ["#10b981", "#3b82f6", "#f59e0b", "#f43f5e"];
                    let offset = 0;
                    return slices.map((s, i) => {
                      const dash = s * 283;
                      const gap = 283 - dash;
                      const el = (
                        <circle
                          key={i}
                          cx="60" cy="60" r="45"
                          fill="none"
                          stroke={colors[i]}
                          strokeWidth="14"
                          strokeDasharray={`${dash} ${gap}`}
                          strokeDashoffset={-offset}
                          strokeLinecap="round"
                          transform="rotate(-90 60 60)"
                        />
                      );
                      offset += dash;
                      return el;
                    });
                  })()}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <p className="text-2xl font-semibold text-slate-900">{profiles.length}</p>
                  <p className="text-xs text-slate-500">总人数</p>
                </div>
              </div>
              <div className="flex-1 space-y-3">
                {scoreBuckets.map((item) => (
                  <div key={item.label} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className={`inline-block h-2.5 w-2.5 rounded-full ${item.color}`} />
                      <span className="text-slate-600">{item.label}</span>
                    </div>
                    <span className="font-medium text-slate-900">{item.count} 人</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm tracking-[0.2em] text-slate-500">共性薄弱点</p>
              <span className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-500">按人数</span>
            </div>
            <div className="mt-5 flex items-end gap-3" style={{ minHeight: 160 }}>
              {weakPointTop3.length > 0 ? weakPointTop3.map(([label, count], index) => {
                const barColors = ["bg-blue-500", "bg-violet-500", "bg-orange-500"];
                const maxCount = weakPointTop3[0][1];
                const pct = maxCount > 0 ? (count / maxCount) * 100 : 0;
                return (
                  <div key={label} className="flex flex-1 flex-col items-center gap-2">
                    <span className="text-xs font-medium text-slate-900">{count} 人</span>
                    <div className="w-full max-w-[48px] rounded-t-lg bg-slate-100" style={{ height: 120 }}>
                      <div
                        className={`rounded-t-lg ${barColors[index]} transition-all`}
                        style={{ height: `${Math.max(pct, 8)}%`, marginTop: `${100 - Math.max(pct, 8)}%` }}
                      />
                    </div>
                    <span className="text-center text-xs text-slate-600 leading-tight">{label}</span>
                  </div>
                );
              }) : (
                <p className="w-full py-10 text-center text-sm text-slate-500">当前暂无班级共性薄弱点。</p>
              )}
            </div>
            {weakPointTop3.length > 0 ? (
              <div className="mt-4 flex flex-wrap gap-4">
                {weakPointTop3.map(([label], index) => {
                  const dotColors = ["bg-blue-500", "bg-violet-500", "bg-orange-500"];
                  return (
                    <div key={label} className="flex items-center gap-1.5 text-xs text-slate-600">
                      <span className={`inline-block h-2 w-2 rounded-full ${dotColors[index]}`} />
                      {label}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        </section>

        <section className="mt-6 rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm tracking-[0.25em] text-slate-500">智能教学建议</p>
              <h2 className="mt-2 text-2xl font-semibold text-slate-900">基于班级数据给出可执行干预动作</h2>
            </div>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs text-amber-700">教师干预建议</span>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {classRecommendations.map((item) => (
              <div key={item.title} className="rounded-[1.5rem] border border-amber-100 bg-[linear-gradient(180deg,_#fffdf6_0%,_#fff7e6_100%)] p-5">
                <p className="text-sm font-medium text-slate-900">{item.title}</p>
                <p className="mt-3 text-sm leading-7 text-slate-600">{item.description}</p>
                <p className="mt-4 text-xs tracking-[0.2em] text-amber-700">{item.action}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-6 rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm tracking-[0.25em] text-slate-500">重点关注学生</p>
              <h2 className="mt-2 text-2xl font-semibold text-slate-900">建议优先干预对象</h2>
            </div>
            <button
              className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
              onClick={() => setActiveTab("students")}
              type="button"
            >
              进入学生管理
            </button>
          </div>
          <div className="mt-5 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="px-3 py-3">学生</th>
                  <th className="px-3 py-3">掌握度</th>
                  <th className="px-3 py-3">当前阶段</th>
                  <th className="px-3 py-3">薄弱点</th>
                  <th className="px-3 py-3">最近状态</th>
                  <th className="px-3 py-3">操作</th>
                </tr>
              </thead>
              <tbody>
                {studentRows
                  .filter((item) => item.mastery < 60 || item.activity.includes("未学习") || item.activity.includes("偏低"))
                  .slice(0, 5)
                  .map((item) => (
                    <tr key={item.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-3 py-3 font-medium text-slate-900">{item.name}</td>
                      <td className="px-3 py-3">{item.mastery}%</td>
                      <td className="px-3 py-3">{item.currentStage > 0 ? `第${item.currentStage}阶段` : "未生成路径"}</td>
                      <td className="px-3 py-3">{item.weakPoints.slice(0, 2).join("、") || "暂无"}</td>
                      <td className="px-3 py-3">{item.activity}</td>
                      <td className="px-3 py-3">
                        <button
                          className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
                          onClick={() => setDetailStudentId(item.id)}
                          type="button"
                        >
                          查看详情
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm tracking-[0.25em] text-slate-500">版本管理</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900">知识库文档版本历史</h2>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">{knowledgeVersionGroups.length} 组文档</span>
            </div>
            <div className="mt-5 space-y-4">
              {knowledgeVersionGroups.slice(0, 6).map((group) => (
                <div key={group.key} className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4">
                  <p className="font-medium text-slate-900">{group.title}</p>
                  <p className="mt-1 text-xs text-slate-500">{group.items.length > 1 ? "支持版本对比" : "当前仅 1 个版本"}</p>
                  <div className="mt-3 space-y-2">
                    {group.items.slice(0, 4).map((item, index) => (
                      <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-3 text-sm">
                        <div>
                          <p className="font-medium text-slate-900">v{group.items.length - index}</p>
                          <p className="mt-1 text-xs text-slate-500">{item.chapter || "未标注章节"} / 文档 ID {item.id}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            className={`rounded-full px-3 py-1 text-xs ${
                              versionCompareIds[0] === item.id ? "bg-blue-100 text-blue-700" : "border border-slate-200 text-slate-700"
                            }`}
                            onClick={() => setVersionCompareIds((current) => [item.id, current[1]])}
                            type="button"
                          >
                            设为对比 A
                          </button>
                          <button
                            className={`rounded-full px-3 py-1 text-xs ${
                              versionCompareIds[1] === item.id ? "bg-amber-100 text-amber-700" : "border border-slate-200 text-slate-700"
                            }`}
                            onClick={() => setVersionCompareIds((current) => [current[0], item.id])}
                            type="button"
                          >
                            设为对比 B
                          </button>
                          <button
                            className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700"
                            onClick={() => handleRollbackVersion(item)}
                            type="button"
                          >
                            回滚到此版本
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {knowledgeVersionGroups.length === 0 ? <p className="text-sm text-slate-500">当前暂无可管理的文档版本。</p> : null}
            </div>
          </div>

          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm tracking-[0.25em] text-slate-500">版本对比</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">文档差异视图</h2>
            {versionCompareLoading ? (
              <div className="mt-5 rounded-[1.5rem] bg-slate-50 p-5 text-sm text-slate-500">正在加载对比内容...</div>
            ) : selectedCompareDocs[0] && selectedCompareDocs[1] ? (
              <>
                <div className="mt-5 grid gap-4 md:grid-cols-2">
                  <div className="rounded-[1.5rem] bg-blue-50 p-4 text-sm">
                    <p className="font-medium text-slate-900">对比 A</p>
                    <p className="mt-2 text-slate-700">{selectedCompareDocs[0].title}</p>
                    <p className="mt-1 text-xs text-slate-500">{selectedCompareDocs[0].chapter || "未标注章节"} / 文档 ID {selectedCompareDocs[0].id}</p>
                  </div>
                  <div className="rounded-[1.5rem] bg-amber-50 p-4 text-sm">
                    <p className="font-medium text-slate-900">对比 B</p>
                    <p className="mt-2 text-slate-700">{selectedCompareDocs[1].title}</p>
                    <p className="mt-1 text-xs text-slate-500">{selectedCompareDocs[1].chapter || "未标注章节"} / 文档 ID {selectedCompareDocs[1].id}</p>
                  </div>
                </div>
                <div className="mt-5 max-h-[34rem] space-y-2 overflow-y-auto rounded-[1.5rem] bg-slate-50 p-4 text-sm">
                  {compareDiffLines.map((line, index) => (
                    <div
                      key={`${index}-${line.type}`}
                      className={`grid gap-3 rounded-xl px-3 py-2 md:grid-cols-2 ${
                        line.type === "added"
                          ? "bg-emerald-50"
                          : line.type === "removed"
                            ? "bg-rose-50"
                            : line.type === "changed"
                              ? "bg-amber-50"
                              : "bg-white"
                      }`}
                    >
                      <p className="whitespace-pre-wrap text-slate-700">{line.previousLine || "-"}</p>
                      <p className="whitespace-pre-wrap text-slate-700">{line.currentLine || "-"}</p>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="mt-5 rounded-[1.5rem] bg-slate-50 p-5 text-sm text-slate-500">
                从左侧版本历史中各选择一个版本，查看文档 diff，并可按版本执行回滚操作。
              </div>
            )}
          </div>
        </section>
      </>
    );
  }

  function renderStudents() {
    const studentListTable = (
      <div className="mt-5 overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="text-left text-slate-500">
            <tr className="border-b border-slate-100">
              <th className="px-3 py-3">选择</th>
              <th className="px-3 py-3">学生</th>
              <th className="px-3 py-3">专业 / 年级</th>
              <th className="px-3 py-3">掌握度</th>
              <th className="px-3 py-3">阶段</th>
              <th className="px-3 py-3">当前关注</th>
              <th className="px-3 py-3">资源状态</th>
              <th className="px-3 py-3">操作</th>
            </tr>
          </thead>
          <tbody>
            {filteredStudents.map((item) => (
              <tr key={item.id} className="border-b border-slate-100 last:border-0">
                <td className="px-3 py-3">
                  <input checked={selectedStudentIds.includes(item.id)} onChange={() => toggleStudentSelection(item.id)} type="checkbox" />
                </td>
                <td className="px-3 py-3 font-medium text-slate-900">{item.name}</td>
                <td className="px-3 py-3">{item.major} / {item.grade}</td>
                <td className="px-3 py-3">
                  <span className={`rounded-full px-3 py-1 text-xs ${item.mastery < 60 ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>
                    {item.mastery}% · {scoreLevel(item.mastery)}
                  </span>
                </td>
                <td className="px-3 py-3">{item.currentStage > 0 ? `第${item.currentStage} / ${item.totalStages}阶段` : "未生成路径"}</td>
                <td className="px-3 py-3">{item.currentFocus || "暂无"}</td>
                <td className="px-3 py-3">
                  已生成 {item.generatedResources} 项 / 待审核 {item.pendingResources} 项
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
                      onClick={() => setDetailStudentId(item.id)}
                      type="button"
                    >
                      查看详情
                    </button>
                    <button
                      className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
                      onClick={() => {
                        setRemindStudentId(item.id);
                        setRemindMessage(reminderTemplates[0]);
                      }}
                      type="button"
                    >
                      发送提醒
                    </button>
                    <button
                      className="rounded-full bg-blue-600 px-3 py-1 text-xs text-white transition hover:bg-blue-700"
                      onClick={() => {
                        setPathAdjustStudentId(item.id);
                        setPathAdjustReason(`针对 ${item.weakPoints.slice(0, 2).join("、") || "当前薄弱点"} 调整后续阶段安排。`);
                      }}
                      type="button"
                    >
                      调整路径
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filteredStudents.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">当前筛选条件下暂无学生。</p> : null}
      </div>
    );

    return (
      <section className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm tracking-[0.25em] text-slate-500">学生管理</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">画像、路径与干预动作统一查看</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm outline-none"
              onChange={(event) => setSearchKeyword(event.target.value)}
              placeholder="搜索学生、专业、薄弱点..."
              value={searchKeyword}
            />
            <select
              className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm"
              onChange={(event) => setMasteryFilter(event.target.value as MasteryFilter)}
              value={masteryFilter}
            >
              <option value="all">全部掌握度</option>
              <option value="warning">预警学生</option>
              <option value="normal">中等 / 良好</option>
              <option value="excellent">优秀学生</option>
            </select>
            <select
              className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm"
              onChange={(event) => setStudentStageFilter(event.target.value === "all" ? "all" : Number(event.target.value))}
              value={String(studentStageFilter)}
            >
              <option value="all">全部阶段</option>
              {availableStages.map((stage) => (
                <option key={stage} value={stage}>
                  第{stage}阶段
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-4">
          <div className="rounded-[1.5rem] border border-blue-100 bg-blue-50 p-4 text-sm text-slate-700">
            <label className="flex items-center gap-3">
              <input checked={allFilteredSelected} onChange={toggleSelectAllFiltered} type="checkbox" />
              <span>全选当前筛选结果</span>
            </label>
            <p className="mt-2 text-xs text-slate-500">已选 {selectedStudents.length} 人，可直接执行批量操作。</p>
          </div>
          <div className="rounded-[1.5rem] bg-slate-50 p-4 text-sm text-slate-600">
            当前筛选结果 <span className="font-semibold text-slate-900">{filteredStudents.length}</span> 人
          </div>
          <div className="rounded-[1.5rem] bg-slate-50 p-4 text-sm text-slate-600">
            近期参与度偏低 <span className="font-semibold text-slate-900">{lowEngagementCount}</span> 人
          </div>
          <div className="rounded-[1.5rem] bg-slate-50 p-4 text-sm text-slate-600">
            待处理资源关联 <span className="font-semibold text-slate-900">{pendingReviewCount}</span> 条
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <button className="rounded-full bg-blue-600 px-4 py-2 text-sm text-white" onClick={handleBatchReminder} type="button">
            发送批量学习提醒
          </button>
          <button className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-700" onClick={handleExportClassReport} type="button">
            导出班级报告（CSV）
          </button>
          <button className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-700" onClick={handleBatchAdjustPath} type="button">
            按薄弱点批量调整路径
          </button>
        </div>

        {studentListTable}

        <div className="mt-4 rounded-[1.5rem] border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          结构化干预任务：共 {interventions.length} 项，已完成{" "}
          {interventions.filter((item) => item.status === "completed").length} 项，待学生确认{" "}
          {interventions.filter((item) => item.status === "issued").length} 项。
        </div>

        <div className="mt-4 rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">教师结构化干预任务</p>
              <p className="mt-1 text-xs text-slate-500">展示触发原因、目标知识点、截止时间、学生确认、完成回执与干预后增益。</p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">最近 {Math.min(interventions.length, 5)} 条</span>
          </div>
          <div className="mt-4 rounded-[1.25rem] border border-blue-100 bg-blue-50 p-4 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-medium text-slate-900">干预任务完整编辑</span>
              <select
                className="rounded-full border border-blue-100 bg-white px-3 py-2 text-sm"
                onChange={(event) => {
                  const task = interventions.find((item) => item.id === Number(event.target.value));
                  if (task) startEditIntervention(task);
                }}
                value={editingInterventionId ?? ""}
              >
                <option value="">选择要编辑的任务</option>
                {interventions.slice(0, 20).map((task) => (
                  <option key={task.id} value={task.id}>
                    #{task.id} · 学生画像 {task.profile_id} · {interventionStatusLabel(task.status)}
                  </option>
                ))}
              </select>
            </div>
            {editingInterventionId ? (
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-600">为什么触发干预</span>
                  <input className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2" onChange={(event) => setInterventionEditForm((current) => ({ ...current, trigger_reason: event.target.value }))} placeholder="例如：近期连续练习低于 60 分" value={interventionEditForm.trigger_reason} />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-600">需要补强的知识点</span>
                  <input className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2" onChange={(event) => setInterventionEditForm((current) => ({ ...current, target_knowledge_points: event.target.value }))} placeholder="例如：二叉树遍历、图最短路径" value={interventionEditForm.target_knowledge_points} />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-600">推荐资源 ID</span>
                  <input className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2" onChange={(event) => setInterventionEditForm((current) => ({ ...current, assigned_resource_ids: event.target.value }))} placeholder="多个资源用逗号分隔，如 1,2,3" value={interventionEditForm.assigned_resource_ids} />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-600">复测批次 ID</span>
                  <input className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2" onChange={(event) => setInterventionEditForm((current) => ({ ...current, assessment_batch_id: event.target.value }))} placeholder="可为空，完成后再生成复测" value={interventionEditForm.assessment_batch_id} />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-600">处理优先级</span>
                  <select className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2" onChange={(event) => setInterventionEditForm((current) => ({ ...current, priority: event.target.value }))} value={interventionEditForm.priority}>
                    <option value="low">低优先级</option>
                    <option value="medium">中优先级</option>
                    <option value="high">高优先级</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-600">截止时间</span>
                  <input className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2" onChange={(event) => setInterventionEditForm((current) => ({ ...current, due_at: event.target.value }))} type="datetime-local" value={interventionEditForm.due_at} />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-600">当前状态</span>
                  <select className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2" onChange={(event) => setInterventionEditForm((current) => ({ ...current, status: event.target.value }))} value={interventionEditForm.status}>
                    <option value="pending">草稿</option>
                    <option value="issued">已下发</option>
                    <option value="student_confirmed">学生已确认</option>
                    <option value="in_progress">执行中</option>
                    <option value="completed">已完成</option>
                    <option value="ineffective_escalated">效果不足，需升级</option>
                  </select>
                </label>
                <label className="space-y-1 md:col-span-2">
                  <span className="text-xs font-medium text-slate-600">给学生看的说明</span>
                  <textarea className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2" onChange={(event) => setInterventionEditForm((current) => ({ ...current, teacher_note: event.target.value }))} placeholder="说明本次干预目标、完成方式和复测要求" value={interventionEditForm.teacher_note} />
                </label>
                <div className="flex gap-2 md:col-span-2">
                  <button
                    className="rounded-full bg-blue-600 px-4 py-2 text-xs text-white"
                    onClick={() => {
                      const task = interventions.find((item) => item.id === editingInterventionId);
                      if (task) void handleSaveInterventionEdit(task);
                    }}
                    type="button"
                  >
                    保存编辑
                  </button>
                  <button className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600" onClick={() => setEditingInterventionId(null)} type="button">取消</button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="mt-4 space-y-3">
            {interventions.slice(0, 5).map((task) => (
              <div key={task.id} className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-900">
                      学生画像 #{task.profile_id} · {interventionPriorityLabel(task.priority)} · {interventionStatusLabel(task.status)}
                    </p>
                    <p className="mt-1 text-slate-600">为什么干预：{functionSourceLabel(task.trigger_reason)}</p>
                    <p className="mt-1 text-slate-600">要补什么：{formatInterventionKnowledgePoints(task.target_knowledge_points)}</p>
                    <p className="mt-1 text-slate-500">截止时间：{formatDateTime(task.due_at)} · 学生回执：{task.student_feedback || "待学生确认"}</p>
                    <p className="mt-1 text-slate-500">
                      效果跟踪：前测 {task.pre_score ?? "暂无"} 分 · 后测 {task.post_score ?? "暂无"} 分 · 增益 {task.improvement ?? "待复测"}
                    </p>
                  </div>
                  {task.status !== "completed" ? (
                    <button
                      className="rounded-full bg-blue-600 px-3 py-1.5 text-xs text-white"
                      onClick={() => void handleCompleteIntervention(task)}
                      type="button"
                    >
                      标记完成回执
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
            {interventions.length === 0 ? (
              <div className="rounded-[1.25rem] bg-slate-50 p-4 text-sm text-slate-500">暂无结构化干预任务，可从学生表格中发送提醒自动创建。</div>
            ) : null}
          </div>
        </div>

        <div className="mt-4 rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">班级知识点矩阵热力图</p>
              <p className="mt-1 text-xs text-slate-500">行是学生，列是知识点，颜色表示掌握度风险；学生端隐藏的知识点证据与订正细节在教师端集中查看。</p>
            </div>
            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-700">知识点 {heatmapKnowledgePoints.length} 个</span>
          </div>
          <div className="mt-4 overflow-x-auto">
            <div className="min-w-[640px] rounded-xl bg-slate-50 p-3">
              <div className="grid gap-2 text-xs text-slate-500" style={{ gridTemplateColumns: `7rem repeat(${Math.max(heatmapKnowledgePoints.length, 1)}, minmax(4.5rem, 1fr))` }}>
                <div>学生 / 知识点</div>
                {heatmapKnowledgePoints.map((point) => <div key={point} className="truncate" title={point}>{point}</div>)}
              </div>
              <div className="mt-2 space-y-2">
                {classHeatmapRows.map((row) => (
                  <div key={row.student.id} className="grid items-center gap-2 text-xs" style={{ gridTemplateColumns: `7rem repeat(${Math.max(heatmapKnowledgePoints.length, 1)}, minmax(4.5rem, 1fr))` }}>
                    <div className="truncate font-medium text-slate-700">{row.student.name}</div>
                    {row.cells.map((cell) => (
                      <button
                        key={`${row.student.id}-${cell.point}`}
                        className={`rounded-lg px-2 py-2 text-white ${cell.mastery >= 80 ? "bg-emerald-500" : cell.mastery >= 60 ? "bg-amber-500" : "bg-rose-500"}`}
                        onClick={() => setDetailStudentId(row.student.id)}
                        title={`${row.student.name} · ${cell.point} · 掌握度 ${cell.mastery}%${cell.correctionHit ? " · 有订正记录" : ""}`}
                        type="button"
                      >
                        {cell.mastery}%
                      </button>
                    ))}
                  </div>
                ))}
              </div>
              {heatmapKnowledgePoints.length === 0 ? <p className="mt-3 text-sm text-slate-500">暂无知识点热力数据。</p> : null}
            </div>
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <div className="rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm font-semibold text-slate-900">班级知识点热力图</p>
            <div className="mt-3 space-y-2">
              {weakPointTop3.map(([point, count]) => (
                <div key={point} className="rounded-xl bg-slate-50 p-3 text-sm">
                  <div className="flex justify-between"><span>{point}</span><span>{count} 人</span></div>
                  <div className="mt-2 h-2 rounded-full bg-white"><div className="h-2 rounded-full bg-blue-500" style={{ width: `${Math.min(count * 25, 100)}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm font-semibold text-slate-900">风险学生排序</p>
            <div className="mt-3 space-y-2">
              {riskStudents.map((item) => (
                <div key={item.id} className="rounded-xl bg-slate-50 p-3 text-sm">
                  <p className="font-medium text-slate-900">{item.name} · 掌握度 {item.mastery}%</p>
                  <p className="mt-1 text-slate-500">{item.activity} · 待审资源 {item.pendingResources}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm font-semibold text-slate-900">干预效果统计</p>
            <div className="mt-3 space-y-2">
              {interventionByKnowledge.map(([point, stat]) => (
                <div key={point} className="rounded-xl bg-slate-50 p-3 text-sm">
                  <p className="font-medium text-slate-900">{point}</p>
                  <p className="mt-1 text-slate-500">干预 {stat.count} 次 · 累计增益 {stat.gain} 分</p>
                </div>
              ))}
              {interventionByKnowledge.length === 0 ? <p className="text-sm text-slate-500">暂无按知识点统计的干预数据。</p> : null}
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">学生错题订正记录</p>
              <p className="mt-1 text-xs text-slate-500">教师可查看学生提交的二次订正，用于判断干预是否真正落地。</p>
            </div>
            <span className="rounded-full bg-rose-50 px-3 py-1 text-xs text-rose-700">共 {corrections.length} 条</span>
          </div>
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {corrections.slice(0, 6).map((item) => (
              <div key={item.id} className="rounded-[1.25rem] bg-slate-50 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-slate-900">学生画像 #{item.profile_id} · {item.knowledge_point || "未标注知识点"}</p>
                  <button className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600" onClick={() => setDetailStudentId(item.profile_id)} type="button">查看学生</button>
                </div>
                <p className="mt-2 text-slate-500">错因：{item.mistake_tag || "暂无标签"}</p>
                <p className="mt-2 text-slate-600">原答案：{item.original_answer || "未作答"}</p>
                <p className="mt-2 text-slate-700">订正：{item.correction_text}</p>
                <p className="mt-2 text-xs text-slate-400">{formatDateTime(item.created_at)}</p>
              </div>
            ))}
            {corrections.length === 0 ? <p className="rounded-[1.25rem] bg-slate-50 p-4 text-sm text-slate-500">暂无学生订正记录。学生在测评中心提交二次订正后会显示在这里。</p> : null}
          </div>
        </div>

      </section>
    );
  }

  function renderKnowledge() {
    return (
      <>
        <section className="grid gap-4 lg:grid-cols-3">
          {[
            ["文档总数", `${documentStats.total}`, "当前课程知识库内的文档总量"],
            ["覆盖章节", `${documentStats.chapters}`, "已纳入知识库的章节数量"],
            ["已校验文档", `${documentStats.verified}`, "通过校验或索引完成的文档"],
          ].map(([label, value, desc]) => (
            <div key={label} className="rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-3 text-3xl font-semibold text-slate-900">{value}</p>
              <p className="mt-2 text-sm text-slate-600">{desc}</p>
            </div>
          ))}
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-[1fr_1.2fr]">
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm tracking-[0.25em] text-slate-500">知识库更新</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">上传资料并同步索引</h2>
            <div className="mt-5 rounded-[1.5rem] border border-dashed border-slate-300 bg-slate-50 p-5">
              <input
                accept=".pdf,.docx,.md,.txt"
                className="block w-full text-sm text-slate-700"
                onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
                type="file"
              />
              <p className="mt-3 text-sm text-slate-500">
                {selectedFile ? `已选择：${selectedFile.name}` : "支持 .pdf / .docx / .md / .txt"}
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  className="rounded-full bg-blue-600 px-4 py-2 text-sm text-white disabled:bg-slate-300"
                  disabled={uploading}
                  onClick={() => void handleUpload()}
                  type="button"
                >
                  {uploading ? "上传中..." : "上传并导入"}
                </button>
                <button
                  className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-700 disabled:text-slate-400"
                  disabled={reindexing}
                  onClick={() => void handleReindex()}
                  type="button"
                >
                  {reindexing ? "重建中..." : "重建索引"}
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm tracking-[0.25em] text-slate-500">文档列表</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900">知识文档与预览</h2>
              </div>
            </div>
            <div className="mt-5 space-y-3">
              {documents.slice(0, 10).map((document) => (
                <div key={document.id} className="rounded-2xl bg-slate-50 p-4 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{document.title}</p>
                      <p className="mt-1 truncate text-slate-500">
                        {document.chapter || "未标记章节"} / {localizeEnglishText(document.review_status || document.status)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
                        onClick={() => void handlePreviewDocument(document.id)}
                        type="button"
                      >
                        预览
                      </button>
                      <button
                        className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700 transition hover:border-rose-300 hover:text-rose-600"
                        onClick={() => void handleDeleteDocument(document.id)}
                        type="button"
                      >
                        删除
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {documents.length === 0 ? <p className="text-sm text-slate-500">当前暂无知识文档。</p> : null}
            </div>
          </div>
        </section>
      </>
    );
  }

  function renderReview() {
    const reviewStages = [...new Set(resources.map((item) => item.target_stage).filter((stage) => stage > 0))].sort((a, b) => a - b);

    return (
      <>
        <section className="grid gap-4 lg:grid-cols-3">
          {[
            ["待审核", `${pendingReviewCount}`, "等待教师处理的资源", "border-violet-100 bg-violet-50/50"],
            ["已通过", `${approvedReviewCount}`, "可推送给学生的资源", "border-emerald-100 bg-emerald-50/50"],
            ["已驳回", `${rejectedReviewCount}`, "需要重新生成或修改的资源", "border-amber-100 bg-amber-50/50"],
          ].map(([label, value, desc, tone]) => (
            <div key={label} className={`rounded-[1.5rem] border p-5 shadow-sm ${tone}`}>
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-3 text-3xl font-semibold text-slate-900">{value}</p>
              <p className="mt-2 text-sm text-slate-600">{desc}</p>
            </div>
          ))}
        </section>

        <section className="mt-6 rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm tracking-[0.25em] text-slate-500">资源审核</p>
              <h2 className="mt-2 text-2xl font-semibold text-slate-900">按类型、阶段和状态筛选处理</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm"
                onChange={(event) => setReviewTypeFilter(event.target.value)}
                value={reviewTypeFilter}
              >
                <option value="all">全部类型</option>
                {Array.from(new Set(resources.map((item) => item.resource_type))).map((type) => (
                  <option key={type} value={type}>
                    {getResourceTypeLabelZh(type)}
                  </option>
                ))}
              </select>
              <select
                className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm"
                onChange={(event) => setReviewStageFilter(event.target.value === "all" ? "all" : Number(event.target.value))}
                value={String(reviewStageFilter)}
              >
                <option value="all">全部阶段</option>
                {reviewStages.map((stage) => (
                  <option key={stage} value={stage}>
                    第{stage}阶段
                  </option>
                ))}
              </select>
              <select
                className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm"
                onChange={(event) => setReviewStatusFilter(event.target.value as ReviewFilter)}
                value={reviewStatusFilter}
              >
                <option value="all">全部状态</option>
                <option value="pending">待审核</option>
                <option value="approved">已通过</option>
                <option value="rejected">已驳回</option>
              </select>
            </div>
          </div>

          <div className="mt-4 rounded-[1.5rem] bg-slate-50 px-4 py-3 text-sm text-slate-600">
            当前结果共 <span className="font-semibold text-slate-900">{reviewResources.length}</span> 条，
            待审核 <span className="font-semibold text-slate-900">{reviewResources.filter((item) => reviewLabel(item, reviewDecisions[item.id]) === "待审核").length}</span> 条。
          </div>

          <div className="mt-5 space-y-3">
            {reviewResources.map((resource) => {
              const decision = reviewDecisions[resource.id];
              const status = reviewLabel(resource, decision);
              const owner = studentRows.find((item) => item.id === resource.profile_id);
              const reviewMeta = parseReviewMeta(resource.resource_meta_json);

              return (
                <div key={resource.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-slate-900">{resource.title}</p>
                        <span
                          className={`rounded-full px-3 py-1 text-xs ${
                            status === "待审核"
                              ? "bg-violet-100 text-violet-700"
                              : status === "已通过"
                                ? "bg-emerald-100 text-emerald-700"
                                : status === "已拦截"
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {status}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-500">
                        {getResourceTypeLabelZh(resource.resource_type)} / 第{resource.target_stage}阶段 / {owner?.name ?? "未匹配学生"}
                      </p>
                      <p className="mt-2 text-sm text-slate-700">{previewContent(resource.summary, 150)}</p>
                      <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
                        <span>预计用时 {resource.estimated_minutes || 0} 分钟</span>
                        <span>难度 {localizeEnglishText(resource.difficulty_level || "未标注")}</span>
                        <span>生成原因 {previewContent(resource.generation_reason, 48)}</span>
                      </div>
                      {decision?.note ? (
                        <p className="mt-2 text-xs text-slate-500">
                          处理说明：{decision.note} / {formatDateTime(decision.handledAt)}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
                        onClick={() => setReviewPreviewTarget(resource)}
                        type="button"
                      >
                        预览
                      </button>
                      <button
                        className="rounded-full bg-emerald-100 px-3 py-1 text-xs text-emerald-700 disabled:opacity-50"
                        disabled={status === "已通过"}
                        onClick={() => handleApprove(resource)}
                        type="button"
                      >
                        通过
                      </button>
                      <button
                        className="rounded-full bg-rose-100 px-3 py-1 text-xs text-rose-700 disabled:opacity-50"
                        disabled={status === "已驳回"}
                        onClick={() => {
                          setReviewRejectTarget(resource);
                          setRejectReason(decision?.status === "rejected" ? decision.note : rejectReasonTemplates[0]);
                        }}
                        type="button"
                      >
                        驳回
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            {reviewResources.length === 0 ? <p className="text-sm text-slate-500">当前筛选条件下没有资源。</p> : null}
          </div>
        </section>
      </>
    );
  }

  function renderEvaluation() {
    const objectiveCount = assessmentQuestions.filter((item) =>
      ["single_choice", "multiple_choice", "true_false", "objective"].includes(item.question_type)
    ).length;
    const activeQuestionCount = assessmentQuestions.filter((item) => item.status === "active").length;
    const knowledgePointCount = new Set(assessmentQuestions.map((item) => item.knowledge_point)).size;

    return (
      <>
        <section className="grid gap-4 lg:grid-cols-4">
          {[
            ["题库总量", `${assessmentQuality?.question_count ?? assessmentQuestions.length}`, "学生端测评从此题库组卷"],
            ["客观题占比", `${assessmentQuestions.length ? Math.round((objectiveCount / assessmentQuestions.length) * 100) : 0}%`, "优先支持自动判分"],
            ["知识点覆盖", `${knowledgePointCount}`, "二叉树、图、排序、栈队列等"],
            ["可用题目", `${activeQuestionCount}`, "禁用题不会进入学生试卷"],
          ].map(([label, value, desc]) => (
            <div key={label} className="rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-3 text-3xl font-semibold text-slate-900">{value}</p>
              <p className="mt-2 text-sm text-slate-600">{desc}</p>
            </div>
          ))}
        </section>

        <section className="mt-6">
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm tracking-[0.25em] text-slate-500">题库管理</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900">教师端题库 · 学生端测评组卷来源</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 transition hover:bg-slate-50"
                  onClick={() =>
                    downloadTextFile(
                      "assessment-question-template.csv",
                      [
                        "knowledge_point,difficulty,question_type,prompt,standard_answer,rubric",
                        '"二叉树遍历",基础,single_choice,"二叉树先序遍历顺序是？',
                        "A. 根结点、左子树、右子树",
                        "B. 左子树、根结点、右子树",
                        "C. 左子树、右子树、根结点",
                        'D. 右子树、根结点、左子树",A,"先序遍历为根-左-右。"',
                      ].join("\n")
                    )
                  }
                  type="button"
                >
                  下载模板
                </button>
                <label className="cursor-pointer rounded-full border border-blue-200 bg-white px-3 py-1.5 text-sm text-blue-700 transition hover:bg-blue-50">
                  上传题库文档
                  <input
                    accept=".csv,.json,.md,.txt"
                    className="hidden"
                    onChange={(event) => setAssessmentQuestionFile(event.target.files?.[0] ?? null)}
                    type="file"
                  />
                </label>
                <button
                  className="rounded-full bg-blue-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
                  disabled={assessmentQuestionUploading || !assessmentQuestionFile}
                  onClick={() => void handleUploadAssessmentQuestions()}
                  type="button"
                >
                  {assessmentQuestionUploading ? "导入中..." : "导入题库"}
                </button>
              </div>
            </div>
            <p className="mt-3 text-sm text-slate-500">
              {assessmentQuestionFile
                ? `已选择：${assessmentQuestionFile.name}`
                : "支持 UTF-8 CSV / JSON / Markdown / TXT。字段：knowledge_point,difficulty,question_type,prompt,standard_answer,rubric。"}
            </p>
            <div className="mt-5 max-h-[34rem] space-y-3 overflow-y-auto pr-1">
              {assessmentQuestions.map((item) => (
                <div key={item.id} className="rounded-2xl bg-slate-50 p-4 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-900">Q{String(item.id).padStart(2, "0")} · {item.knowledge_point}</p>
                      <p className="mt-2 whitespace-pre-wrap leading-7 text-slate-700">{item.prompt}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs ${item.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>
                      {item.status === "active" ? "启用" : "停用"}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-white px-2.5 py-1 text-slate-600">题型：{item.question_type === "single_choice" ? "单选题" : item.question_type}</span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-slate-600">难度：{item.difficulty}</span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-slate-600">答案：{item.standard_answer}</span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-slate-600">曝光：{item.exposure_count}</span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-slate-600">质量：{localizeEnglishText(item.quality_status)}</span>
                  </div>
                </div>
              ))}
              {assessmentQuestions.length === 0 ? <p className="text-sm text-slate-500">当前暂无题库数据，请重新初始化后端种子数据。</p> : null}
            </div>
          </div>
        </section>
      </>
    );
  }

  return (
    <div data-role="teacher" className="flex min-h-screen bg-gradient-to-b from-slate-50 to-blue-50/80 text-slate-900">
      {/* 左侧导航 */}
      <aside className={`fixed left-0 top-0 z-40 hidden h-screen flex-col border-r border-slate-200 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)] transition-all duration-300 lg:flex ${sidebarCollapsed ? "w-[72px]" : "w-60"}`}>
        <div className={`flex h-16 items-center border-b border-slate-100 ${sidebarCollapsed ? "justify-center px-2" : "px-5"}`}>
          <ZhixueLogo role="teacher" iconSize={32} showText={!sidebarCollapsed} />
        </div>
        <nav className={`flex-1 space-y-1 py-4 ${sidebarCollapsed ? "px-2" : "px-3"}`}>
          {tabs.map((tab) => (
            <button
              key={tab.key}
              className={`flex w-full items-center rounded-xl text-sm transition ${sidebarCollapsed ? "justify-center px-2 py-2.5" : "gap-3 px-3 py-2.5"} ${
                activeTab === tab.key
                  ? "bg-blue-600 font-medium text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
              onClick={() => setActiveTab(tab.key)}
              title={sidebarCollapsed ? tab.label : undefined}
              type="button"
            >
              {sidebarCollapsed ? tab.label.slice(0, 2) : tab.label}
            </button>
          ))}
        </nav>
        <button
          className="flex items-center justify-center border-t border-slate-100 py-3 text-slate-400 transition hover:text-slate-600"
          onClick={() => setSidebarCollapsed((c) => !c)}
          type="button"
          title={sidebarCollapsed ? "展开导航" : "收起导航"}
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className={`h-5 w-5 transition-transform duration-300 ${sidebarCollapsed ? "rotate-180" : ""}`}>
            <path fillRule="evenodd" d="M12.79 5.23a.75.75 0 01-.02 1.06L8.832 10l3.938 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z" clipRule="evenodd" />
          </svg>
        </button>
      </aside>

      {/* 主区域 */}
      <div className={`flex-1 transition-all duration-300 ${sidebarCollapsed ? "lg:ml-[72px]" : "lg:ml-60"}`}>
        {/* 顶栏 */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-slate-200 bg-white/92 px-6 backdrop-blur">
          <div className="lg:hidden">
            <select
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              onChange={(event) => setActiveTab(event.target.value as TeacherTab)}
              value={activeTab}
            >
              {tabs.map((tab) => (
                <option key={tab.key} value={tab.key}>{tab.label}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-1 items-center">
            <input
              className="w-full max-w-md rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500/30"
              placeholder="搜索课程、学生或资源"
              readOnly
            />
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-100 text-sm font-medium text-blue-700">
              {user.display_name?.slice(0, 1) ?? "师"}
            </div>
            <div className="hidden sm:block">
              <p className="text-sm font-medium text-slate-900">{user.display_name}</p>
            </div>
            <button className="rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-600 transition hover:bg-slate-50" onClick={onLogout} type="button">
              退出登录
            </button>
          </div>
        </header>

        {/* 页面头 */}
        <div className="px-6 pb-2 pt-6">
          <p className="text-sm tracking-[0.25em] text-blue-700">教师工作台</p>
          <h1 className="mt-2 text-3xl font-semibold text-slate-900">欢迎回来，{user.display_name}</h1>
          <p className="mt-2 text-sm text-slate-600">
            {courses[0]?.name ?? "当前课程"} / 面向教师统一查看班级概览、学生画像、知识库、资源审核与评测结果。
          </p>
        </div>

        {error ? (
          <div className="mx-6 mt-4 rounded-[1.5rem] border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">{error}</div>
        ) : null}
        {actionMessage ? (
          <div className="mx-6 mt-4 rounded-[1.5rem] border border-blue-200 bg-blue-50 px-5 py-4 text-sm text-blue-700">{actionMessage}</div>
        ) : null}

        {loading ? (
          <div className="mx-6 mt-6 rounded-[2rem] border border-slate-200 bg-white p-8 text-sm text-slate-500 shadow-sm">教师端数据加载中…</div>
        ) : (
          <main className="px-6 py-6">
            {activeTab === "overview" ? renderOverview() : null}
            {activeTab === "students" ? renderStudents() : null}
            {activeTab === "knowledge" ? renderKnowledge() : null}
            {activeTab === "review" ? renderReview() : null}
            {activeTab === "evaluation" ? renderEvaluation() : null}
          </main>
        )}
      </div>

      {detailStudent && detailProfile ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" onClick={() => setDetailStudentId(null)} role="presentation">
          <div
            className="w-full max-w-3xl rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
                        <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm tracking-[0.25em] text-slate-500">学生详情</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-900">{detailStudent.name}</h3>
              </div>
              <button className="rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-600" onClick={() => setDetailStudentId(null)} type="button">
                关闭
              </button>
            </div>

            <div className="mt-5 grid gap-3 md:grid-cols-2 text-sm text-slate-700">
              <div className="rounded-2xl bg-slate-50 p-4">专业 / 年级：{detailStudent.major} / {detailStudent.grade}</div>
              <div className="rounded-2xl bg-slate-50 p-4">课程：{detailStudent.courseName}</div>
              <div className="rounded-2xl bg-slate-50 p-4">掌握度：{detailStudent.mastery}%（{scoreLevel(detailStudent.mastery)}）</div>
              <div className="rounded-2xl bg-slate-50 p-4">
                当前阶段：{detailStudent.currentStage > 0 ? `第${detailStudent.currentStage} / ${detailStudent.totalStages}阶段` : "未生成路径"}
              </div>
              <div className="rounded-2xl bg-slate-50 p-4">薄弱点：{detailStudent.weakPoints.join("、") || "暂无"}</div>
              <div className="rounded-2xl bg-slate-50 p-4">最近学习：{detailStudent.activity}</div>
            </div>

            <div className="mt-5 grid gap-3 md:grid-cols-3 text-sm text-slate-700">
              <div className="rounded-2xl bg-blue-50 p-4">
                <p className="font-medium text-slate-900">学习目标</p>
                <p className="mt-2">{localizeEnglishText(detailProfile.learning_goal || "暂无")}</p>
              </div>
              <div className="rounded-2xl bg-blue-50 p-4">
                <p className="font-medium text-slate-900">学习偏好</p>
                <p className="mt-2">{localizeEnglishText(detailProfile.learning_preference || detailProfile.preferred_modality || "暂无")}</p>
              </div>
              <div className="rounded-2xl bg-blue-50 p-4">
                <p className="font-medium text-slate-900">认知风格</p>
                <p className="mt-2">{localizeEnglishText(detailProfile.cognitive_style || "暂无")}</p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-4">
                <p className="font-medium text-slate-900">基础水平</p>
                <p className="mt-2">{localizeEnglishText(detailProfile.foundation_level || "暂无")}</p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-4">
                <p className="font-medium text-slate-900">常见错误</p>
                <p className="mt-2">{localizeEnglishText(detailProfile.common_mistakes || "暂无")}</p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-4">
                <p className="font-medium text-slate-900">自我调节</p>
                <p className="mt-2">{localizeEnglishText(detailProfile.self_regulation_level || "暂无")}</p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                className="rounded-full bg-blue-600 px-4 py-2 text-sm text-white"
                onClick={() => {
                  setDetailStudentId(null);
                  setRemindStudentId(detailStudent.id);
                  setRemindMessage(reminderTemplates[0]);
                }}
                type="button"
              >
                发送提醒
              </button>
              <button
                className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-700"
                onClick={() => {
                  setDetailStudentId(null);
                  setPathAdjustStudentId(detailStudent.id);
                  setPathAdjustReason(`针对 ${detailStudent.weakPoints.slice(0, 2).join("、") || "当前薄弱点"} 调整后续学习节奏。`);
                }}
                type="button"
              >
                调整路径
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {remindStudent ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" onClick={() => setRemindStudentId(null)} role="presentation">
          <div
            className="w-full max-w-xl rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm tracking-[0.25em] text-slate-500">发送提醒</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-900">{remindStudent.name}</h3>
              </div>
              <button className="rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-600" onClick={() => setRemindStudentId(null)} type="button">
                关闭
              </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {reminderTemplates.map((item) => (
                <button
                  key={item}
                  className={`rounded-full px-3 py-1 text-xs transition ${remindMessage === item ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-600"}`}
                  onClick={() => setRemindMessage(item)}
                  type="button"
                >
                  使用模板
                </button>
              ))}
            </div>
            <textarea
              className="mt-4 min-h-32 w-full rounded-[1.5rem] border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none"
              onChange={(event) => setRemindMessage(event.target.value)}
              placeholder="请输入要发送给学生的提醒内容"
              value={remindMessage}
            />
            <div className="mt-5 flex gap-3">
              <button className="rounded-full bg-blue-600 px-4 py-2 text-sm text-white" onClick={handleSendReminder} type="button">
                发送
              </button>
              <button
                className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-700"
                onClick={() => {
                  setRemindStudentId(null);
                  setRemindMessage(reminderTemplates[0]);
                }}
                type="button"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {pathAdjustStudent ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" onClick={() => setPathAdjustStudentId(null)} role="presentation">
          <div
            className="w-full max-w-xl rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm tracking-[0.25em] text-slate-500">调整路径</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-900">{pathAdjustStudent.name}</h3>
              </div>
              <button className="rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-600" onClick={() => setPathAdjustStudentId(null)} type="button">
                关闭
              </button>
            </div>
            <div className="mt-4 rounded-[1.5rem] bg-slate-50 p-4 text-sm text-slate-600">
              当前阶段：{pathAdjustStudent.currentStage > 0 ? `第${pathAdjustStudent.currentStage} / ${pathAdjustStudent.totalStages}阶段` : "未生成路径"}
              <br />
              当前薄弱点：{pathAdjustStudent.weakPoints.join("、") || "暂无"}
            </div>
            <textarea
              className="mt-4 min-h-32 w-full rounded-[1.5rem] border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none"
              onChange={(event) => setPathAdjustReason(event.target.value)}
              placeholder="请输入调整原因，系统将据此重规划学习路径"
              value={pathAdjustReason}
            />
            <div className="mt-5 flex gap-3">
              <button className="rounded-full bg-blue-600 px-4 py-2 text-sm text-white disabled:bg-slate-300" disabled={adjustingPath} onClick={() => void handleAdjustPath()} type="button">
                {adjustingPath ? "调整中..." : "确认调整"}
              </button>
              <button
                className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-700"
                onClick={() => {
                  setPathAdjustStudentId(null);
                  setPathAdjustReason("");
                }}
                type="button"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {documentPreviewId ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" onClick={() => setDocumentPreviewId(null)} role="presentation">
          <div
            className="w-full max-w-3xl rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm tracking-[0.25em] text-slate-500">文档预览</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-900">{documentPreview?.title ?? "正在加载"}</h3>
              </div>
              <button
                className="rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-600"
                onClick={() => {
                  setDocumentPreviewId(null);
                  setDocumentPreview(null);
                }}
                type="button"
              >
                关闭
              </button>
            </div>
            {documentPreviewLoading ? (
              <div className="mt-6 rounded-[1.5rem] bg-slate-50 p-6 text-sm text-slate-500">文档内容加载中...</div>
            ) : (
              <>
                <div className="mt-4 flex flex-wrap gap-3 text-sm text-slate-600">
                  <span className="rounded-full bg-slate-100 px-3 py-1">{documentPreview?.chapter || "未标记章节"}</span>
                  <span className="rounded-full bg-slate-100 px-3 py-1">{localizeEnglishText(documentPreview?.review_status || documentPreview?.status || "暂无状态")}</span>
                </div>
                <div className="mt-5 max-h-[50vh] overflow-y-auto rounded-[1.5rem] bg-slate-50 p-5 text-sm leading-7 text-slate-700">
                  {documentPreview?.content || "暂无内容"}
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      {reviewPreviewTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" onClick={() => setReviewPreviewTarget(null)} role="presentation">
          <div
            className="max-h-[calc(100vh-2rem)] w-full max-w-3xl overflow-y-auto rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm tracking-[0.25em] text-slate-500">资源预览</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-900">{reviewPreviewTarget.title}</h3>
              </div>
              <button className="rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-600" onClick={() => setReviewPreviewTarget(null)} type="button">
                关闭
              </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-3 text-sm text-slate-600">
              <span className="rounded-full bg-slate-100 px-3 py-1">{getResourceTypeLabelZh(reviewPreviewTarget.resource_type)}</span>
              <span className="rounded-full bg-slate-100 px-3 py-1">第{reviewPreviewTarget.target_stage}阶段</span>
              <span className="rounded-full bg-slate-100 px-3 py-1">{reviewLabel(reviewPreviewTarget, reviewDecisions[reviewPreviewTarget.id])}</span>
            </div>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="rounded-[1.5rem] bg-slate-50 p-4 text-sm text-slate-700">
                <p className="font-medium text-slate-900">资源摘要</p>
                <p className="mt-2">{localizeEnglishText(reviewPreviewTarget.summary || "暂无摘要")}</p>
              </div>
              <div className="rounded-[1.5rem] bg-slate-50 p-4 text-sm text-slate-700">
                <p className="font-medium text-slate-900">生成原因</p>
                <p className="mt-2">{localizeEnglishText(reviewPreviewTarget.generation_reason || "暂无生成原因")}</p>
              </div>
            </div>
            {(() => {
              const reviewMeta = parseReviewMeta(reviewPreviewTarget.resource_meta_json);
              return (
                <div className="mt-4 rounded-[1.5rem] bg-amber-50 p-4 text-sm text-slate-700">
                  <p className="font-medium text-slate-900">推荐说明</p>
                  {reviewMeta.recommendationReasons.length > 0 ? (
                    reviewMeta.recommendationReasons.map((reason) => (
                      <p key={reason} className="mt-2">
                        {localizeEnglishText(reason)}
                      </p>
                    ))
                  ) : (
                    <p className="mt-2">{localizeEnglishText(reviewPreviewTarget.generation_reason || "暂无推荐说明")}</p>
                  )}
                  {reviewMeta.matchedSignals.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {reviewMeta.matchedSignals.map((signal) => (
                        <span key={signal} className="rounded-full bg-white px-3 py-1 text-xs text-slate-700">
                          {localizeEnglishText(signal)}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })()}
            <div className="mt-4 rounded-[1.5rem] bg-slate-50 p-5 text-sm leading-7 text-slate-700">
              <p className="font-medium text-slate-900">内容预览</p>
              <p className="mt-3 whitespace-pre-wrap">{localizeEnglishText(reviewPreviewTarget.content || "暂无内容")}</p>
            </div>
            <div className="sticky bottom-0 -mx-6 mt-5 flex flex-wrap gap-3 border-t border-slate-100 bg-white/95 px-6 py-4 backdrop-blur">
              <button
                className="rounded-full bg-emerald-100 px-4 py-2 text-sm text-emerald-700"
                onClick={() => handleApprove(reviewPreviewTarget)}
                type="button"
              >
                通过资源
              </button>
              <button
                className="rounded-full bg-rose-100 px-4 py-2 text-sm text-rose-700"
                onClick={() => {
                  setReviewRejectTarget(reviewPreviewTarget);
                  setRejectReason(rejectReasonTemplates[0]);
                }}
                type="button"
              >
                驳回并填写原因
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {reviewRejectTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" onClick={() => setReviewRejectTarget(null)} role="presentation">
          <div
            className="w-full max-w-lg rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="text-sm tracking-[0.25em] text-slate-500">资源驳回</p>
            <h3 className="mt-2 text-2xl font-semibold text-slate-900">{reviewRejectTarget.title}</h3>
            <p className="mt-3 text-sm text-slate-600">请填写驳回原因，便于后续重新生成或修改资源内容。</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {rejectReasonTemplates.map((item) => (
                <button
                  key={item}
                  className={`rounded-full px-3 py-1 text-xs transition ${rejectReason === item ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600"}`}
                  onClick={() => setRejectReason(item)}
                  type="button"
                >
                  快速填充
                </button>
              ))}
            </div>
            <textarea
              className="mt-4 min-h-28 w-full rounded-[1.5rem] border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none"
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder="例如：内容表达偏泛、练习题梯度不够清晰、案例不贴合当前章节。"
              value={rejectReason}
            />
            <div className="mt-5 flex gap-3">
              <button className="rounded-full bg-rose-600 px-4 py-2 text-sm text-white" onClick={handleRejectSubmit} type="button">
                确认驳回
              </button>
              <button
                className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-700"
                onClick={() => {
                  setReviewRejectTarget(null);
                  setRejectReason("");
                }}
                type="button"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <FeedbackEntry accent="blue" roleLabel="教师端" />
    </div>
  );
}
