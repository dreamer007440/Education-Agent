import { useEffect, useMemo, useState } from "react";

import { MarkdownBody } from "./MarkdownBody";
import { trackLearningBehavior } from "../behaviorTracking";
import { setResourceProgress } from "../resourceProgress";
import type { LearningResource } from "../types";
import {
  ALL_QUESTION_TYPES,
  buildQuestionCountOptions,
  countQuestionsByType,
  evaluateQuestionAnswer,
  filterQuestions,
  parsePracticeContent,
  QUESTION_TYPE_LABELS,
  type PracticeQuestion,
  type QuestionType,
} from "../utils/practiceQuestionParser";

type PracticeQuizPanelProps = {
  resource: LearningResource;
  profileId: number | null | undefined;
  onCompleted?: (score: number) => void;
};

type Phase = "setup" | "reference" | "active" | "summary";

type QuestionResult = {
  questionId: number;
  userAnswer: string;
  score: number;
  feedback: string;
  explanation: string;
  isCorrect: boolean;
};

export function PracticeQuizPanel({ resource, profileId, onCompleted }: PracticeQuizPanelProps) {
  const parsed = useMemo(() => parsePracticeContent(resource.content), [resource.content]);
  const typeCounts = useMemo(() => countQuestionsByType(parsed.questions), [parsed.questions]);
  const availableTypes = useMemo(
    () => ALL_QUESTION_TYPES.filter((type) => typeCounts[type] > 0),
    [typeCounts]
  );

  const [phase, setPhase] = useState<Phase>("setup");
  const [selectedTypes, setSelectedTypes] = useState<QuestionType[]>(availableTypes);
  const [selectedCount, setSelectedCount] = useState(3);
  const [sessionQuestions, setSessionQuestions] = useState<PracticeQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [draftAnswer, setDraftAnswer] = useState("");
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [judgeAnswer, setJudgeAnswer] = useState<"正确" | "错误" | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [currentFeedback, setCurrentFeedback] = useState<QuestionResult | null>(null);
  const [results, setResults] = useState<QuestionResult[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary] = useState<{ score: number; message: string } | null>(null);
  const [referenceExpanded, setReferenceExpanded] = useState(true);

  const isQuiz = resource.resource_type === "quiz";
  const currentQuestion = sessionQuestions[currentIndex];
  const filteredPool = useMemo(
    () => filterQuestions(parsed.questions, selectedTypes, parsed.questions.length),
    [parsed.questions, selectedTypes]
  );
  const countOptions = useMemo(() => buildQuestionCountOptions(filteredPool.length), [filteredPool.length]);

  useEffect(() => {
    setPhase("setup");
    setSelectedTypes(availableTypes);
    setSelectedCount(Math.min(3, Math.max(parsed.questions.length, 1)));
    setSessionQuestions([]);
    setCurrentIndex(0);
    setDraftAnswer("");
    setSelectedOption(null);
    setJudgeAnswer(null);
    setShowFeedback(false);
    setCurrentFeedback(null);
    setResults([]);
    setSummary(null);
    setReferenceExpanded(true);
  }, [resource.id, availableTypes.join(",")]);

  useEffect(() => {
    if (selectedCount > filteredPool.length && filteredPool.length > 0) {
      setSelectedCount(filteredPool.length);
    }
  }, [filteredPool.length, selectedCount]);

  function resetSessionState() {
    setSessionQuestions([]);
    setCurrentIndex(0);
    setDraftAnswer("");
    setSelectedOption(null);
    setJudgeAnswer(null);
    setShowFeedback(false);
    setCurrentFeedback(null);
    setResults([]);
    setSummary(null);
    setReferenceExpanded(true);
  }

  function toggleType(type: QuestionType) {
    setSelectedTypes((current) => {
      if (current.includes(type)) {
        const next = current.filter((item) => item !== type);
        return next.length > 0 ? next : current;
      }
      return [...current, type];
    });
  }

  function proceedToReference() {
    if (filteredPool.length === 0) {
      return;
    }
    setPhase("reference");
  }

  function startSession() {
    const count = Math.min(Math.max(selectedCount, 1), filteredPool.length);
    setSessionQuestions(filteredPool.slice(0, count));
    setCurrentIndex(0);
    setDraftAnswer("");
    setSelectedOption(null);
    setJudgeAnswer(null);
    setShowFeedback(false);
    setCurrentFeedback(null);
    setResults([]);
    setSummary(null);
    setReferenceExpanded(false);
    setPhase("active");
  }

  function resetSession() {
    setPhase("setup");
    resetSessionState();
  }

  function evaluateCurrentAnswer(): QuestionResult | null {
    if (!currentQuestion) {
      return null;
    }
    const evaluation = evaluateQuestionAnswer(currentQuestion, {
      textAnswer: draftAnswer,
      selectedOption,
      judgeAnswer,
    });
    return {
      questionId: currentQuestion.id,
      userAnswer: evaluation.userAnswer,
      score: evaluation.score,
      feedback: evaluation.feedback,
      explanation: currentQuestion.explanation,
      isCorrect: evaluation.isCorrect,
    };
  }

  function handleSubmitAnswer() {
    const evaluation = evaluateCurrentAnswer();
    if (!evaluation) {
      return;
    }
    if (!evaluation.userAnswer && currentQuestion?.type !== "judge") {
      setCurrentFeedback({
        ...evaluation,
        feedback: "请先完成作答再提交。",
        isCorrect: false,
        score: 0,
      });
      setShowFeedback(true);
      return;
    }
    if (currentQuestion?.type === "judge" && !judgeAnswer) {
      setCurrentFeedback({
        ...evaluation,
        feedback: "请先选择“正确”或“错误”。",
        isCorrect: false,
        score: 0,
      });
      setShowFeedback(true);
      return;
    }
    setCurrentFeedback(evaluation);
    setShowFeedback(true);
  }

  function handleNextQuestion() {
    if (!currentQuestion || !currentFeedback) {
      return;
    }
    const nextResults = [
      ...results.filter((item) => item.questionId !== currentQuestion.id),
      currentFeedback,
    ];
    setResults(nextResults);

    if (currentIndex >= sessionQuestions.length - 1) {
      void finishSession(nextResults);
      return;
    }

    setCurrentIndex((value) => value + 1);
    setDraftAnswer("");
    setSelectedOption(null);
    setJudgeAnswer(null);
    setShowFeedback(false);
    setCurrentFeedback(null);
  }

  async function finishSession(finalResults: QuestionResult[]) {
    const averageScore =
      finalResults.length > 0
        ? Math.round(finalResults.reduce((sum, item) => sum + item.score, 0) / finalResults.length)
        : 0;

    if (profileId && finalResults.length > 0) {
      setSubmitting(true);
      const eventType = isQuiz ? "quiz_submit" : "practice_complete";
      setResourceProgress(profileId, resource.id, {
        status: "completed",
        completedAt: new Date().toISOString(),
        score: averageScore,
      });
      trackLearningBehavior({
        profileId,
        eventType,
        stage: resource.target_stage,
        score: averageScore,
        engagementLevel: averageScore >= 80 ? "high" : averageScore >= 60 ? "medium" : "low",
        note: `resource_complete:${resource.id}:${resource.resource_type}:${resource.title}:${finalResults.length}questions`,
        triggerAdjustment: eventType === "quiz_submit",
      });
      setSubmitting(false);
      onCompleted?.(averageScore);
    }

    setSummary({
      score: averageScore,
      message:
        averageScore >= 80
          ? "掌握不错，可以进入下一阶段或继续拓展练习。"
          : averageScore >= 60
            ? "基本掌握，建议针对错题再练一遍。"
            : "建议先回看知识点讲解，再重新完成本组练习。",
    });
    setPhase("summary");
  }

  function renderReferencePanel(collapsible = false) {
    if (!parsed.referenceDoc.trim()) {
      return null;
    }
    return (
      <div className="rounded-2xl border border-sky-100 bg-sky-50/70 p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs tracking-[0.12em] text-sky-700">知识点讲解</p>
          {collapsible ? (
            <button
              className="rounded-full border border-sky-200 bg-white px-3 py-1 text-xs text-sky-700"
              onClick={() => setReferenceExpanded((value) => !value)}
              type="button"
            >
              {referenceExpanded ? "收起参考" : "展开参考"}
            </button>
          ) : null}
        </div>
        {(!collapsible || referenceExpanded) && (
          <MarkdownBody className="mt-3 max-h-72 overflow-auto" content={parsed.referenceDoc} tone="paper" />
        )}
      </div>
    );
  }

  if (parsed.questions.length === 0) {
    return (
      <div className="rounded-2xl border border-amber-100 bg-amber-50/70 p-4 text-sm text-amber-900">
        当前练习内容暂时无法拆分为独立题目。请重新生成资源，或先阅读下方题目原文。
      </div>
    );
  }

  if (phase === "setup") {
    return (
      <div className="space-y-4">
        {renderReferencePanel()}
        <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/80 to-white p-5">
          <p className="text-xs tracking-[0.12em] text-emerald-700">{isQuiz ? "阶段测验" : "答题练习"}</p>
          <h4 className="mt-2 text-lg font-semibold text-slate-900">练习前设置试卷形式</h4>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            请选择题型和题量。系统会按你的设置组卷，并在提交后给出反馈与解析。
          </p>

          <div className="mt-4">
            <p className="text-xs font-medium text-slate-500">题型选择</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {ALL_QUESTION_TYPES.map((type) => {
                const count = typeCounts[type];
                const disabled = count === 0;
                const active = selectedTypes.includes(type);
                return (
                  <button
                    key={type}
                    className={`rounded-full px-4 py-2 text-sm transition ${
                      disabled
                        ? "cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400"
                        : active
                          ? "bg-emerald-600 text-white"
                          : "border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
                    }`}
                    disabled={disabled}
                    onClick={() => toggleType(type)}
                    type="button"
                  >
                    {QUESTION_TYPE_LABELS[type]} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4">
            <p className="text-xs font-medium text-slate-500">练习题数</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {countOptions.map((count) => (
                <button
                  key={count}
                  className={`rounded-full px-4 py-2 text-sm transition ${
                    selectedCount === count
                      ? "bg-emerald-600 text-white"
                      : "border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
                  }`}
                  disabled={count > filteredPool.length}
                  onClick={() => setSelectedCount(count)}
                  type="button"
                >
                  {count === filteredPool.length ? `全部 ${count} 题` : `${count} 题`}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-emerald-100 bg-white px-4 py-3 text-sm text-slate-600">
            <p>
              已选题型：{selectedTypes.map((type) => QUESTION_TYPE_LABELS[type]).join("、") || "无"}
            </p>
            <p className="mt-1">
              本次将练习 {Math.min(selectedCount, filteredPool.length)} / {filteredPool.length} 题
            </p>
          </div>

          <button
            className="mt-4 rounded-2xl bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!profileId || filteredPool.length === 0}
            onClick={proceedToReference}
            type="button"
          >
            下一步：查看参考文档
          </button>
        </div>
      </div>
    );
  }

  if (phase === "reference") {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-emerald-100 bg-white p-5">
          <p className="text-xs tracking-[0.12em] text-emerald-700">开始练习前</p>
          <h4 className="mt-2 text-lg font-semibold text-slate-900">请先阅读知识点讲解</h4>
          <p className="mt-2 text-sm text-slate-600">
            建议先理解以下参考内容，再开始作答。本次试卷包含{" "}
            {selectedTypes.map((type) => QUESTION_TYPE_LABELS[type]).join("、")}。
          </p>
        </div>
        {renderReferencePanel()}
        <div className="flex flex-wrap gap-2">
          <button
            className="rounded-2xl bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-500"
            onClick={startSession}
            type="button"
          >
            我已阅读，开始答题
          </button>
          <button
            className="rounded-2xl border border-slate-200 px-4 py-2 text-sm text-slate-600 transition hover:border-emerald-200 hover:text-emerald-700"
            onClick={() => setPhase("setup")}
            type="button"
          >
            返回设置
          </button>
        </div>
      </div>
    );
  }

  if (phase === "summary" && summary) {
    return (
      <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-5">
        <p className="text-xs tracking-[0.12em] text-emerald-700">练习结果</p>
        <h4 className="mt-2 text-2xl font-semibold text-slate-900">本次得分 {summary.score}%</h4>
        <p className="mt-2 text-sm text-slate-700">{summary.message}</p>

        <div className="mt-4 space-y-3">
          {results.map((item, index) => {
            const question = sessionQuestions.find((entry) => entry.id === item.questionId);
            return (
              <div key={item.questionId} className="rounded-xl border border-white bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs text-slate-500">第 {index + 1} 题</p>
                  {question ? (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                      {QUESTION_TYPE_LABELS[question.type]}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-sm font-medium text-slate-900 whitespace-pre-wrap">{question?.prompt ?? "-"}</p>
                <p className="mt-2 text-sm text-slate-600">你的回答：{item.userAnswer || "未作答"}</p>
                <p className={`mt-1 text-sm ${item.isCorrect ? "text-emerald-700" : "text-amber-700"}`}>{item.feedback}</p>
                {question?.referenceAnswer ? (
                  <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 whitespace-pre-wrap">
                    参考答案：{question.referenceAnswer}
                  </p>
                ) : null}
                {item.explanation || question?.explanation ? (
                  <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800 whitespace-pre-wrap">
                    解析：{item.explanation || question?.explanation}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>

        <button
          className="mt-4 rounded-2xl border border-emerald-200 bg-white px-4 py-2 text-sm text-emerald-700 transition hover:bg-emerald-50"
          onClick={resetSession}
          type="button"
        >
          重新练习
        </button>
      </div>
    );
  }

  if (!currentQuestion) {
    return null;
  }

  const progressPercent = Math.round(((currentIndex + (showFeedback ? 1 : 0)) / sessionQuestions.length) * 100);

  return (
    <div className="space-y-4">
      {renderReferencePanel(true)}
      <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs tracking-[0.12em] text-emerald-700">{isQuiz ? "阶段测验" : "答题练习"}</p>
            <p className="mt-1 text-sm text-slate-600">
              第 {currentIndex + 1} / {sessionQuestions.length} 题 · {QUESTION_TYPE_LABELS[currentQuestion.type]}
            </p>
          </div>
          <span className="rounded-full bg-white px-3 py-1 text-xs text-slate-600">{progressPercent}%</span>
        </div>

        <div className="mt-3 h-2 rounded-full bg-white">
          <div className="h-2 rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.max(progressPercent, 8)}%` }} />
        </div>

        <div className="mt-4 rounded-xl border border-white bg-white p-4 shadow-sm">
          <p className="text-sm font-medium text-slate-900 whitespace-pre-wrap">{currentQuestion.prompt}</p>

          {!showFeedback ? (
            <div className="mt-4 space-y-3">
              {currentQuestion.type === "choice" && currentQuestion.options.length >= 2 ? (
                <div className="space-y-2">
                  {currentQuestion.options.map((option, index) => (
                    <button
                      key={`${currentQuestion.id}-option-${index}`}
                      className={`w-full rounded-xl border px-4 py-3 text-left text-sm transition ${
                        selectedOption === index
                          ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-200"
                      }`}
                      onClick={() => setSelectedOption(index)}
                      type="button"
                    >
                      {String.fromCharCode(65 + index)}. {option}
                    </button>
                  ))}
                </div>
              ) : null}

              {currentQuestion.type === "judge" ? (
                <div className="flex flex-wrap gap-2">
                  {(["正确", "错误"] as const).map((value) => (
                    <button
                      key={value}
                      className={`rounded-full px-5 py-2 text-sm transition ${
                        judgeAnswer === value
                          ? "bg-emerald-600 text-white"
                          : "border border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-200"
                      }`}
                      onClick={() => setJudgeAnswer(value)}
                      type="button"
                    >
                      {value}
                    </button>
                  ))}
                </div>
              ) : null}

              {currentQuestion.type === "blank" ? (
                <input
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-emerald-300 focus:bg-white"
                  onChange={(event) => setDraftAnswer(event.target.value)}
                  placeholder="请输入填空答案"
                  value={draftAnswer}
                />
              ) : null}

              {currentQuestion.type === "short" ? (
                <textarea
                  className="min-h-28 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-emerald-300 focus:bg-white"
                  onChange={(event) => setDraftAnswer(event.target.value)}
                  placeholder="请输入你的简答内容，提交后会给出反馈和解析。"
                  value={draftAnswer}
                />
              ) : null}

              <div className="flex flex-wrap gap-2">
                <button
                  className="rounded-2xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500"
                  onClick={handleSubmitAnswer}
                  type="button"
                >
                  提交答案
                </button>
                <button
                  className="rounded-2xl border border-slate-200 px-4 py-2 text-sm text-slate-600 transition hover:border-emerald-200 hover:text-emerald-700"
                  onClick={resetSession}
                  type="button"
                >
                  结束并重选设置
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div
                className={`rounded-xl px-4 py-3 text-sm ${
                  currentFeedback?.isCorrect ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"
                }`}
              >
                <p className="font-medium">{currentFeedback?.isCorrect ? "回答正确" : "建议再巩固"}</p>
                <p className="mt-1">{currentFeedback?.feedback}</p>
              </div>

              {currentQuestion.referenceAnswer ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 whitespace-pre-wrap">
                  <p className="text-xs font-medium text-slate-500">参考答案</p>
                  <p className="mt-2">{currentQuestion.referenceAnswer}</p>
                </div>
              ) : null}

              {currentQuestion.explanation ? (
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 whitespace-pre-wrap">
                  <p className="text-xs font-medium text-emerald-700">解析</p>
                  <p className="mt-2">{currentQuestion.explanation}</p>
                </div>
              ) : null}

              <button
                className="rounded-2xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:opacity-50"
                disabled={submitting}
                onClick={handleNextQuestion}
                type="button"
              >
                {currentIndex >= sessionQuestions.length - 1 ? (submitting ? "提交中..." : "完成练习") : "下一题"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
