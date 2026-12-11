import { useEffect, useMemo, useState } from "react";

import { useActiveProfile } from "../activeProfile";
import { api } from "../api";
import type { AssessmentAnswer, AssessmentBatch, AssessmentCorrection } from "../types";

type QuestionItem = {
  id?: number;
  question_id?: number | null;
  knowledge_point?: string;
  difficulty?: string;
  question_type?: string;
  prompt?: string;
  standard_answer?: string;
  rubric?: string;
};

type FeedbackModalState = {
  batchId: number;
  score: number;
  answers: AssessmentAnswer[];
};

type UnansweredModalState = {
  count: number;
  questionNumber: number;
};

const batchTypeLabels: Record<string, string> = {
  diagnostic: "诊断测",
  stage: "阶段测",
  delayed: "延迟测",
  transfer: "迁移测",
};

const batchStatusLabels: Record<string, string> = {
  generated: "待考试",
  in_progress: "进行中",
  completed: "已完成",
};

function localizeDifficulty(difficulty?: string) {
  const normalized = String(difficulty ?? "").toLowerCase();
  if (normalized.includes("easy") || normalized.includes("基础")) return "基础";
  if (normalized.includes("medium") || normalized.includes("中等")) return "中等";
  if (normalized.includes("hard") || normalized.includes("困难")) return "困难";
  return difficulty || "未标注";
}

function parseQuestions(batch: AssessmentBatch | null): QuestionItem[] {
  if (!batch) return [];
  try {
    const parsed = JSON.parse(batch.question_set_json || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function formatSeconds(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const rest = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${rest}`;
}

function getQuestionId(question: QuestionItem, index: number) {
  return Number(question.id ?? index + 1);
}

function getBankQuestionId(question: QuestionItem) {
  return typeof question.question_id === "number" ? question.question_id : null;
}

function isObjectiveQuestion(question: QuestionItem | null) {
  return ["single_choice", "multiple_choice", "true_false", "objective"].includes(String(question?.question_type ?? ""));
}

function parseObjectiveOptions(prompt?: string) {
  const raw = String(prompt ?? "");
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const options = lines
    .map((line) => {
      const match = line.match(/^([A-D]|正确|错误)[.、．]\s*(.+)$/i);
      return match ? { key: match[1].toUpperCase(), text: match[2] } : null;
    })
    .filter((item): item is { key: string; text: string } => item != null);
  const stem = options.length > 0 ? lines.filter((line) => !/^([A-D]|正确|错误)[.、．]\s*/i.test(line)).join("\n") : raw;
  return { stem: stem || raw, options };
}

export function AssessmentCenterPage() {
  const { activeProfileId } = useActiveProfile();
  const [batches, setBatches] = useState<AssessmentBatch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submittedAnswers, setSubmittedAnswers] = useState<Record<number, AssessmentAnswer[]>>({});
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [examStarted, setExamStarted] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [corrections, setCorrections] = useState<AssessmentCorrection[]>([]);
  const [correctionDrafts, setCorrectionDrafts] = useState<Record<number, string>>({});
  const [reviewFilter, setReviewFilter] = useState<"all" | "uncorrected" | "corrected">("all");
  const [activeWrongAnswerId, setActiveWrongAnswerId] = useState<number | null>(null);
  const [feedbackModal, setFeedbackModal] = useState<FeedbackModalState | null>(null);
  const [unansweredModal, setUnansweredModal] = useState<UnansweredModalState | null>(null);

  const selectedBatch = useMemo(
    () => batches.find((item) => item.id === selectedBatchId) ?? batches.find((item) => item.status !== "completed") ?? batches[0] ?? null,
    [batches, selectedBatchId]
  );
  const questions = parseQuestions(selectedBatch);
  const currentQuestion = questions[activeQuestionIndex] ?? null;
  const answeredCount = questions.filter((question, index) => {
    const questionId = Number(question.id ?? index + 1);
    return (answers[questionId] ?? "").trim().length > 0;
  }).length;
  const progress = questions.length ? Math.round((answeredCount / questions.length) * 100) : 0;
  const currentQuestionId = currentQuestion ? getQuestionId(currentQuestion, activeQuestionIndex) : null;
  const wrongAnswers = useMemo(
    () =>
      Object.values(submittedAnswers)
        .flat()
        .filter((answer) => answer.score < 80)
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
    [submittedAnswers]
  );
  const correctedAnswerIds = useMemo(() => new Set(corrections.map((item) => item.answer_id)), [corrections]);
  const filteredWrongAnswers = useMemo(() => {
    if (reviewFilter === "uncorrected") return wrongAnswers.filter((answer) => !correctedAnswerIds.has(answer.id));
    if (reviewFilter === "corrected") return wrongAnswers.filter((answer) => correctedAnswerIds.has(answer.id));
    return wrongAnswers;
  }, [correctedAnswerIds, reviewFilter, wrongAnswers]);
  const activeWrongAnswer = filteredWrongAnswers.find((answer) => answer.id === activeWrongAnswerId) ?? filteredWrongAnswers[0] ?? null;
  const selectedBatchAnswers = selectedBatch ? submittedAnswers[selectedBatch.id] ?? [] : [];
  const batchAverageScore = selectedBatchAnswers.length
    ? Math.round(selectedBatchAnswers.reduce((sum, answer) => sum + answer.score, 0) / selectedBatchAnswers.length)
    : selectedBatch?.score ?? null;
  const batchWeakPoints = Array.from(
    new Set(selectedBatchAnswers.filter((answer) => answer.score < 80).map((answer) => answer.knowledge_point).filter(Boolean))
  ).slice(0, 4);
  const correctionRate = wrongAnswers.length ? Math.round((correctedAnswerIds.size / wrongAnswers.length) * 100) : 0;

  useEffect(() => {
    if (activeProfileId == null) return;
    void loadBatches();
    void api.listAssessmentCorrections(activeProfileId).then(setCorrections).catch(() => setCorrections([]));
  }, [activeProfileId]);

  useEffect(() => {
    if (!examStarted || selectedBatch?.status === "completed") return;
    const timer = window.setInterval(() => setElapsedSeconds((current) => current + 1), 1000);
    return () => window.clearInterval(timer);
  }, [examStarted, selectedBatch?.status]);

  useEffect(() => {
    if (!selectedBatch) return;
    setActiveQuestionIndex(0);
    setElapsedSeconds(0);
    setExamStarted(false);
    void loadAnswersForBatch(selectedBatch.id);
  }, [selectedBatch?.id]);

  useEffect(() => {
    setActiveWrongAnswerId((current) => current ?? filteredWrongAnswers[0]?.id ?? null);
  }, [filteredWrongAnswers]);

  async function loadBatches() {
    if (activeProfileId == null) return;
    const data = await api.listAssessmentBatches(activeProfileId);
    setBatches(data);
    setSelectedBatchId((current) => current ?? data[0]?.id ?? null);
    await Promise.all(data.slice(0, 8).map((batch) => loadAnswersForBatch(batch.id)));
  }

  async function loadAnswersForBatch(batchId: number) {
    try {
      const data = await api.listAssessmentAnswers(batchId);
      setSubmittedAnswers((current) => ({ ...current, [batchId]: data }));
    } catch {
      setSubmittedAnswers((current) => ({ ...current, [batchId]: [] }));
    }
  }

  async function handleCreateBatch(batchType: "diagnostic" | "stage" | "delayed" | "transfer") {
    if (activeProfileId == null) return;
    setLoading(true);
    try {
      const created = await api.createAssessmentBatch({
        profile_id: activeProfileId,
        batch_type: batchType,
        stage: 1,
        question_count: 5,
      });
      setBatches((current) => [created, ...current]);
      setSelectedBatchId(created.id);
      setAnswers({});
      setMessage("测评批次已生成，点击“开始考试”后进入完整答题流程。");
    } finally {
      setLoading(false);
    }
  }

  function handleStartExam() {
    if (!selectedBatch) return;
    setExamStarted(true);
    setElapsedSeconds(0);
    setMessage("考试已开始，系统会记录答题用时；离开前请先交卷。");
  }

  function handlePracticeWrongAnswer(answer: AssessmentAnswer) {
    const batch = batches.find((item) => item.id === answer.batch_id);
    if (batch) {
      setSelectedBatchId(batch.id);
    }
    const targetIndex = parseQuestions(batch ?? selectedBatch).findIndex((question, index) => {
      return getBankQuestionId(question) === Number(answer.question_id ?? -1) || getQuestionId(question, index) === Number(answer.question_id ?? -1);
    });
    setActiveQuestionIndex(Math.max(0, targetIndex));
    setExamStarted(true);
    setAnswers((current) => ({
      ...current,
      [Number(answer.question_id ?? targetIndex + 1)]: "",
    }));
    setMessage("已进入错题再练模式，请重新作答并完成订正。");
  }

  async function handleSubmit() {
    if (!selectedBatch || questions.length === 0) return;
    const firstUnansweredIndex = questions.findIndex((question, index) => {
      const questionId = getQuestionId(question, index);
      return (answers[questionId] ?? "").trim().length === 0;
    });
    if (firstUnansweredIndex >= 0) {
      const unanswered = questions.length - answeredCount;
      setActiveQuestionIndex(firstUnansweredIndex);
      setUnansweredModal({ count: unanswered, questionNumber: firstUnansweredIndex + 1 });
      setMessage(`还有 ${unanswered} 道题未作答，已定位到第 ${firstUnansweredIndex + 1} 题。请全部完成后再交卷。`);
      return;
    }
    if (!window.confirm("确认交卷？提交后将生成自动评分、错因反馈和错题本记录。")) {
      return;
    }

    setLoading(true);
    try {
      const scoredAnswers: AssessmentAnswer[] = [];
      for (const [index, question] of questions.entries()) {
        const questionId = getQuestionId(question, index);
        const result = await api.submitAssessmentAnswer(selectedBatch.id, {
          question_id: getBankQuestionId(question),
          knowledge_point: String(question.knowledge_point ?? ""),
          difficulty: String(question.difficulty ?? ""),
          answer_text: answers[questionId] ?? "",
          duration_seconds: Math.max(1, Math.round(elapsedSeconds / Math.max(questions.length, 1))),
          hint_count: 0,
        });
        scoredAnswers.push(result);
      }
      const average = scoredAnswers.length
        ? Math.round(scoredAnswers.reduce((sum, answer) => sum + answer.score, 0) / scoredAnswers.length)
        : 0;
      const completed = await api.submitAssessmentBatch(selectedBatch.id, {
        score: average,
        evidence_summary: `测评中心完整考试提交，逐题自动评分 ${average} 分。`,
      });
      setBatches((current) => current.map((item) => (item.id === completed.id ? completed : item)));
      setSubmittedAnswers((current) => ({ ...current, [selectedBatch.id]: scoredAnswers }));
      setFeedbackModal({ batchId: selectedBatch.id, score: average, answers: scoredAnswers });
      setExamStarted(false);
      setMessage(`交卷完成：总分 ${average} 分，错题已自动进入错题本。`);
    } finally {
      setLoading(false);
    }
  }

  async function saveCorrection(answerId: number) {
    const text = (correctionDrafts[answerId] ?? "").trim();
    if (!text || activeProfileId == null) return;
    const saved = await api.createAssessmentCorrection({
      answer_id: answerId,
      correction_text: text,
      reflection_summary: "学生在错题本中完成二次订正。",
    });
    setCorrections((current) => [saved, ...current]);
    setCorrectionDrafts((current) => ({ ...current, [answerId]: "" }));
    setMessage("二次订正已保存到服务端错题本，教师端可查看。");
  }

  const statusItems = [
    ["当前批次", selectedBatch ? `#${selectedBatch.id} · ${batchTypeLabels[selectedBatch.batch_type] ?? selectedBatch.batch_type}` : "未选择"],
    ["状态", selectedBatch ? batchStatusLabels[selectedBatch.status] ?? selectedBatch.status : "未选择"],
    ["进度", `${answeredCount}/${questions.length} 题 · ${progress}%`],
    ["用时", formatSeconds(elapsedSeconds)],
    ["得分", batchAverageScore == null ? "未提交" : `${batchAverageScore} 分`],
  ];
  const feedbackWrongAnswers = feedbackModal?.answers.filter((answer) => answer.score < 80) ?? [];
  const feedbackWeakPoints = Array.from(
    new Set(feedbackWrongAnswers.map((answer) => answer.knowledge_point).filter(Boolean))
  ).slice(0, 6);

  const questionNavigator = (
    <div className="rounded-[1.5rem] border border-slate-100 bg-slate-50/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">题号卡</p>
          <p className="mt-1 text-xs text-slate-500">
            绿色表示已答，红色表示错题，深绿色为当前题。
          </p>
        </div>
        <div className="text-right text-xs text-slate-500">
          <p>用时 {formatSeconds(elapsedSeconds)}</p>
          <p className="mt-1 font-semibold text-emerald-700">{progress}%</p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-5 gap-2 sm:grid-cols-8 md:grid-cols-10">
        {questions.map((question, index) => {
          const questionId = getQuestionId(question, index);
          const answered = (answers[questionId] ?? "").trim().length > 0;
          const bankQuestionId = getBankQuestionId(question);
          const submitted = selectedBatchAnswers.some((answer) => answer.question_id === bankQuestionId || answer.question_id === questionId);
          const wrong = selectedBatchAnswers.some((answer) => (answer.question_id === bankQuestionId || answer.question_id === questionId) && answer.score < 80);
          return (
            <button
              className={`rounded-xl px-3 py-2 text-sm transition ${
                activeQuestionIndex === index
                  ? "bg-emerald-600 text-white"
                  : wrong
                    ? "bg-rose-50 text-rose-600"
                    : submitted || answered
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-white text-slate-500 hover:bg-slate-100"
              }`}
              key={`${questionId}-${index}`}
              onClick={() => setActiveQuestionIndex(index)}
              type="button"
            >
              {index + 1}
            </button>
          );
        })}
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-white">
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );

  return (
    <section className="space-y-6">
      <div className="rounded-[2rem] border border-emerald-100 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <p className="text-sm tracking-[0.25em] text-emerald-700">测评中心</p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-900">考试工作台 + 智能错题本</h1>
            <p className="mt-3 max-w-4xl text-sm leading-7 text-slate-600">
              参考成熟在线考试系统的“批次管理、题号卡、计时交卷、逐题反馈、错题归档、二次订正、错题再练”流程，形成学生端闭环测评体验。
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {(["diagnostic", "stage", "delayed", "transfer"] as const).map((type) => (
              <button
                className="rounded-full bg-emerald-600 px-4 py-2 text-sm text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                disabled={loading}
                key={type}
                onClick={() => void handleCreateBatch(type)}
                type="button"
              >
                新建{batchTypeLabels[type]}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 grid gap-3 md:grid-cols-5">
          {statusItems.map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-emerald-50/70 px-4 py-3">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="mt-1 text-base font-semibold text-emerald-700">{value}</p>
            </div>
          ))}
        </div>
      </div>

      {message ? <div className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-800">{message}</div> : null}

      <div className="grid gap-6 xl:grid-cols-[0.42fr_1fr]">
        <aside>
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-900">测评批次</h2>
              <span className="text-xs text-slate-500">共 {batches.length} 个</span>
            </div>
            <div className="mt-4 max-h-[26rem] space-y-3 overflow-y-auto pr-1">
              {batches.map((batch) => (
                <button
                  className={`w-full rounded-[1.25rem] border p-4 text-left text-sm transition ${
                    selectedBatch?.id === batch.id
                      ? "border-emerald-300 bg-emerald-50 shadow-sm"
                      : "border-slate-200 bg-slate-50 hover:border-emerald-200"
                  }`}
                  key={batch.id}
                  onClick={() => setSelectedBatchId(batch.id)}
                  type="button"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-medium text-slate-900">#{batch.id} · {batchTypeLabels[batch.batch_type] ?? batch.batch_type}</p>
                    <span className="rounded-full bg-white px-2.5 py-1 text-xs text-emerald-700">
                      {batchStatusLabels[batch.status] ?? batch.status}
                    </span>
                  </div>
                  <p className="mt-2 text-slate-500">
                    第 {batch.stage} 阶段 · 得分 {batch.score ?? "未提交"} · {new Date(batch.created_at).toLocaleDateString("zh-CN")}
                  </p>
                </button>
              ))}
              {batches.length === 0 ? <p className="text-sm text-slate-500">暂无测评批次，请先新建测评。</p> : null}
            </div>
          </div>
        </aside>

        <div className="space-y-6">
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">当前试卷</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {selectedBatch
                    ? `当前批次：#${selectedBatch.id} · ${batchTypeLabels[selectedBatch.batch_type] ?? selectedBatch.batch_type} · ${batchStatusLabels[selectedBatch.status] ?? selectedBatch.status}`
                    : "当前批次：未选择"}
                </p>
              </div>
              <div className="flex gap-3">
                <button className="rounded-full border border-emerald-200 px-4 py-2 text-sm text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-60" disabled={!selectedBatch || selectedBatch.status === "completed"} onClick={handleStartExam} type="button">
                  {examStarted ? "考试进行中" : "开始考试"}
                </button>
              </div>
            </div>

            <div className="mt-5">
              {questionNavigator}
            </div>

            {currentQuestion ? (
              <div className="mt-6 rounded-[1.5rem] bg-slate-50 p-5">
                {(() => {
                  const objective = isObjectiveQuestion(currentQuestion);
                  const parsedOptions = parseObjectiveOptions(currentQuestion.prompt);
                  return (
                    <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900">
                      {activeQuestionIndex + 1}. {parsedOptions.stem || "题干缺失"}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2 text-xs">
                      <span className="rounded-full bg-white px-2.5 py-1 text-slate-600">
                        知识点：{String(currentQuestion.knowledge_point ?? "未标注")}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-1 text-slate-600">
                        难度：{localizeDifficulty(currentQuestion.difficulty)}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-1 text-slate-600">
                        题型：{objective ? "客观题" : "简答题"}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-1 text-slate-600">
                        题库ID：{getBankQuestionId(currentQuestion) ?? "规则生成"}
                      </span>
                    </div>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                    {(answers[currentQuestionId ?? activeQuestionIndex + 1] ?? "").trim() ? "已暂存" : "未作答"}
                  </span>
                </div>
                {objective && parsedOptions.options.length > 0 ? (
                  <div className="mt-4 grid gap-3">
                    {parsedOptions.options.map((option) => {
                      const questionId = currentQuestionId ?? activeQuestionIndex + 1;
                      const selected = (answers[questionId] ?? "") === option.key;
                      return (
                        <button
                          key={option.key}
                          className={`rounded-2xl border px-4 py-3 text-left text-sm transition ${
                            selected
                              ? "border-emerald-400 bg-emerald-50 text-emerald-800"
                              : "border-slate-200 bg-white text-slate-700 hover:border-emerald-200"
                          }`}
                          disabled={selectedBatch?.status === "completed"}
                          onClick={() => {
                            if (!examStarted) {
                              setExamStarted(true);
                              setMessage("已自动开始考试，选择题答案已暂存。");
                            }
                            setAnswers((current) => ({ ...current, [questionId]: option.key }));
                          }}
                          type="button"
                        >
                          <span className="mr-2 font-semibold">{option.key}.</span>
                          {option.text}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <textarea
                    className="mt-4 min-h-52 w-full rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm leading-7 outline-none focus:ring-2 focus:ring-emerald-500/30"
                    disabled={!examStarted || selectedBatch?.status === "completed"}
                    onChange={(event) => {
                      const questionId = currentQuestionId ?? activeQuestionIndex + 1;
                      setAnswers((current) => ({ ...current, [questionId]: event.target.value }));
                    }}
                    placeholder={examStarted ? "在这里作答，答案会自动暂存在当前页面。" : "请先点击“开始考试”。"}
                    value={answers[currentQuestionId ?? activeQuestionIndex + 1] ?? ""}
                  />
                )}
                    </>
                  );
                })()}
                <div className="mt-4 flex flex-wrap justify-between gap-3">
                  <button className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-600" disabled={activeQuestionIndex === 0} onClick={() => setActiveQuestionIndex((current) => Math.max(0, current - 1))} type="button">
                    上一题
                  </button>
                  <div className="flex flex-wrap gap-3">
                    <button className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-600" disabled={activeQuestionIndex >= questions.length - 1} onClick={() => setActiveQuestionIndex((current) => Math.min(questions.length - 1, current + 1))} type="button">
                      下一题
                    </button>
                    <button className="rounded-full bg-emerald-600 px-5 py-2 text-sm text-white disabled:opacity-60" disabled={!selectedBatch || !examStarted || loading} onClick={() => void handleSubmit()} type="button">
                      确认交卷
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-6 rounded-[1.5rem] bg-slate-50 p-5 text-sm text-slate-500">请选择或新建一个测评批次。</p>
            )}
          </div>

        </div>
      </div>

      <div className="rounded-[2rem] border border-rose-100 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm tracking-[0.25em] text-rose-600">错题本</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">错因复盘、二次订正与再练</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "uncorrected", "corrected"] as const).map((filter) => (
              <button
                key={filter}
                className={`rounded-full px-3 py-1.5 text-sm transition ${
                  reviewFilter === filter ? "bg-rose-500 text-white" : "bg-rose-50 text-rose-700 hover:bg-rose-100"
                }`}
                onClick={() => setReviewFilter(filter)}
                type="button"
              >
                {filter === "all" ? "全部错题" : filter === "uncorrected" ? "待订正" : "已订正"}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-5 grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
          <div className="space-y-3">
            <div className="rounded-[1.5rem] bg-rose-50 p-4 text-sm text-rose-700">
              共 {wrongAnswers.length} 道错题 · 已订正 {correctedAnswerIds.size} 道 · 订正率 {correctionRate}%
            </div>
            {filteredWrongAnswers.map((answer) => {
              const corrected = correctedAnswerIds.has(answer.id);
              return (
                <button
                  key={answer.id}
                  className={`w-full rounded-[1.25rem] border p-4 text-left text-sm transition ${
                    activeWrongAnswer?.id === answer.id
                      ? "border-rose-200 bg-rose-50"
                      : "border-slate-200 bg-slate-50 hover:border-rose-200"
                  }`}
                  onClick={() => setActiveWrongAnswerId(answer.id)}
                  type="button"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-medium text-slate-900">{answer.knowledge_point || "未标注知识点"}</p>
                    <span className="text-rose-600">{answer.score} 分</span>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    {localizeDifficulty(answer.difficulty)} · {answer.mistake_tag || "待归因"} · {corrected ? "已订正" : "待订正"}
                  </p>
                </button>
              );
            })}
            {filteredWrongAnswers.length === 0 ? (
              <p className="rounded-[1.5rem] bg-slate-50 p-5 text-sm text-slate-500">
                当前筛选条件下暂无错题。
              </p>
            ) : null}
          </div>

          {activeWrongAnswer ? (
            <div className="rounded-[1.5rem] bg-slate-50 p-5 text-sm">
              {(() => {
                const savedCorrections = corrections.filter((item) => item.answer_id === activeWrongAnswer.id);
                return (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-lg font-semibold text-slate-900">
                          {activeWrongAnswer.knowledge_point || "未标注知识点"}
                        </p>
                        <p className="mt-1 text-slate-500">
                          难度：{localizeDifficulty(activeWrongAnswer.difficulty)} · 得分：{activeWrongAnswer.score} 分
                        </p>
                      </div>
                      <button
                        className="rounded-full border border-rose-200 bg-white px-4 py-2 text-sm text-rose-600 transition hover:bg-rose-50"
                        onClick={() => handlePracticeWrongAnswer(activeWrongAnswer)}
                        type="button"
                      >
                        再练一次
                      </button>
                    </div>
                    <div className="mt-4 space-y-3">
                      <div className="rounded-xl bg-white p-4">
                        <p className="text-xs font-medium text-slate-400">原答案</p>
                        <p className="mt-2 whitespace-pre-wrap text-slate-700">{activeWrongAnswer.answer_text || "未作答"}</p>
                      </div>
                      <div className="rounded-xl bg-white p-4">
                        <p className="text-xs font-medium text-slate-400">错因与解析</p>
                        <p className="mt-2 text-slate-700">
                          错因：{activeWrongAnswer.mistake_tag || "论证不完整"}
                        </p>
                        <p className="mt-1 text-slate-600">
                          解析：{activeWrongAnswer.rubric_feedback || "请对照量规补齐关键步骤，并用自己的话复述解题思路。"}
                        </p>
                      </div>
                    </div>
                    <textarea
                      className="mt-4 min-h-24 w-full rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm leading-7 outline-none focus:ring-2 focus:ring-rose-500/20"
                      onChange={(event) => setCorrectionDrafts((current) => ({ ...current, [activeWrongAnswer.id]: event.target.value }))}
                      placeholder="写下二次订正：我错在哪里？正确思路是什么？下次如何避免？"
                      value={correctionDrafts[activeWrongAnswer.id] ?? ""}
                    />
                    <button className="mt-3 rounded-full bg-rose-500 px-4 py-2 text-sm text-white transition hover:bg-rose-600" onClick={() => void saveCorrection(activeWrongAnswer.id)} type="button">
                      保存订正
                    </button>
                    {savedCorrections.length > 0 ? (
                      <div className="mt-4 space-y-2">
                        <p className="text-sm font-medium text-slate-800">订正记录</p>
                        {savedCorrections.map((item) => (
                          <div key={item.id} className="rounded-xl bg-white p-3 text-slate-600">
                            <p className="whitespace-pre-wrap">{item.correction_text}</p>
                            <p className="mt-1 text-xs text-slate-400">{new Date(item.created_at).toLocaleString("zh-CN", { hour12: false })}</p>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </>
                );
              })()}
            </div>
          ) : (
            <p className="rounded-[1.5rem] bg-slate-50 p-5 text-sm text-slate-500">
              暂无错题。完成一次测评后，低于 80 分的题目会自动进入错题本。
            </p>
          )}
        </div>
      </div>

      {unansweredModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
          <div className="w-full max-w-md rounded-[2rem] border border-amber-100 bg-white p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-2xl">
              !
            </div>
            <h2 className="mt-4 text-xl font-semibold text-slate-900">还有题目未作答</h2>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              当前还有 <span className="font-semibold text-amber-700">{unansweredModal.count}</span> 道题未完成，
              已自动定位到第 <span className="font-semibold text-emerald-700">{unansweredModal.questionNumber}</span> 题。
              请全部作答后再交卷。
            </p>
            <button
              className="mt-5 rounded-full bg-emerald-600 px-6 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-700"
              onClick={() => setUnansweredModal(null)}
              type="button"
            >
              我知道了
            </button>
          </div>
        </div>
      ) : null}

      {feedbackModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
          <div className="max-h-[calc(100vh-2rem)] w-full max-w-4xl overflow-y-auto rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-sm tracking-[0.22em] text-emerald-700">交卷反馈</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900">本次成绩与逐题反馈</h2>
                <p className="mt-2 text-sm text-slate-500">
                  系统已完成自动评分，低于 80 分的题目已自动加入错题本。
                </p>
              </div>
              <span className="rounded-full bg-emerald-50 px-4 py-2 text-lg font-semibold text-emerald-700">
                总分 {feedbackModal.score} 分
              </span>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <span className="rounded-full bg-rose-50 px-3 py-1 text-xs text-rose-700">
                自动加入错题本 {feedbackWrongAnswers.length} 题
              </span>
              {feedbackWeakPoints.map((point) => (
                <span key={point} className="rounded-full bg-rose-50 px-3 py-1 text-xs text-rose-600">
                  薄弱点：{point}
                </span>
              ))}
            </div>

            <div className="mt-5 max-h-[52vh] space-y-3 overflow-y-auto pr-1">
              {feedbackModal.answers.map((answer, index) => (
                <button
                  key={answer.id}
                  className={`block w-full rounded-[1.25rem] p-4 text-left text-sm transition ${
                    answer.score >= 80 ? "bg-emerald-50 hover:bg-emerald-100/70" : "bg-slate-50 hover:bg-rose-50/70"
                  }`}
                  onClick={() => {
                    if (answer.score < 80) {
                      setReviewFilter("all");
                      setActiveWrongAnswerId(answer.id);
                    }
                  }}
                  type="button"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium text-slate-900">第 {index + 1} 题 · {answer.knowledge_point || "未标注知识点"}</span>
                    <span className={answer.score >= 80 ? "text-emerald-700" : "text-rose-600"}>{answer.score} 分</span>
                  </div>
                  <p className="mt-2 text-slate-500">
                    错因：{answer.mistake_tag || "暂无明显错因"} · 反馈：{answer.rubric_feedback || "暂无反馈"}
                  </p>
                </button>
              ))}
            </div>

            <div className="sticky bottom-0 -mx-6 mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white/95 px-6 py-4 backdrop-blur">
              <p className="text-sm text-slate-500">
                确认后关闭本次交卷反馈，可在错题本继续二次订正与再练。
              </p>
              <button
                className="rounded-full bg-emerald-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-emerald-700"
                onClick={() => {
                  setFeedbackModal(null);
                  if (feedbackWrongAnswers[0]) {
                    setReviewFilter("all");
                    setActiveWrongAnswerId(feedbackWrongAnswers[0].id);
                  }
                }}
                type="button"
              >
                确认并查看错题本
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
