import { FormEvent, useEffect, useMemo, useState } from "react";

import { useActiveCourse } from "../activeCourse";
import { api } from "../api";
import { EmptyState } from "../components/EmptyState";
import { StatusPanel } from "../components/StatusPanel";
import { useI18n } from "../i18n";
import { localizeEnglishText } from "../localization";
import type { Course, FixedEvalSummary, KnowledgeDocument, KnowledgeDocumentDetail, Profile } from "../types";

type UploadResult = {
  filename: string;
  saved_path: string;
  imported_documents: number;
  imported_chunks: number;
};

function localizeSourceType(value: string) {
  const map: Record<string, string> = {
    md: "文本讲义",
    txt: "纯文本",
    pdf: "版式文档",
    docx: "文档文件",
    pptx: "演示文稿",
  };
  return map[value.toLowerCase()] ?? localizeEnglishText(value);
}

export function AdminKnowledgePage() {
  const { t } = useI18n();
  const errorCopy = useMemo(
    () => ({
      load: "文档列表加载失败，请稍后重试。",
      upload: "文件上传失败，请检查格式后重试。",
      reindex: "知识库重建失败，请稍后重试。",
      delete: "文档删除失败，请稍后重试。",
      preview: "文档预览加载失败，请稍后重试。",
    }),
    []
  );
  const { activeCourseId, activeCourseName } = useActiveCourse();
  const [courses, setCourses] = useState<Course[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filterText, setFilterText] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [previewDocument, setPreviewDocument] = useState<KnowledgeDocumentDetail | null>(null);
  const [previewingId, setPreviewingId] = useState<number | null>(null);
  const [fixedEval, setFixedEval] = useState<FixedEvalSummary | null>(null);

  async function loadDocuments() {
    try {
      setLoading(true);
      const [documentData, courseData, profileData, fixedEvalData] = await Promise.all([
        api.listKnowledgeDocuments(),
        api.listCourses(),
        api.listProfiles(),
        api.getFixedEvalSummary(),
      ]);
      setDocuments(documentData);
      setCourses(courseData);
      setProfiles(profileData);
      setFixedEval(fixedEvalData);
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : errorCopy.load);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDocuments();
  }, []);

  const filteredDocuments = documents.filter((document) => {
    const keyword = filterText.trim().toLowerCase();
    if (!keyword) {
      return true;
    }

    return (
      document.title.toLowerCase().includes(keyword) ||
      document.source_path.toLowerCase().includes(keyword) ||
      document.source_type.toLowerCase().includes(keyword)
    );
  });
  const activeCourseDocuments =
    activeCourseId == null ? filteredDocuments : filteredDocuments.filter((document) => document.course_id === activeCourseId);
  const courseStats = {
    total: activeCourseDocuments.length,
    ready: activeCourseDocuments.filter((document) => document.review_status === "grounded_verified").length,
    pending: activeCourseDocuments.filter((document) => document.review_status !== "grounded_verified").length,
    chapters: new Set(activeCourseDocuments.map((document) => document.chapter).filter(Boolean)).size,
  };
  const sourceStats = activeCourseDocuments.reduce<Record<string, number>>((acc, document) => {
    acc[document.source_type] = (acc[document.source_type] ?? 0) + 1;
    return acc;
  }, {});
  const courseOverview = useMemo(() => {
    return courses.map((course) => {
      const courseDocuments = documents.filter((document) => document.course_id === course.id);
      const courseProfiles = profiles.filter((profile) => profile.course_id === course.id);
      const avgWeeklyHours =
        courseProfiles.length > 0
          ? Math.round(
              (courseProfiles.reduce((sum, profile) => sum + profile.weekly_hours, 0) / courseProfiles.length) * 10
            ) / 10
          : 0;
      const foundationMix = {
        beginner: courseProfiles.filter((profile) => profile.foundation_level === "beginner").length,
        intermediate: courseProfiles.filter((profile) => profile.foundation_level === "intermediate").length,
        advanced: courseProfiles.filter((profile) => profile.foundation_level === "advanced").length,
      };

      return {
        course,
        documents: courseDocuments.length,
        profiles: courseProfiles.length,
        avgWeeklyHours,
        chapters: new Set(courseDocuments.map((document) => document.chapter).filter(Boolean)).size,
        foundationMix,
        verified: courseDocuments.filter((document) => document.review_status === "grounded_verified").length,
      };
    });
  }, [courses, documents, profiles]);
  const activeCourseProfiles = activeCourseId == null ? profiles : profiles.filter((profile) => profile.course_id === activeCourseId);
  const cohortStats = useMemo(() => {
    const foundation = {
      beginner: activeCourseProfiles.filter((profile) => profile.foundation_level === "beginner").length,
      intermediate: activeCourseProfiles.filter((profile) => profile.foundation_level === "intermediate").length,
      advanced: activeCourseProfiles.filter((profile) => profile.foundation_level === "advanced").length,
    };
    const avgHours =
      activeCourseProfiles.length > 0
        ? Math.round((activeCourseProfiles.reduce((sum, profile) => sum + profile.weekly_hours, 0) / activeCourseProfiles.length) * 10) / 10
        : 0;
    return {
      total: activeCourseProfiles.length,
      avgHours,
      foundation,
    };
  }, [activeCourseProfiles]);
  const totalFoundationCount =
    cohortStats.foundation.beginner + cohortStats.foundation.intermediate + cohortStats.foundation.advanced;
  const dominantFoundationEntry =
    [...([
      ["beginner", cohortStats.foundation.beginner],
      ["intermediate", cohortStats.foundation.intermediate],
      ["advanced", cohortStats.foundation.advanced],
    ] as const)].sort((a, b) => b[1] - a[1])[0] ?? ["intermediate", 0];
  const dominantFoundationLabel = t(`level_${dominantFoundationEntry[0]}`);
  const cohortCompletionRate =
    courseStats.total > 0 ? Math.round((courseStats.ready / courseStats.total) * 100) : 0;
  const courseCoverageRate =
    courses.length > 0
      ? Math.round((courseOverview.filter((item) => item.documents > 0).length / courses.length) * 100)
      : 0;
  const cohortRiskCount = activeCourseProfiles.filter((profile) => {
    const risks = profile.risk_alerts_json ? JSON.parse(profile.risk_alerts_json || "[]") : [];
    return Array.isArray(risks) && risks.length > 0;
  }).length;
  const cohortRiskRate = cohortStats.total > 0 ? Math.round((cohortRiskCount / cohortStats.total) * 100) : 0;
  const visualCards = [
    {
      key: "profiles",
      label: t("admin_course_profiles"),
      value: cohortStats.total,
      tone: "text-sky-700",
      barClass: "bg-sky-500",
      description: `${t("admin_course_active")} · ${activeCourseName || t("course_default_name")}`,
      percent: Math.min(100, Math.max(cohortStats.total * 12, cohortStats.total > 0 ? 18 : 0)),
    },
    {
      key: "hours",
      label: t("admin_course_hours"),
      value: cohortStats.avgHours,
      tone: "text-emerald-700",
      barClass: "bg-emerald-500",
      description: `${t("admin_group_profile_title")} · 学习投入`,
      percent: Math.min(100, Math.round((cohortStats.avgHours / 12) * 100)),
    },
    {
      key: "completion",
      label: t("admin_stat_verified"),
      value: `${cohortCompletionRate}%`,
      tone: "text-indigo-700",
      barClass: "bg-indigo-500",
      description: `${courseStats.ready}/${Math.max(courseStats.total, 0)} 文档已核验`,
      percent: cohortCompletionRate,
    },
    {
      key: "risk",
      label: "风险关注度",
      value: `${cohortRiskRate}%`,
      tone: cohortRiskRate >= 50 ? "text-rose-700" : "text-amber-700",
      barClass: cohortRiskRate >= 50 ? "bg-rose-500" : "bg-amber-500",
      description: `${cohortRiskCount} 个画像存在风险提示`,
      percent: cohortRiskRate,
    },
  ];

  const previewStats = previewDocument
    ? {
        lines: previewDocument.content.split(/\r?\n/).length,
        chars: previewDocument.content.length,
        words: previewDocument.content.trim().split(/\s+/).filter(Boolean).length,
        excerpt: previewDocument.content.slice(0, 240),
      }
    : null;
  const fixedEvalFailedRejects = fixedEval?.items.filter((item) => item.expected_mode === "reject" && item.result !== "正确拒答") ?? [];
  const fixedEvalPassRate = fixedEval
    ? Math.round(
        (fixedEval.items.filter((item) => item.result === "命中" || item.result === "正确拒答").length / Math.max(fixedEval.items.length, 1)) *
          100
      )
    : 0;
  const fixedEvalGeneratedAt = useMemo(() => {
    if (!fixedEval?.generated_at) {
      return "--";
    }
    const parsed = new Date(fixedEval.generated_at);
    if (Number.isNaN(parsed.getTime())) {
      return fixedEval.generated_at;
    }
    return parsed.toLocaleString("zh-CN", { hour12: false });
  }, [fixedEval?.generated_at]);

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFile) {
      setError(t("admin_upload_missing"));
      return;
    }

    try {
      setUploading(true);
      const result = await api.uploadKnowledgeFile(selectedFile, activeCourseName || t("course_default_name"));
      setUploadResult(result);
      setActionMessage(null);
      setSelectedFile(null);
      await loadDocuments();
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : errorCopy.upload);
    } finally {
      setUploading(false);
    }
  }

  async function handleReindex() {
    try {
      setReindexing(true);
      const result = await api.reindexKnowledge();
      await loadDocuments();
      setActionMessage(t("admin_reindex_success", { count: result.total_documents }));
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : errorCopy.reindex);
    } finally {
      setReindexing(false);
    }
  }

  async function handleDelete(documentId: number) {
    try {
      setDeletingId(documentId);
      const result = await api.deleteKnowledgeDocument(documentId);
      await loadDocuments();
      setActionMessage(t("admin_delete_success", { title: result.title }));
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : errorCopy.delete);
    } finally {
      setDeletingId(null);
    }
  }

  async function handlePreview(documentId: number) {
    try {
      setPreviewingId(documentId);
      const result = await api.getKnowledgeDocument(documentId);
      setPreviewDocument(result);
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : errorCopy.preview);
    } finally {
      setPreviewingId(null);
    }
  }

  return (
    <section className="space-y-6">
      <StatusPanel title={t("admin_status")} loading={loading} error={error} />

      <div className="panel">
        <p className="eyebrow">{t("admin_badge")}</p>
        <h2 className="mt-3 text-3xl font-semibold text-slate-900">{t("admin_title")}</h2>
        <p className="mt-3 max-w-3xl text-slate-600">{t("admin_desc")}</p>
        <div className="mt-4 grid gap-4 md:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t("course_selector_label")}</p>
            <p className="mt-2 text-lg font-semibold text-slate-900">{activeCourseName || t("course_default_name")}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t("admin_stat_documents")}</p>
            <p className="mt-2 text-lg font-semibold text-sky-700">{courseStats.total}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t("admin_stat_verified")}</p>
            <p className="mt-2 text-lg font-semibold text-emerald-700">{courseStats.ready}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t("admin_stat_chapters")}</p>
            <p className="mt-2 text-lg font-semibold text-indigo-700">{courseStats.chapters}</p>
          </div>
        </div>
        <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t("admin_teacher_view_title")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="rounded-full bg-white px-3 py-1 text-xs text-slate-700">
              {t("admin_teacher_pending", { count: courseStats.pending })}
            </span>
            {Object.entries(sourceStats).map(([sourceType, count]) => (
              <span key={sourceType} className="rounded-full bg-white px-3 py-1 text-xs text-slate-700">
                {localizeSourceType(sourceType)}：{count}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[0.9fr_1fr_1.1fr]">
        <div className="panel">
          <p className="text-sm uppercase tracking-[0.2em] text-sky-600">{t("admin_upload_label")}</p>
          <div className="mt-4">
            <button
              className="rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700 transition hover:border-sky-400 hover:text-sky-700 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400"
              disabled={reindexing}
              onClick={handleReindex}
              type="button"
            >
              {reindexing ? t("admin_reindexing") : t("admin_reindex_button")}
            </button>
          </div>
          <form className="mt-4 space-y-4" onSubmit={handleUpload}>
            <label className="block rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
              <span className="text-sm text-slate-600">{t("admin_upload_hint")}</span>
              <input
                accept=".md,.txt,.docx,.pdf,.pptx"
                className="mt-4 block w-full text-sm text-slate-700 file:mr-4 file:rounded-full file:border-0 file:bg-sky-600 file:px-4 file:py-2 file:font-medium file:text-white"
                onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
                type="file"
              />
            </label>

            {selectedFile ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                {selectedFile.name}
              </div>
            ) : null}

            <button
              className="rounded-2xl bg-sky-600 px-4 py-3 font-medium text-white transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
              disabled={uploading}
              type="submit"
            >
              {uploading ? t("admin_uploading") : t("admin_upload_button")}
            </button>
          </form>

          {uploadResult ? (
            <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
              <p>{t("admin_upload_success", { filename: uploadResult.filename })}</p>
              <p className="mt-2">{t("admin_upload_docs", { count: uploadResult.imported_documents })}</p>
              <p>{t("admin_upload_chunks", { count: uploadResult.imported_chunks })}</p>
            </div>
          ) : null}

          {actionMessage ? (
            <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-700">
              {actionMessage}
            </div>
          ) : null}
        </div>

        <div className="panel">
          <p className="text-sm uppercase tracking-[0.2em] text-sky-600">{t("admin_documents_label")}</p>
          <div className="mt-4">
            <input
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900"
              onChange={(event) => setFilterText(event.target.value)}
              placeholder={t("admin_search_placeholder")}
              value={filterText}
            />
            <p className="mt-3 text-sm text-slate-500">{t("admin_filter_count", { count: activeCourseDocuments.length })}</p>
          </div>
          <div className="mt-4 space-y-4">
            {activeCourseDocuments.length > 0 ? (
              activeCourseDocuments.map((document) => (
                <div
                  key={document.id}
                  className={`rounded-2xl border p-4 ${
                    previewDocument?.id === document.id
                      ? "border-sky-200 bg-sky-50"
                      : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-lg font-medium text-slate-900">{document.title}</h3>
                      <p className="mt-2 text-sm text-slate-500">{document.source_label} / {document.chapter}</p>
                      <p className="mt-1 text-xs text-slate-400">{localizeSourceType(document.source_type)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-white px-3 py-1 text-xs text-slate-700">{localizeEnglishText(document.status)}</span>
                      <span className="rounded-full bg-sky-100 px-3 py-1 text-xs text-sky-700">{localizeEnglishText(document.review_status)}</span>
                      <button
                        className="rounded-full border border-slate-300 px-3 py-1 text-xs text-slate-700 transition hover:border-sky-400 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={previewingId === document.id}
                        onClick={() => handlePreview(document.id)}
                        type="button"
                      >
                        {previewingId === document.id ? `${t("admin_preview_button")}...` : t("admin_preview_button")}
                      </button>
                      <button
                        className="rounded-full border border-rose-200 px-3 py-1 text-xs text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={deletingId === document.id}
                        onClick={() => handleDelete(document.id)}
                        type="button"
                      >
                        {deletingId === document.id ? t("admin_deleting") : t("admin_delete_button")}
                      </button>
                    </div>
                  </div>
                  <p className="mt-3 break-all text-sm text-slate-600">{document.source_path}</p>
                </div>
              ))
            ) : (
              <EmptyState title={t("admin_documents_label")} description={t("admin_no_documents")} />
            )}
          </div>
        </div>

        <div className="panel">
          <p className="text-sm uppercase tracking-[0.2em] text-sky-600">{t("admin_preview_title")}</p>
          {previewDocument ? (
            <div className="mt-4 space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-lg font-medium text-slate-900">{previewDocument.title}</h3>
                <p className="mt-2 text-sm text-slate-500">{previewDocument.source_label} / {previewDocument.chapter}</p>
                <p className="mt-1 text-sm text-slate-500">{previewDocument.source_path}</p>
              </div>
              {previewStats ? (
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-sm text-slate-500">{t("admin_preview_lines", { count: previewStats.lines })}</p>
                    <p className="mt-2 text-2xl font-semibold text-sky-700">{previewStats.lines}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-sm text-slate-500">{t("admin_preview_chars", { count: previewStats.chars })}</p>
                    <p className="mt-2 text-2xl font-semibold text-sky-700">{previewStats.chars}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-sm text-slate-500">{t("admin_preview_words", { count: previewStats.words })}</p>
                    <p className="mt-2 text-2xl font-semibold text-sky-700">{previewStats.words}</p>
                  </div>
                </div>
              ) : null}
              {previewStats ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-sm uppercase tracking-[0.2em] text-slate-500">{t("admin_preview_excerpt")}</p>
                  <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{previewStats.excerpt}</p>
                </div>
              ) : null}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <pre className="max-h-[30rem] overflow-auto whitespace-pre-wrap text-sm text-slate-700">{previewDocument.content}</pre>
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <EmptyState title={t("admin_preview_title")} description={t("admin_preview_empty")} />
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <div className="panel">
          <p className="eyebrow">{t("admin_group_profile_title")}</p>
          <p className="mt-3 text-sm text-slate-600">{t("admin_group_profile_desc")}</p>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {visualCards.map((card) => (
              <div
                key={card.key}
                className="overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-white via-slate-50 to-sky-50 p-5"
              >
                <p className="text-xs uppercase tracking-[0.24em] text-slate-500">{card.label}</p>
                <div className="mt-4 flex items-end justify-between gap-4">
                  <p className={`text-4xl font-semibold ${card.tone}`}>{card.value}</p>
                  <div className="rounded-2xl bg-white px-3 py-2 text-xs text-slate-500">{card.description}</div>
                </div>
                <div className="mt-4 h-3 rounded-full bg-white/90">
                  <div className={`h-3 rounded-full ${card.barClass}`} style={{ width: `${Math.max(card.percent, 8)}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-6 grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
            <div className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
              <p className="text-xs uppercase tracking-[0.24em] text-slate-500">群体分层雷达</p>
              <div className="mt-5 flex items-center justify-center">
                <div className="relative flex h-48 w-48 items-center justify-center rounded-full border border-slate-200 bg-white">
                  <div
                    className="absolute inset-4 rounded-full border-[14px] border-sky-200"
                    style={{
                      borderTopColor: "#0ea5e9",
                      borderRightColor: "#22c55e",
                      borderBottomColor: "#6366f1",
                      borderLeftColor: "#e2e8f0",
                    }}
                  />
                  <div className="text-center">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">主层级</p>
                    <p className="mt-2 text-2xl font-semibold text-slate-900">{dominantFoundationLabel}</p>
                    <p className="mt-2 text-sm text-slate-500">
                      {totalFoundationCount > 0
                        ? `${Math.round((dominantFoundationEntry[1] / totalFoundationCount) * 100)}% 占比`
                        : "暂无数据"}
                    </p>
                  </div>
                </div>
              </div>
              <div className="mt-5 grid gap-2">
                <div className="flex items-center justify-between rounded-2xl bg-white px-4 py-3 text-sm text-slate-700">
                  <span>{t("admin_course_active")}</span>
                  <span>{activeCourseName || t("course_default_name")}</span>
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-white px-4 py-3 text-sm text-slate-700">
                  <span>课程覆盖率</span>
                  <span>{courseCoverageRate}%</span>
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-white px-4 py-3 text-sm text-slate-700">
                  <span>待关注画像</span>
                  <span>{cohortRiskCount}</span>
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
              <p className="text-xs uppercase tracking-[0.24em] text-slate-500">{t("admin_course_foundation")}</p>
              <div className="mt-5 space-y-4">
                {([
                  { key: "beginner", color: "bg-sky-500", light: "bg-sky-100" },
                  { key: "intermediate", color: "bg-emerald-500", light: "bg-emerald-100" },
                  { key: "advanced", color: "bg-indigo-500", light: "bg-indigo-100" },
                ] as const).map((level) => {
                  const count = cohortStats.foundation[level.key];
                  const ratio = cohortStats.total > 0 ? Math.round((count / cohortStats.total) * 100) : 0;
                  return (
                    <div key={level.key} className="rounded-2xl bg-white p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className={`h-3 w-3 rounded-full ${level.color}`} />
                          <span className="text-sm font-medium text-slate-900">{t(`level_${level.key}`)}</span>
                        </div>
                        <span className="text-sm text-slate-500">
                          {count} 人 · {ratio}%
                        </span>
                      </div>
                      <div className={`mt-3 h-3 rounded-full ${level.light}`}>
                        <div className={`h-3 rounded-full ${level.color}`} style={{ width: `${Math.max(ratio, count > 0 ? 8 : 0)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="panel">
          <p className="eyebrow">{t("admin_course_overview_title")}</p>
          <p className="mt-3 text-sm text-slate-600">{t("admin_course_overview_desc")}</p>
          <div className="mt-5 space-y-4">
            {courseOverview.length > 0 ? (
              courseOverview.map((item) => (
                <div
                  key={item.course.id}
                  className={`rounded-2xl border p-4 ${
                    activeCourseId === item.course.id ? "border-sky-200 bg-sky-50" : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-lg font-medium text-slate-900">{item.course.name}</h3>
                      <p className="mt-2 text-sm text-slate-600">{item.course.description || "-"}</p>
                    </div>
                    {activeCourseId === item.course.id ? (
                      <span className="rounded-full bg-white px-3 py-1 text-xs text-sky-700">{t("admin_course_active")}</span>
                    ) : null}
                  </div>
                  <div className="mt-4 grid gap-3 md:grid-cols-4">
                    <div className="rounded-2xl bg-white p-3 text-sm text-slate-700">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t("admin_stat_documents")}</p>
                      <p className="mt-2 text-lg font-semibold text-slate-900">{item.documents}</p>
                    </div>
                    <div className="rounded-2xl bg-white p-3 text-sm text-slate-700">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t("admin_course_profiles")}</p>
                      <p className="mt-2 text-lg font-semibold text-slate-900">{item.profiles}</p>
                    </div>
                    <div className="rounded-2xl bg-white p-3 text-sm text-slate-700">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t("admin_course_hours")}</p>
                      <p className="mt-2 text-lg font-semibold text-slate-900">{item.avgWeeklyHours}</p>
                    </div>
                    <div className="rounded-2xl bg-white p-3 text-sm text-slate-700">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t("admin_stat_chapters")}</p>
                      <p className="mt-2 text-lg font-semibold text-slate-900">{item.chapters}</p>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-3 md:grid-cols-3">
                    <div className="rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t("admin_stat_verified")}</p>
                      <p className="mt-2 text-lg font-semibold text-emerald-700">
                        {item.documents > 0 ? `${Math.round((item.verified / item.documents) * 100)}%` : "0%"}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t("admin_course_foundation")}</p>
                      <p className="mt-2 text-lg font-semibold text-slate-900">{dominantFoundationLabel}</p>
                    </div>
                    <div className="rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">答辩状态</p>
                      <p className="mt-2 text-lg font-semibold text-sky-700">
                        {item.documents >= 3 && item.profiles >= 1 ? "可演示" : "待补齐"}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t("admin_course_foundation")}</p>
                    <p className="mt-2">
                      {t("level_beginner")} {item.foundationMix.beginner} / {t("level_intermediate")} {item.foundationMix.intermediate} / {t("level_advanced")} {item.foundationMix.advanced}
                    </p>
                    <p className="mt-2 text-slate-500">
                      {t("admin_stat_verified")}: {item.verified}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <EmptyState title={t("admin_course_overview_title")} description={t("admin_no_documents")} />
            )}
          </div>
        </div>
      </div>

      <div className="panel">
        <p className="eyebrow">固定评测集看板</p>
        <div className="mt-4 grid gap-4 md:grid-cols-5">
          {fixedEval ? (
            [
              { label: "命中率", value: `${fixedEval.hit_rate}%` },
              { label: "引用正确率", value: `${fixedEval.citation_rate}%` },
              { label: "正确拒答率", value: `${fixedEval.correct_reject_rate}%` },
              { label: "整体通过率", value: `${fixedEvalPassRate}%` },
              { label: "题目数", value: String(fixedEval.total_questions) },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm text-slate-500">{item.label}</p>
                <p className="mt-2 text-2xl font-semibold text-slate-900">{item.value}</p>
              </div>
            ))
          ) : (
            <div className="md:col-span-5">
              <EmptyState
                title="固定评测集看板"
                description="先运行固定评测脚本生成结果。"
              />
            </div>
          )}
        </div>
        {fixedEval ? (
          <div className="mt-5 grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-2xl bg-white px-3 py-3 text-sm text-slate-700">
                  评测时间: {fixedEvalGeneratedAt}
                </div>
                <div className="rounded-2xl bg-white px-3 py-3 text-sm text-slate-700">
                  知识库文档数: {fixedEval.knowledge_document_count ?? 0}
                </div>
                <div className="rounded-2xl bg-white px-3 py-3 text-sm text-slate-700">
                  知识块数量: {fixedEval.knowledge_chunk_count ?? 0}
                </div>
              </div>
              <p className="mt-4 text-sm font-medium text-slate-900">待优先修复</p>
              <div className="mt-3 space-y-2">
                {fixedEvalFailedRejects.length > 0 ? (
                  fixedEvalFailedRejects.map((item) => (
                    <div key={item.id} className="rounded-2xl bg-white px-3 py-3 text-sm text-rose-700">
                      {item.id} · {localizeEnglishText(item.review_status)} · {localizeEnglishText(item.result)}
                    </div>
                  ))
                ) : (
                  <div className="rounded-2xl bg-white px-3 py-3 text-sm text-emerald-700">
                    当前固定评测无拒答漏放题。
                  </div>
                )}
              </div>
            </div>
            <div className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
              <p className="text-sm font-medium text-slate-900">逐题结果</p>
              <div className="mt-3 space-y-2">
                {fixedEval.items.slice(0, 6).map((item) => (
                  <div key={item.id} className="rounded-2xl bg-white px-3 py-3 text-sm text-slate-700">
                    {item.id} · {localizeEnglishText(item.expected_mode)} · {localizeEnglishText(item.review_status)} · {item.confidence}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
