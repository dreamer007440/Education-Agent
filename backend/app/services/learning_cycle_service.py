from __future__ import annotations

import json
from statistics import mean

from app.models import LearningBehavior, LearningPath, LearningResource, StudentProfile
from app.services.localization_service import infer_language, localize_text


ENGAGEMENT_SCORES = {"high": 100, "medium": 70, "low": 40}
ASSESSMENT_EVENTS = {"practice_complete", "quiz_submit"}


def safe_json_loads(raw: str | None, fallback):
    if not raw:
        return fallback
    try:
        parsed = json.loads(raw)
        return fallback if parsed is None else parsed
    except json.JSONDecodeError:
        return fallback


def profile_attr(profile: StudentProfile, field: str, default: str = "") -> str:
    value = getattr(profile, field, default)
    return str(value if value is not None else default)


def collect_behavior_metrics(behaviors: list[LearningBehavior]) -> dict[str, float | int]:
    quiz_scores = [item.score for item in behaviors if item.event_type == "quiz_submit" and item.score is not None]
    practice_scores = [item.score for item in behaviors if item.event_type == "practice_complete" and item.score is not None]
    scored = [item.score for item in behaviors if item.score is not None]
    engagement_values = [ENGAGEMENT_SCORES.get(item.engagement_level, 70) for item in behaviors]
    total_minutes = sum(max(item.duration_minutes, 0) for item in behaviors)
    adjustment_hits = sum(1 for item in behaviors if item.trigger_adjustment)

    early_window = scored[:3]
    recent_window = scored[-3:]
    early_engagement_window = engagement_values[:3]
    recent_engagement_window = engagement_values[-3:]
    score_gain = 0
    if early_window and recent_window:
        score_gain = round(mean(recent_window) - mean(early_window), 1)
    engagement_gain = 0
    if early_engagement_window and recent_engagement_window:
        engagement_gain = round(mean(recent_engagement_window) - mean(early_engagement_window), 1)

    return {
        "behavior_count": len(behaviors),
        "quiz_avg": round(mean(quiz_scores), 1) if quiz_scores else 0,
        "practice_avg": round(mean(practice_scores), 1) if practice_scores else 0,
        "score_avg": round(mean(scored), 1) if scored else 0,
        "score_pretest": round(mean(early_window), 1) if early_window else 0,
        "score_posttest": round(mean(recent_window), 1) if recent_window else 0,
        "engagement_avg": round(mean(engagement_values), 1) if engagement_values else 0,
        "engagement_pretest": round(mean(early_engagement_window), 1) if early_engagement_window else 0,
        "engagement_posttest": round(mean(recent_engagement_window), 1) if recent_engagement_window else 0,
        "total_minutes": total_minutes,
        "adjustment_hits": adjustment_hits,
        "score_gain": score_gain,
        "engagement_gain": engagement_gain,
    }


def build_knowledge_mastery_evidence(
    profile: StudentProfile,
    resources: list[LearningResource],
    behaviors: list[LearningBehavior],
) -> list[dict[str, str | int]]:
    knowledge_points = extract_profile_knowledge_points(profile)
    if not knowledge_points:
        return []

    scored_behaviors = [item for item in behaviors if item.event_type in ASSESSMENT_EVENTS and item.score is not None]
    practice_scores = [item.score for item in scored_behaviors if item.event_type == "practice_complete" and item.score is not None]
    quiz_scores = [item.score for item in scored_behaviors if item.event_type == "quiz_submit" and item.score is not None]
    latest_scores = [item.score for item in scored_behaviors[-3:] if item.score is not None]
    resource_text = "\n".join(f"{item.title}\n{item.summary}\n{item.content}" for item in resources)

    evidence_rows: list[dict[str, str | int]] = []
    for point in knowledge_points:
        matched_resources = [item for item in resources if point in f"{item.title} {item.summary} {item.content}"]
        point_behaviors = [item for item in scored_behaviors if point in (item.note or "")]
        evidence_count = len(point_behaviors) + len(matched_resources)
        base_score = mean([item.score for item in point_behaviors if item.score is not None]) if point_behaviors else None
        if base_score is None:
            base_score = (
                0.55 * (mean(quiz_scores) if quiz_scores else 65)
                + 0.30 * (mean(practice_scores) if practice_scores else 65)
                + 0.15 * (mean(latest_scores) if latest_scores else 65)
            )
        coverage_bonus = min(10, resource_text.count(point) * 2)
        mastery = round(min(100, max(0, base_score + coverage_bonus - max(0, 3 - evidence_count) * 6)))
        confidence = confidence_label(evidence_count, len(point_behaviors), bool(quiz_scores))
        evidence_rows.append(
            {
                "knowledge_point": point,
                "mastery": int(mastery),
                "evidence_count": int(evidence_count),
                "confidence": confidence,
                "basis": f"测评记录 {len(point_behaviors)} 条，匹配资源 {len(matched_resources)} 条",
            }
        )
    return evidence_rows


def extract_profile_knowledge_points(profile: StudentProfile) -> list[str]:
    raw = "、".join(
        [
            profile_attr(profile, "weak_points"),
            profile_attr(profile, "current_focus"),
            profile_attr(profile, "common_mistakes"),
        ]
    )
    separators = "，,、；;。.\n\r\t "
    normalized = raw
    for separator in separators:
        normalized = normalized.replace(separator, "|")
    points: list[str] = []
    for item in normalized.split("|"):
        point = item.strip()
        if len(point) < 2 or point in points:
            continue
        points.append(point)
        if len(points) >= 6:
            break
    return points


def confidence_label(evidence_count: int, direct_assessment_count: int, has_quiz: bool) -> str:
    if evidence_count < 2:
        return "样本不足"
    if direct_assessment_count >= 2 and has_quiz:
        return "高"
    if direct_assessment_count >= 1 or evidence_count >= 4:
        return "中"
    return "低"


def build_metric_set(
    profile: StudentProfile,
    path: LearningPath | None,
    resources: list[LearningResource],
    behaviors: list[LearningBehavior],
) -> tuple[list[dict[str, str | int]], dict[str, float | int], list[str], list[str]]:
    language = infer_language(
        profile_attr(profile, "learning_goal"),
        profile_attr(profile, "weak_points"),
        profile_attr(profile, "current_focus"),
        profile_attr(profile, "preferred_modality"),
        profile_attr(profile, "common_mistakes"),
    )
    behavior_metrics = collect_behavior_metrics(behaviors)
    stages = safe_json_loads(path.stages_json if path else "[]", [])
    total_stages = max(int(path.total_stages if path else 0), len(stages), 1)
    current_stage = max(int(path.current_stage if path else 1), 1)
    explain_count = len([item for item in resources if item.resource_type in {"lesson_note", "mindmap", "reading", "ppt_outline"}])
    practice_count = len([item for item in resources if item.resource_type in {"exercise", "code_case", "practice_project"}])
    quiz_count = len([item for item in resources if item.resource_type == "quiz"])
    resource_type_count = len({item.resource_type for item in resources})
    recommended_minutes = sum(int(item.estimated_minutes or 0) for item in resources[:7]) or 120
    stage_completion = round(min(100, ((current_stage - 1) / total_stages) * 100 + (15 if behavior_metrics["behavior_count"] else 0)))
    accuracy = round(min(100, max(0, behavior_metrics["score_avg"])))
    weak_point_repair = round(
        min(
            100,
            max(
                0,
                35
                + float(behavior_metrics["score_gain"]) * 2.2
                + float(behavior_metrics["practice_avg"]) * 0.25
                + (8 if quiz_count > 0 else 0),
            ),
        )
    )
    usage_rate = round(min(100, (float(behavior_metrics["total_minutes"]) / max(recommended_minutes, 1)) * 100))
    engagement = round(min(100, max(0, float(behavior_metrics["engagement_avg"]))))

    metrics = [
        {
            "key": "progress",
            "label": localize_text(language, "学习进度", "Learning Progress"),
            "value": int(stage_completion),
            "trend": localize_text(language, f"阶段 {current_stage}/{total_stages}", f"stage {current_stage}/{total_stages}"),
        },
        {
            "key": "accuracy",
            "label": localize_text(language, "练习正确率", "Practice Accuracy"),
            "value": int(accuracy),
            "trend": localize_text(
                language,
                f"测验 {behavior_metrics['quiz_avg']} / 练习 {behavior_metrics['practice_avg']}",
                f"quiz {behavior_metrics['quiz_avg']} / practice {behavior_metrics['practice_avg']}",
            ),
        },
        {
            "key": "weak_point_repair",
            "label": localize_text(language, "薄弱点修复度", "Weak-Point Repair"),
            "value": int(weak_point_repair),
            "trend": localize_text(language, f"分数变化 {behavior_metrics['score_gain']:+}", f"score gain {behavior_metrics['score_gain']:+}"),
        },
        {
            "key": "resource_usage",
            "label": localize_text(language, "资源使用率", "Resource Usage"),
            "value": int(usage_rate),
            "trend": localize_text(
                language,
                f"{behavior_metrics['total_minutes']} 分钟 / 推荐 {recommended_minutes} 分钟",
                f"{behavior_metrics['total_minutes']} min / {recommended_minutes} min",
            ),
        },
        {
            "key": "engagement",
            "label": localize_text(language, "学习参与度", "Participation"),
            "value": int(engagement),
            "trend": localize_text(language, f"{behavior_metrics['behavior_count']} 条行为记录", f"{behavior_metrics['behavior_count']} behavior events"),
        },
    ]

    basis = [
        localize_text(
            language,
            f"学习进度 = 当前阶段推进情况（{current_stage}/{total_stages}）与是否已经产生学习行为证据（{int(behavior_metrics['behavior_count'])} 条记录）共同决定。",
            f"Progress = current stage progress ({current_stage}/{total_stages}) plus whether the learner has already produced behavior evidence ({int(behavior_metrics['behavior_count'])} events).",
        ),
        localize_text(
            language,
            f"练习正确率 = 有分数的练习与测验事件平均值。当前测验 {behavior_metrics['quiz_avg']}，练习 {behavior_metrics['practice_avg']}。",
            f"Accuracy = average of scored practice and quiz events. Current values: quiz {behavior_metrics['quiz_avg']}, practice {behavior_metrics['practice_avg']}.",
        ),
        localize_text(
            language,
            f"薄弱点修复度 = 近期与早期分数变化（{behavior_metrics['score_gain']:+}）结合练习表现与阶段测验覆盖度（{quiz_count} 个测验资源）综合计算。",
            f"Weak-point repair = recent-vs-early score change ({behavior_metrics['score_gain']:+}) combined with practice performance and stage quiz coverage ({quiz_count} quiz resources).",
        ),
        localize_text(
            language,
            f"资源使用率 = 实际学习时长（{behavior_metrics['total_minutes']} 分钟）除以当前资源包建议时长（{recommended_minutes} 分钟）。",
            f"Resource usage = actual learning minutes ({behavior_metrics['total_minutes']}) divided by recommended minutes from the current resource pack ({recommended_minutes}).",
        ),
        localize_text(
            language,
            f"学习参与度 = 基于行为事件计算出的平均参与得分（{behavior_metrics['engagement_avg']}），其中触发调优的事件有 {behavior_metrics['adjustment_hits']} 条。",
            f"Participation = average engagement score derived from behavior events ({behavior_metrics['engagement_avg']}) with {behavior_metrics['adjustment_hits']} adjustment-triggering events.",
        ),
        localize_text(
            language,
            f"资源可信性校验：当前共有 {len(resources)} 条资源、覆盖 {resource_type_count} 类，其中讲解类 {explain_count} 条、练习类 {practice_count} 条、测验类 {quiz_count} 条。",
            f"Resource grounding check: {len(resources)} resources across {resource_type_count} types, including {explain_count} explain resources, {practice_count} practice resources, and {quiz_count} quizzes.",
        ),
        localize_text(
            language,
            f"当前画像重点为“{profile_attr(profile, 'current_focus') or profile_attr(profile, 'weak_points')}”，偏好模态为“{profile_attr(profile, 'preferred_modality')}”，每周可投入 {getattr(profile, 'weekly_hours', 0)} 小时。",
            f"Current profile focus is '{profile_attr(profile, 'current_focus') or profile_attr(profile, 'weak_points')}', preferred modality is '{profile_attr(profile, 'preferred_modality')}', and weekly budget is {getattr(profile, 'weekly_hours', 0)} hours.",
        ),
    ]

    recommendations: list[str] = []
    if accuracy < 60:
        recommendations.append(
            localize_text(language, "建议停留在当前阶段，先补充更多引导式练习再推进。", "Keep the learner on the current stage and push more guided exercises before advancing.")
        )
    if weak_point_repair < 55:
        recommendations.append(
            localize_text(language, "建议围绕最新薄弱点重新生成资源，并补充一轮“讲解-练习-测验”闭环。", "Regenerate resources around the latest weak point and add one more explain-practice-quiz loop.")
        )
    if usage_rate < 55:
        recommendations.append(
            localize_text(language, "建议缩短每周任务时长，减少数量但提升资源优先级。", "Shorten the weekly tasks and recommend fewer but higher-priority resources.")
        )
    if engagement < 60:
        recommendations.append(
            localize_text(language, "建议采用更轻量的学习节奏，并增加反馈回路与图解/代码示例来提升坚持度。", "Prefer lighter sessions, stronger feedback loops, and visual/code examples to improve persistence.")
        )
    if not recommendations:
        recommendations.append(
            localize_text(language, "学习者可以进入下一阶段，同时保留一个复习资源进行间隔强化。", "The learner can move to the next stage while preserving one review resource for spaced reinforcement.")
        )

    alerts: list[str] = []
    if getattr(profile, "emotion_risk", "") == "high":
        alerts.append(localize_text(language, "当前存在较高情绪风险，建议避免跨阶段大幅推进。", "High emotion risk is active; avoid steep stage jumps."))
    if getattr(profile, "self_regulation_level", "") == "low":
        alerts.append(localize_text(language, "检测到自我管理能力偏低，建议任务保持简短且可量化。", "Low self-regulation detected; keep tasks short and measurable."))
    if accuracy < 50:
        alerts.append(localize_text(language, "近期有分数表现偏低，未完成补救前不建议推进阶段。", "Recent scored performance is low; do not advance without remediation."))

    return metrics, behavior_metrics, basis, recommendations + alerts


def suggest_path_adjustment(
    profile: StudentProfile,
    path: LearningPath | None,
    resources: list[LearningResource],
    behaviors: list[LearningBehavior],
) -> dict[str, object]:
    metrics, behavior_metrics, _basis, recommendations = build_metric_set(profile, path, resources, behaviors)
    language = infer_language(
        profile_attr(profile, "learning_goal"),
        profile_attr(profile, "weak_points"),
        profile_attr(profile, "current_focus"),
    )
    current_stage = int(path.current_stage if path else 1)
    total_stages = int(path.total_stages if path else 1)
    accuracy = next(item["value"] for item in metrics if item["key"] == "accuracy")
    usage_rate = next(item["value"] for item in metrics if item["key"] == "resource_usage")
    engagement = next(item["value"] for item in metrics if item["key"] == "engagement")
    weak_point_repair = next(item["value"] for item in metrics if item["key"] == "weak_point_repair")

    target_stage = current_stage
    action = "hold"
    if accuracy >= 80 and weak_point_repair >= 70 and engagement >= 70 and usage_rate >= 60:
        target_stage = min(total_stages, current_stage + 1)
        action = "advance"
    elif accuracy < 60 or engagement < 55:
        target_stage = max(1, current_stage)
        action = "reinforce"

    stage_focus = profile_attr(profile, "current_focus") or profile_attr(profile, "weak_points")
    weekly_plan = [
        {
            "day": 1,
            "focus": stage_focus,
            "minutes": 30 if engagement < 60 else 40,
            "task": localize_text(language, "复习引导讲义，并记录一个误区修正点。", "Review the guided lesson and capture one misconception fix."),
        },
        {
            "day": 2,
            "focus": stage_focus,
            "minutes": 30 if accuracy < 60 else 45,
            "task": localize_text(language, "完成一组针对性练习并记录得分。", "Complete one targeted exercise set and record the score."),
        },
        {
            "day": 3,
            "focus": localize_text(language, "提取练习", "retrieval practice"),
            "minutes": 20,
            "task": localize_text(language, "完成阶段测验，并与上一轮结果进行对比。", "Take the stage quiz and compare the result with the previous attempt."),
        },
        {
            "day": 4,
            "focus": localize_text(language, "学习反思", "reflection"),
            "minutes": 15,
            "task": localize_text(language, "写一段简短反思，用于更新学生画像。", "Write a short reflection note to update the learner portrait."),
        },
    ]

    summary = localize_text(
        language,
        f"调优动作：{action}。练习正确率 {accuracy}%，薄弱点修复度 {weak_point_repair}%，资源使用率 {usage_rate}%，学习参与度 {engagement}%。",
        f"Adjustment action: {action}. Accuracy {accuracy}%, weak-point repair {weak_point_repair}%, resource usage {usage_rate}%, engagement {engagement}%.",
    )

    return {
        "target_stage": target_stage,
        "action": action,
        "summary": summary,
        "weekly_plan": weekly_plan,
        "behavior_metrics": behavior_metrics,
        "recommendations": recommendations,
    }
