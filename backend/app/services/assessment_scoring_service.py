from __future__ import annotations

import json
import re
from statistics import mean
from typing import Any

from app.models import AssessmentAnswer, AssessmentQuestion


def score_answer(question: AssessmentQuestion | None, answer_text: str, fallback_score: int | None = None) -> tuple[int, str, str]:
    if question is None:
        score = clamp_score(fallback_score if fallback_score is not None else 60)
        return score, "manual_or_legacy", "未匹配到题库题目，沿用前端提交分或默认分。"
    if question.question_type in {"single_choice", "multiple_choice", "true_false", "objective"}:
        return score_objective(question, answer_text)
    if question.question_type in {"programming", "code"}:
        return score_programming(question, answer_text)
    return score_subjective(question, answer_text, fallback_score)


def score_objective(question: AssessmentQuestion, answer_text: str) -> tuple[int, str, str]:
    expected = normalize_answer(question.standard_answer)
    actual = normalize_answer(answer_text)
    if not expected:
        return 60, "objective_no_key", "客观题缺少标准答案，按待复核处理。"
    score = 100 if actual == expected or actual in expected.split("|") else 0
    tag = "" if score == 100 else "概念辨析错误"
    feedback = "客观题自动判分：与标准答案完全匹配。" if score == 100 else "客观题自动判分：答案与标准答案不一致。"
    return score, tag, feedback


def score_programming(question: AssessmentQuestion, answer_text: str) -> tuple[int, str, str]:
    cases = parse_json_list(question.test_cases_json)
    if not cases:
        required_keywords = [item for item in re.split(r"[,，;；\s]+", question.standard_answer) if len(item) >= 2]
        hits = sum(1 for keyword in required_keywords if keyword.lower() in answer_text.lower())
        score = 70 if not required_keywords else round(hits / len(required_keywords) * 100)
        return clamp_score(score), "代码边界不足" if score < 70 else "", "编程题轻量静态判分：按关键步骤/关键字覆盖率估算。"
    passed = 0
    for case in cases:
        expected = str(case.get("expected", "")).strip()
        if expected and expected in answer_text:
            passed += 1
    score = round(passed / len(cases) * 100)
    return clamp_score(score), "测试用例未通过" if score < 100 else "", f"编程题测试用例判分：通过 {passed}/{len(cases)} 个用例。"


def score_subjective(question: AssessmentQuestion, answer_text: str, fallback_score: int | None) -> tuple[int, str, str]:
    rubric_terms = [item for item in re.split(r"[,，;；、\s]+", question.rubric) if len(item) >= 2]
    standard_terms = [item for item in re.split(r"[,，;；、\s]+", question.standard_answer) if len(item) >= 2]
    terms = (rubric_terms + standard_terms)[:20]
    if not terms:
        score = clamp_score(fallback_score if fallback_score is not None else 65)
        return score, "待人工复核", "主观题缺少量规，沿用提交分并标记人工复核。"
    hits = sum(1 for term in terms if term.lower() in answer_text.lower())
    base = 45 if answer_text.strip() else 0
    score = clamp_score(base + round(hits / len(terms) * 55))
    return score, "" if score >= 75 else "论证不完整", f"主观题量规评分：命中 {hits}/{len(terms)} 个量规/标准答案要点。"


def update_question_quality(question: AssessmentQuestion, answers: list[AssessmentAnswer]) -> None:
    question.exposure_count = max(question.exposure_count or 0, len(answers))
    scores = [answer.score for answer in answers]
    if len(scores) < 2:
        question.discrimination_index = 0
        question.reliability_score = 0
        question.quality_status = "sample_insufficient"
        return
    average = mean(scores)
    ordered = sorted(scores)
    split = max(1, len(ordered) // 3)
    question.discrimination_index = round((mean(ordered[-split:]) - mean(ordered[:split])) / 100, 3)
    variance = mean([(score - average) ** 2 for score in scores])
    question.reliability_score = round(min(1.0, max(0.0, 1 - variance / 2500)), 3)
    question.quality_status = "normal"
    if question.discrimination_index < 0.1 and len(scores) >= 5:
        question.quality_status = "needs_review"
    if average < 25 or average > 95:
        question.quality_status = "abnormal"
    if (question.exposure_count or 0) >= 30 and question.quality_status == "normal":
        question.quality_status = "cooling"


def parse_json_list(raw: str) -> list[dict[str, Any]]:
    try:
        parsed = json.loads(raw or "[]")
    except json.JSONDecodeError:
        return []
    return parsed if isinstance(parsed, list) else []


def normalize_answer(raw: str) -> str:
    return re.sub(r"\s+", "", raw or "").strip().lower()


def clamp_score(value: int | float) -> int:
    return max(0, min(100, round(float(value))))
