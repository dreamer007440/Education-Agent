from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, timedelta
from hashlib import sha1
from statistics import mean
from typing import Any

from app.models import LearningBehavior, LearningPath, LearningResource, StudentProfile


STRATEGY_VERSION = "rule-feature-rerank-v1"
AB_TEST_PATH = __import__("pathlib").Path(__file__).resolve().parents[2] / "data" / "recommendation_ab_test.json"
NEGATIVE_FEEDBACK_EVENTS = {
    "resource_too_hard",
    "resource_too_easy",
    "resource_irrelevant",
    "resource_format_dislike",
    "resource_skip",
}
BLOCKED_REVIEW_STATUSES = {
    "teacher_rejected",
    "blocked_by_safety",
    "blocked_by_safety_output",
}
RESOURCE_TYPE_GROUPS = {
    "lesson_note": "讲",
    "mindmap": "讲",
    "reading": "讲",
    "ppt_outline": "讲",
    "exercise": "练",
    "code_case": "练",
    "practice_project": "练",
    "quiz": "测",
}
TYPE_PREFERENCE_HINTS = {
    "lesson_note": ["文字", "讲义", "结构"],
    "mindmap": ["图", "可视化", "结构"],
    "reading": ["拓展", "阅读"],
    "ppt_outline": ["展示", "总结"],
    "exercise": ["练习", "渐进"],
    "code_case": ["代码", "实操", "编程"],
    "practice_project": ["项目", "实战"],
    "quiz": ["测验", "验证", "阶段"],
}
DIFFICULTY_ORDER = {"beginner": 1, "easy": 1, "basic": 1, "intermediate": 2, "medium": 2, "advanced": 3, "hard": 3}
FOUNDATION_TARGET = {"beginner": 1, "basic": 1, "intermediate": 2, "advanced": 3}


@dataclass(frozen=True)
class RecommendationFeedback:
    resource_id: int
    feedback_type: str
    recommendation_id: str | None = None
    note: str = ""


def build_recommended_resources(
    profile: StudentProfile,
    path: LearningPath | None,
    resources: list[LearningResource],
    behaviors: list[LearningBehavior],
    stage: int | None = None,
    limit: int = 8,
) -> list[LearningResource]:
    effective_stage = stage or (path.current_stage if path else None)
    scored: list[tuple[LearningResource, dict[str, Any]]] = []
    experiment_group = assign_experiment_group(profile.id)
    for resource in resources:
        score_payload = score_resource(profile, resource, behaviors, effective_stage)
        if score_payload is None:
            continue
        apply_advanced_recommendation_features(score_payload, resource, behaviors, experiment_group)
        scored.append((resource, score_payload))

    scored.sort(key=lambda item: (-float(item[1]["total_score"]), item[0].target_stage, item[0].id))
    reranked = rerank_for_diversity(scored, limit)
    recommendation_id = build_recommendation_id(profile.id, effective_stage)
    now = datetime.utcnow().isoformat()
    for position, (resource, payload) in enumerate(reranked, start=1):
        meta = load_resource_meta(resource)
        meta["recommendation"] = {
            "recommendation_id": recommendation_id,
            "strategy_version": STRATEGY_VERSION,
            "experiment_group": experiment_group,
            "rank": position,
            "generated_at": now,
            "total_score": payload["total_score"],
            "feature_scores": payload["feature_scores"],
            "reasons": payload["reasons"],
            "constraints": payload["constraints"],
            "advanced_features": payload.get("advanced_features", {}),
        }
        meta["recommendation_reasons"] = payload["reasons"]
        resource.resource_meta_json = json.dumps(meta, ensure_ascii=False)
    return [resource for resource, _payload in reranked]


def score_resource(
    profile: StudentProfile,
    resource: LearningResource,
    behaviors: list[LearningBehavior],
    effective_stage: int | None,
) -> dict[str, Any] | None:
    if resource.review_status in BLOCKED_REVIEW_STATUSES:
        return None
    if has_recent_negative_feedback(resource.id, behaviors):
        return None

    meta = load_resource_meta(resource)
    knowledge_score = keyword_overlap_score(resource, [profile.weak_points, profile.current_focus, profile.common_mistakes])
    difficulty_score = difficulty_fit_score(profile.foundation_level, resource.difficulty_level)
    modality_score = modality_fit_score(profile, resource)
    stage_score = 1.0 if effective_stage is None or resource.target_stage == effective_stage else 0.55
    history_score = historical_effect_score(resource.resource_type, behaviors)
    quality_score = quality_signal_score(meta, resource.review_status)
    repeat_penalty = repeated_exposure_penalty(resource.id, behaviors)

    feature_scores = {
        "knowledge_gap_match": round(knowledge_score, 3),
        "difficulty_fit": round(difficulty_score, 3),
        "modality_fit": round(modality_score, 3),
        "stage_relevance": round(stage_score, 3),
        "historical_effect": round(history_score, 3),
        "teacher_quality": round(quality_score, 3),
        "repeat_penalty": round(repeat_penalty, 3),
    }
    total_score = (
        0.30 * knowledge_score
        + 0.20 * difficulty_score
        + 0.15 * modality_score
        + 0.15 * stage_score
        + 0.10 * history_score
        + 0.10 * quality_score
        - repeat_penalty
    )
    reasons = build_reasons(feature_scores, resource)
    return {
        "total_score": round(max(total_score, 0), 4),
        "feature_scores": feature_scores,
        "reasons": reasons,
        "constraints": {
            "strategy_version": STRATEGY_VERSION,
            "review_passed": resource.review_status not in BLOCKED_REVIEW_STATUSES,
            "negative_feedback_cooldown": False,
            "resource_group": RESOURCE_TYPE_GROUPS.get(resource.resource_type, "其他"),
        },
    }


def assign_experiment_group(profile_id: int) -> str:
    config = load_ab_test_config_for_recommendation()
    if not config.get("enabled"):
        return "control"
    traffic = max(0, min(100, int(config.get("traffic_percent", 20))))
    bucket = int(sha1(str(profile_id).encode("utf-8")).hexdigest()[:8], 16) % 100
    return "experiment" if bucket < traffic else "control"


def load_ab_test_config_for_recommendation() -> dict[str, Any]:
    if AB_TEST_PATH.exists():
        try:
            parsed = json.loads(AB_TEST_PATH.read_text(encoding="utf-8"))
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass
    return {"enabled": False, "traffic_percent": 20}


def apply_advanced_recommendation_features(
    payload: dict[str, Any],
    resource: LearningResource,
    behaviors: list[LearningBehavior],
    experiment_group: str,
) -> None:
    collaborative = collaborative_filtering_score(resource, behaviors)
    sequence = sequence_recommendation_score(resource, behaviors)
    tracing = knowledge_tracing_score(resource, behaviors)
    boost = 0.10 * collaborative + 0.08 * sequence + 0.12 * tracing if experiment_group == "experiment" else 0
    payload["total_score"] = round(float(payload["total_score"]) + boost, 4)
    payload["advanced_features"] = {
        "collaborative_filtering": round(collaborative, 3),
        "sequence_next_step": round(sequence, 3),
        "knowledge_tracing": round(tracing, 3),
        "experiment_boost": round(boost, 3),
    }
    if experiment_group == "experiment" and boost > 0:
        payload["reasons"].append("实验组融合协同过滤、序列学习与知识追踪信号")


def collaborative_filtering_score(resource: LearningResource, behaviors: list[LearningBehavior]) -> float:
    same_type_scores = [
        behavior.score
        for behavior in behaviors
        if behavior.score is not None and resource.resource_type in (behavior.note or "")
    ]
    if same_type_scores:
        return min(1.0, max(0.2, mean(same_type_scores) / 100))
    completed_same_type = [
        behavior
        for behavior in behaviors
        if behavior.event_type == "resource_complete" and resource.resource_type in (behavior.note or "")
    ]
    return 0.75 if completed_same_type else 0.45


def sequence_recommendation_score(resource: LearningResource, behaviors: list[LearningBehavior]) -> float:
    recent_events = [behavior for behavior in behaviors if behavior.event_type.startswith("resource_")][-5:]
    if not recent_events:
        return 0.5
    last_note = recent_events[-1].note or ""
    next_type_map = {
        "lesson_note": {"exercise", "quiz", "code_case"},
        "reading": {"mindmap", "exercise"},
        "exercise": {"quiz", "code_case"},
        "code_case": {"practice_project", "quiz"},
        "quiz": {"lesson_note", "exercise"},
    }
    for current_type, next_types in next_type_map.items():
        if current_type in last_note and resource.resource_type in next_types:
            return 1.0
    return 0.55


def knowledge_tracing_score(resource: LearningResource, behaviors: list[LearningBehavior]) -> float:
    recent_scores = [behavior.score for behavior in behaviors[-12:] if behavior.score is not None]
    if not recent_scores:
        return 0.55
    mastery_estimate = mean(recent_scores) / 100
    if mastery_estimate < 0.6 and resource.resource_type in {"lesson_note", "exercise", "mindmap"}:
        return 1.0
    if mastery_estimate >= 0.8 and resource.resource_type in {"practice_project", "code_case", "quiz"}:
        return 0.9
    return 0.6


def record_recommendation_feedback(
    resource: LearningResource,
    behavior: LearningBehavior,
    feedback: RecommendationFeedback,
) -> None:
    meta = load_resource_meta(resource)
    events = meta.get("recommendation_feedback_events")
    if not isinstance(events, list):
        events = []
    events.append(
        {
            "behavior_id": behavior.id,
            "recommendation_id": feedback.recommendation_id,
            "feedback_type": feedback.feedback_type,
            "note": feedback.note,
            "created_at": behavior.created_at.isoformat(),
        }
    )
    meta["recommendation_feedback_events"] = events[-20:]
    if feedback.feedback_type in NEGATIVE_FEEDBACK_EVENTS:
        meta["recommendation_cooldown_until"] = (datetime.utcnow() + timedelta(days=7)).isoformat()
    resource.resource_meta_json = json.dumps(meta, ensure_ascii=False)


def load_resource_meta(resource: LearningResource) -> dict[str, Any]:
    try:
        parsed = json.loads(resource.resource_meta_json or "{}")
    except json.JSONDecodeError:
        return {}
    return parsed if isinstance(parsed, dict) else {}


def rerank_for_diversity(
    scored: list[tuple[LearningResource, dict[str, Any]]],
    limit: int,
) -> list[tuple[LearningResource, dict[str, Any]]]:
    if not scored:
        return []
    selected: list[tuple[LearningResource, dict[str, Any]]] = []
    used_groups: set[str] = set()
    remaining = scored[:]
    top_item = remaining.pop(0)
    selected.append(top_item)
    used_groups.add(RESOURCE_TYPE_GROUPS.get(top_item[0].resource_type, "其他"))
    for required_group in ("讲", "练", "测"):
        if required_group in used_groups:
            continue
        candidate_index = next(
            (
                index
                for index, (resource, _payload) in enumerate(remaining)
                if RESOURCE_TYPE_GROUPS.get(resource.resource_type) == required_group
            ),
            None,
        )
        if candidate_index is None:
            continue
        selected.append(remaining.pop(candidate_index))
        used_groups.add(required_group)
        if len(selected) >= limit:
            return selected

    for item in remaining:
        group = RESOURCE_TYPE_GROUPS.get(item[0].resource_type, "其他")
        payload = item[1]
        if group in used_groups:
            payload["total_score"] = round(float(payload["total_score"]) * 0.96, 4)
        selected.append(item)
        used_groups.add(group)
        if len(selected) >= limit:
            break
    return selected


def keyword_overlap_score(resource: LearningResource, profile_texts: list[str]) -> float:
    text = f"{resource.title} {resource.summary} {resource.content}".lower()
    keywords = extract_keywords(" ".join(profile_texts))
    if not keywords:
        return 0.65
    hits = sum(1 for keyword in keywords if keyword and keyword.lower() in text)
    return min(1.0, 0.35 + hits / max(len(keywords), 1))


def extract_keywords(raw: str) -> list[str]:
    separators = "，,、；;。.\n\r\t "
    normalized = raw
    for separator in separators:
        normalized = normalized.replace(separator, "|")
    candidates = [item.strip() for item in normalized.split("|") if len(item.strip()) >= 2]
    return candidates[:12]


def difficulty_fit_score(foundation_level: str, difficulty_level: str) -> float:
    target = FOUNDATION_TARGET.get((foundation_level or "").lower(), 2)
    actual = DIFFICULTY_ORDER.get((difficulty_level or "").lower(), 2)
    gap = abs(target - actual)
    if gap == 0:
        return 1.0
    if gap == 1:
        return 0.72
    return 0.42


def modality_fit_score(profile: StudentProfile, resource: LearningResource) -> float:
    preference = f"{profile.learning_preference} {profile.preferred_modality} {profile.practice_preference}"
    hints = TYPE_PREFERENCE_HINTS.get(resource.resource_type, [])
    if not hints:
        return 0.6
    hits = sum(1 for hint in hints if hint.lower() in preference.lower())
    return min(1.0, 0.5 + hits * 0.2)


def historical_effect_score(resource_type: str, behaviors: list[LearningBehavior]) -> float:
    scores = [
        behavior.score
        for behavior in behaviors
        if behavior.score is not None and resource_type in (behavior.note or "")
    ]
    if not scores:
        scored = [behavior.score for behavior in behaviors if behavior.score is not None]
        return min(1.0, max(0.45, (mean(scored) if scored else 70) / 100))
    return min(1.0, max(0.35, mean(scores) / 100))


def quality_signal_score(meta: dict[str, Any], review_status: str) -> float:
    if review_status == "teacher_approved":
        return 1.0
    teacher_score = meta.get("teacher_quality_score")
    if isinstance(teacher_score, int | float):
        return min(1.0, max(0.2, float(teacher_score) / 100))
    return 0.72 if review_status == "pending_teacher_review" else 0.82


def repeated_exposure_penalty(resource_id: int, behaviors: list[LearningBehavior]) -> float:
    recent = behaviors[-10:]
    exposure_count = sum(1 for behavior in recent if f"resource_id={resource_id}" in (behavior.note or ""))
    return min(0.18, exposure_count * 0.06)


def has_recent_negative_feedback(resource_id: int, behaviors: list[LearningBehavior]) -> bool:
    cutoff = datetime.utcnow() - timedelta(days=7)
    for behavior in behaviors:
        if behavior.created_at < cutoff:
            continue
        if behavior.event_type not in NEGATIVE_FEEDBACK_EVENTS:
            continue
        if f"resource_id={resource_id}" in (behavior.note or ""):
            return True
    return False


def build_reasons(feature_scores: dict[str, float], resource: LearningResource) -> list[str]:
    labels = {
        "knowledge_gap_match": "匹配当前薄弱知识点",
        "difficulty_fit": "难度与当前基础匹配",
        "modality_fit": "符合学习偏好",
        "stage_relevance": "贴合当前学习阶段",
        "historical_effect": "参考历史学习效果",
        "teacher_quality": "通过教师/内容质量信号",
    }
    ranked = sorted(
        [(key, value) for key, value in feature_scores.items() if key != "repeat_penalty"],
        key=lambda item: item[1],
        reverse=True,
    )
    reasons = [f"{labels[key]}（{round(value * 100)}分）" for key, value in ranked[:3]]
    group = RESOURCE_TYPE_GROUPS.get(resource.resource_type)
    if group:
        reasons.append(f"补齐推荐闭环中的“{group}”类资源")
    return reasons[:4]


def build_recommendation_id(profile_id: int, stage: int | None) -> str:
    raw = f"{profile_id}:{stage or 'all'}:{STRATEGY_VERSION}:{datetime.utcnow().strftime('%Y%m%d%H%M')}"
    return "rec_" + sha1(raw.encode("utf-8")).hexdigest()[:12]
