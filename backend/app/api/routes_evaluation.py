import json

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.routes_auth import get_current_user_optional
from app.db.session import get_db
from app.models import LearningBehavior, LearningPath, LearningResource, StudentProfile, UserAccount
from app.schemas.evaluation import (
    EvaluationComparisonRead,
    EvaluationLayerRead,
    EvaluationInsightRead,
    KnowledgeMasteryEvidenceRead,
    EvaluationLoopClosureRead,
    EvaluationMetricRead,
    EvaluationRecommendationRead,
    EvaluationReportResponse,
)
from app.services.learning_cycle_service import build_knowledge_mastery_evidence, build_metric_set, suggest_path_adjustment
from app.services.access_control import ensure_profile_access
from app.services.localization_service import infer_language, localize_text
from app.services.multimodal_asset_stats import compute_multimodal_metrics

router = APIRouter()


@router.get("/report", response_model=EvaluationReportResponse)
def get_evaluation_report(
    profile_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    profiles = db.query(StudentProfile).order_by(StudentProfile.id.asc()).all()
    profile = None
    if profiles:
        profile = profiles[-1] if profile_id is None else next((item for item in profiles if item.id == profile_id), profiles[-1])

    if profile is None:
        return EvaluationReportResponse(
            profile_id=None,
            report_title="学习评估报告",
            summary="当前暂无学生画像，请先创建画像以启动评估闭环。",
            metrics=[],
            evaluation_basis=[],
            path_adjustments=[],
            weak_point_change=[],
            resource_usage=[],
            recommendations=[],
            comparisons=[],
            loop_closure=None,
            stream_enabled=True,
            safety_blocked_count=0,
            safety_block_rate=0,
            multimodal_asset_total=0,
            multimodal_asset_new_7d=0,
            multimodal_asset_type_ratio={"knowledge_diagram": 0, "video_draft": 0},
            credibility_signals=[],
            safety_layers=[],
            demo_storyline=[],
            knowledge_mastery_evidence=[],
        )
    ensure_profile_access(db, profile.id, current_user)

    resources = db.query(LearningResource).filter(LearningResource.profile_id == profile.id).all()
    behaviors = (
        db.query(LearningBehavior)
        .filter(LearningBehavior.profile_id == profile.id)
        .order_by(LearningBehavior.created_at.asc())
        .all()
    )
    path = db.query(LearningPath).filter(LearningPath.profile_id == profile.id).order_by(LearningPath.id.desc()).first()

    metrics, behavior_metrics, evaluation_basis, recommendation_texts = build_metric_set(profile, path, resources, behaviors)
    knowledge_mastery_evidence = build_knowledge_mastery_evidence(profile, resources, behaviors)
    language = infer_language(
        profile.learning_goal,
        profile.weak_points,
        profile.current_focus,
        profile.common_mistakes,
        profile.preferred_modality,
    )
    adjustment = suggest_path_adjustment(profile, path, resources, behaviors)
    safety_blocked_count = len(
        [item for item in resources if item.review_status in {"blocked_by_safety", "blocked_by_safety_output"}]
    )
    safety_block_rate = round((safety_blocked_count / max(len(resources), 1)) * 100) if resources else 0
    multimodal_asset_total, multimodal_asset_new_7d, multimodal_asset_type_ratio = compute_multimodal_metrics(resources)

    weak_point_change = [
        localize_text(language, f"初始薄弱点：{profile.weak_points}", f"Original weak points: {profile.weak_points}"),
        localize_text(language, f"当前学习重点：{profile.current_focus or profile.weak_points}", f"Current focus: {profile.current_focus or profile.weak_points}"),
        localize_text(language, f"当前持续跟踪的常见错误：{profile.common_mistakes}", f"Common mistakes now tracked: {profile.common_mistakes}"),
        localize_text(
            language,
            f"分数趋势：根据早期与近期有分数行为计算，变化为 {behavior_metrics['score_gain']:+}。",
            f"Score trend: {behavior_metrics['score_gain']:+} based on early vs recent scored events.",
        ),
    ]

    resource_usage = []
    for item in resources:
        try:
            meta = json.loads(item.resource_meta_json or "{}")
        except json.JSONDecodeError:
            meta = {}
        evidence_trace = meta.get("evidence_trace", {}) if isinstance(meta, dict) else {}
        resource_usage.append(
            {
                "type": item.resource_type,
                "count": 1,
                "status": item.review_status,
                "stage": item.target_stage,
                "minutes": item.estimated_minutes,
                "evidence_count": int(evidence_trace.get("evidence_count", 0)) if isinstance(evidence_trace, dict) else 0,
            }
        )

    comparisons = [
        EvaluationComparisonRead(
            label=localize_text(language, "成绩表现", "Scored performance"),
            before=float(behavior_metrics["score_pretest"]),
            after=float(behavior_metrics["score_posttest"]),
            delta=float(behavior_metrics["score_gain"]),
        ),
        EvaluationComparisonRead(
            label=localize_text(language, "学习参与度", "Participation"),
            before=float(behavior_metrics["engagement_pretest"]),
            after=float(behavior_metrics["engagement_posttest"]),
            delta=float(behavior_metrics["engagement_gain"]),
        ),
    ]
    latest_action = str(adjustment["action"])
    loop_closure = EvaluationLoopClosureRead(
        portrait_updated=bool(profile.profile_version and profile.profile_version > 1),
        path_adjusted=bool(path and (path.path_version or 1) > 1),
        resource_recommended_again=latest_action != "advance",
        adjustment_trigger_count=int(behavior_metrics["adjustment_hits"]),
        latest_action=latest_action,
        latest_summary=str(adjustment["summary"]),
    )

    path_adjustments = [
        EvaluationInsightRead(
            title=localize_text(language, "闭环调优决策", "Loop Closure Decision"),
            description=str(adjustment["summary"]),
        ),
        EvaluationInsightRead(
            title=localize_text(language, "阶段调整建议", "Stage Recommendation"),
            description=localize_text(
                language,
                f"当前阶段为第 {path.current_stage if path else 1} 阶段，建议下一阶段为第 {adjustment['target_stage']} 阶段。",
                f"Current stage {path.current_stage if path else 1}, suggested next stage {adjustment['target_stage']}.",
            ),
        ),
        EvaluationInsightRead(
            title=localize_text(language, "资源再推送逻辑", "Resource Re-Push Logic"),
            description=localize_text(
                language,
                "当正确率或参与度下降时，系统会保持当前阶段，并重新推送一轮“讲解-练习-测验”资源闭环。",
                "If accuracy or engagement drops, the system keeps the current stage and pushes another explain-practice-quiz loop.",
            ),
        ),
        EvaluationInsightRead(
            title=localize_text(language, "画像刷新逻辑", "Portrait Refresh Logic"),
            description=localize_text(
                language,
                "学习行为信号会更新学生画像，更新后的画像继续影响下一轮路径规划与资源推荐。",
                "Behavior signals update the learner portrait, and the refreshed portrait then affects the next path and resource recommendation.",
            ),
        ),
    ]

    recommendations = [
        EvaluationRecommendationRead(
            title=localize_text(language, "下一步行动", "Next Action"),
            description=recommendation_texts[0]
            if recommendation_texts
            else localize_text(language, "建议先补充一条有分数的学习行为，再决定是否调整方案。", "Collect another scored event before changing the plan."),
        ),
        EvaluationRecommendationRead(
            title=localize_text(language, "证据依据", "Evidence Basis"),
            description=localize_text(
                language,
                f"当前指标基于 {behavior_metrics['behavior_count']} 条学习行为、平均得分 {behavior_metrics['score_avg']}，以及 {len(resources)} 条已生成资源综合计算。",
                f"Metrics are computed from {behavior_metrics['behavior_count']} behavior events, average score {behavior_metrics['score_avg']}, and {len(resources)} generated resources.",
            ),
        ),
        EvaluationRecommendationRead(
            title=localize_text(language, "演示链路", "Demo Storyline"),
            description=localize_text(
                language,
                "先展示学生画像，再生成资源，随后提交一次练习或测验结果，最后回到本页展示闭环已更新。",
                "Show the learner portrait, generate resources, submit one quiz or practice result, then reopen this report to prove the loop updated.",
            ),
        ),
    ]
    credibility_signals = [
        localize_text(language, f"画像版本：v{getattr(profile, 'profile_version', 1)}", f"Profile version: v{getattr(profile, 'profile_version', 1)}"),
        localize_text(language, f"已观察学习行为：{behavior_metrics['behavior_count']} 条", f"Behavior events observed: {behavior_metrics['behavior_count']}"),
        localize_text(language, f"已生成资源类型：{len({item.resource_type for item in resources})} 类", f"Generated resource types: {len({item.resource_type for item in resources})}"),
        localize_text(language, f"被安全拦截的输出：{safety_blocked_count} 条", f"Safety-blocked outputs: {safety_blocked_count}"),
    ]
    if knowledge_mastery_evidence:
        credibility_signals.append(
            f"知识点掌握证据：{len(knowledge_mastery_evidence)} 个知识点，"
            f"{sum(item['evidence_count'] for item in knowledge_mastery_evidence)} 条证据"
        )
    safety_layers = [
        localize_text(language, "输入侧风险过滤", "Input risk filtering before answering or generation"),
        localize_text(language, "知识问答必须经过依据化检索", "Grounded retrieval requirement for knowledge answers"),
        localize_text(language, "生成内容必须经过输出安全审核", "Output safety review on generated text"),
        localize_text(language, "证据不足时降级而非强行生成", "Evidence insufficiency downgrade instead of forced generation"),
    ]
    demo_storyline = [
        localize_text(language, "打开学生画像，指出薄弱点和当前学习重点。", "Open the learner portrait and point out the weak point plus current focus."),
        localize_text(language, "生成或回放有依据的资源包，并突出展示 5 类以上资源。", "Generate or replay the grounded resource package and highlight 5+ resource types."),
        localize_text(language, "提交一次练习或测验行为，触发学习闭环。", "Submit one practice or quiz behavior event to trigger the loop."),
        localize_text(language, "返回本页展示更新后的前后对比、闭环状态与调优建议。", "Return to this evaluation page and show the updated comparison, loop closure, and recommendations."),
    ]

    return EvaluationReportResponse(
        profile_id=profile.id,
        report_title=localize_text(language, f"画像 #{profile.id} 学习评估报告", f"Profile #{profile.id} Evidence-Based Evaluation"),
        summary=localize_text(
            language,
            "本报告基于学生画像、资源生成结果、学习行为和路径调优逻辑联合生成，用于证明系统具备可展示、可追踪、可闭环的个性化学习能力。",
            "This report is grounded in learner portrait data, generated resources, observed learning behavior, and the resulting path-adjustment logic. It is designed to show a full closed loop instead of display-only metrics.",
        ),
        metrics=[EvaluationMetricRead(**item) for item in metrics],
        evaluation_basis=evaluation_basis,
        path_adjustments=path_adjustments,
        weak_point_change=weak_point_change,
        resource_usage=resource_usage,
        recommendations=recommendations,
        comparisons=comparisons,
        loop_closure=loop_closure,
        stream_enabled=True,
        safety_blocked_count=safety_blocked_count,
        safety_block_rate=safety_block_rate,
        multimodal_asset_total=multimodal_asset_total,
        multimodal_asset_new_7d=multimodal_asset_new_7d,
        multimodal_asset_type_ratio=multimodal_asset_type_ratio,
        credibility_signals=credibility_signals,
        safety_layers=safety_layers,
        demo_storyline=demo_storyline,
        knowledge_mastery_evidence=[KnowledgeMasteryEvidenceRead(**item) for item in knowledge_mastery_evidence],
        layered_effects=build_layered_effects(behaviors),
    )


def build_layered_effects(behaviors: list[LearningBehavior]) -> list[EvaluationLayerRead]:
    groups = [
        ("practice", "练习表现", [item for item in behaviors if item.event_type == "practice_complete"]),
        ("formal", "正式测评", [item for item in behaviors if item.event_type == "quiz_submit" and "delayed" not in (item.note or "") and "transfer" not in (item.note or "")]),
        ("retention", "延迟保持", [item for item in behaviors if item.event_type == "quiz_submit" and "delayed" in (item.note or "")]),
        ("transfer", "迁移能力", [item for item in behaviors if item.event_type == "quiz_submit" and "transfer" in (item.note or "")]),
    ]
    rows: list[EvaluationLayerRead] = []
    for key, label, items in groups:
        scores = [item.score for item in items if item.score is not None]
        sample_count = len(scores)
        raw_score = round(sum(scores) / sample_count) if scores else 0
        interval_width = 30 if sample_count < 2 else 18 if sample_count < 5 else 10
        low = max(0, raw_score - interval_width)
        high = min(100, raw_score + interval_width)
        bkt_score = round(min(95, max(5, 15 + raw_score * 0.75 + min(sample_count, 6) * 2)))
        rows.append(
            EvaluationLayerRead(
                key=key,
                label=label,
                score=bkt_score,
                sample_count=sample_count,
                confidence_interval=f"{low}-{high}",
                model="BKT-lite",
                evidence=f"原始均分 {raw_score}，样本 {sample_count} 条；样本不足时区间自动放宽。",
            )
        )
    return rows
