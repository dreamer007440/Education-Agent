from __future__ import annotations

import json
import math
from datetime import datetime
from pathlib import Path
from statistics import mean

from sqlalchemy.orm import Session

from app.models import AssessmentBatch, LearningBehavior, LearningResource, RecommendationStrategyVersion, TeacherInterventionTask
from app.services.recommendation_service import STRATEGY_VERSION

CONFIG_PATH = Path(__file__).resolve().parents[2] / "data" / "recommendation_strategy.json"
DEFAULT_WEIGHTS = {
    "knowledge_gap_match": 0.30,
    "difficulty_fit": 0.20,
    "modality_fit": 0.15,
    "stage_relevance": 0.15,
    "historical_effect": 0.10,
    "teacher_quality": 0.10,
}
AB_TEST_PATH = Path(__file__).resolve().parents[2] / "data" / "recommendation_ab_test.json"


def load_strategy_config() -> dict:
    if CONFIG_PATH.exists():
        try:
            parsed = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(parsed, dict):
                return {
                    "strategy_version": parsed.get("strategy_version") or STRATEGY_VERSION,
                    "weights": parsed.get("weights") if isinstance(parsed.get("weights"), dict) else DEFAULT_WEIGHTS,
                    "cooldown_days": int(parsed.get("cooldown_days", 7)),
                    "exploration_rate": float(parsed.get("exploration_rate", 0.0)),
                    "updated_at": parsed.get("updated_at") or datetime.utcnow().isoformat(),
                }
        except (json.JSONDecodeError, ValueError):
            pass
    return {
        "strategy_version": STRATEGY_VERSION,
        "weights": DEFAULT_WEIGHTS,
        "cooldown_days": 7,
        "exploration_rate": 0.0,
        "updated_at": datetime.utcnow().isoformat(),
    }


def save_strategy_config(payload: dict) -> dict:
    current = load_strategy_config()
    weights = {**current["weights"], **payload.get("weights", {})}
    total = sum(float(value) for value in weights.values()) or 1
    normalized = {key: round(float(value) / total, 4) for key, value in weights.items()}
    saved = {
        "strategy_version": f"{STRATEGY_VERSION}-{datetime.utcnow().strftime('%Y%m%d%H%M%S')}",
        "weights": normalized,
        "cooldown_days": int(payload.get("cooldown_days") or current["cooldown_days"]),
        "exploration_rate": float(payload.get("exploration_rate") if payload.get("exploration_rate") is not None else current["exploration_rate"]),
        "updated_at": datetime.utcnow().isoformat(),
    }
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_PATH.write_text(json.dumps(saved, ensure_ascii=False, indent=2), encoding="utf-8")
    append_strategy_version(saved, status="active", change_note=str(payload.get("change_note") or "策略配置更新"))
    return saved


def append_strategy_version(config: dict, *, status: str, change_note: str, db: Session | None = None) -> None:
    if db is None:
        return
    current_active = db.query(RecommendationStrategyVersion).filter(RecommendationStrategyVersion.status == "active").all()
    for item in current_active:
        item.status = "archived"
        db.add(item)
    record = RecommendationStrategyVersion(
        strategy_version=config["strategy_version"],
        weights_json=json.dumps(config["weights"], ensure_ascii=False),
        cooldown_days=int(config["cooldown_days"]),
        exploration_rate=round(float(config["exploration_rate"]) * 100),
        status=status,
        change_note=change_note,
    )
    db.add(record)
    db.commit()


def save_strategy_config_with_history(payload: dict, db: Session) -> dict:
    current = load_strategy_config()
    weights = {**current["weights"], **payload.get("weights", {})}
    total = sum(float(value) for value in weights.values()) or 1
    normalized = {key: round(float(value) / total, 4) for key, value in weights.items()}
    saved = {
        "strategy_version": f"{STRATEGY_VERSION}-{datetime.utcnow().strftime('%Y%m%d%H%M%S')}",
        "weights": normalized,
        "cooldown_days": int(payload.get("cooldown_days") or current["cooldown_days"]),
        "exploration_rate": float(payload.get("exploration_rate") if payload.get("exploration_rate") is not None else current["exploration_rate"]),
        "updated_at": datetime.utcnow().isoformat(),
    }
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_PATH.write_text(json.dumps(saved, ensure_ascii=False, indent=2), encoding="utf-8")
    append_strategy_version(saved, status="active", change_note=str(payload.get("change_note") or "策略配置更新"), db=db)
    return saved


def list_strategy_versions(db: Session) -> list[dict]:
    records = db.query(RecommendationStrategyVersion).order_by(RecommendationStrategyVersion.created_at.desc()).limit(20).all()
    if not records:
        current = load_strategy_config()
        append_strategy_version(current, status="active", change_note="初始化当前策略版本", db=db)
        records = db.query(RecommendationStrategyVersion).order_by(RecommendationStrategyVersion.created_at.desc()).limit(20).all()
    return [strategy_record_to_dict(item) for item in records]


def rollback_strategy_version(db: Session, strategy_version: str) -> dict:
    record = (
        db.query(RecommendationStrategyVersion)
        .filter(RecommendationStrategyVersion.strategy_version == strategy_version)
        .first()
    )
    if record is None:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="策略版本不存在。")
    config = {
        "strategy_version": f"{record.strategy_version}-rollback-{datetime.utcnow().strftime('%Y%m%d%H%M%S')}",
        "weights": json.loads(record.weights_json or "{}"),
        "cooldown_days": record.cooldown_days,
        "exploration_rate": record.exploration_rate / 100,
        "updated_at": datetime.utcnow().isoformat(),
    }
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_PATH.write_text(json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8")
    append_strategy_version(config, status="active", change_note=f"从 {record.strategy_version} 回滚", db=db)
    return config


def strategy_record_to_dict(record: RecommendationStrategyVersion) -> dict:
    return {
        "id": record.id,
        "strategy_version": record.strategy_version,
        "weights": json.loads(record.weights_json or "{}"),
        "cooldown_days": record.cooldown_days,
        "exploration_rate": record.exploration_rate / 100,
        "status": record.status,
        "change_note": record.change_note,
        "updated_at": record.created_at.isoformat(),
    }


def build_governance_dashboard(db: Session) -> dict:
    resources = db.query(LearningResource).all()
    behaviors = db.query(LearningBehavior).all()
    interventions = db.query(TeacherInterventionTask).all()
    assessments = db.query(AssessmentBatch).all()

    recommendation_events = [item for item in behaviors if item.event_type.startswith("resource_")]
    exposures = [item for item in recommendation_events if item.event_type == "resource_exposure"]
    clicks = [item for item in recommendation_events if item.event_type == "resource_click"]
    starts = [item for item in recommendation_events if item.event_type == "resource_start"]
    completed_events = [item for item in recommendation_events if item.event_type == "resource_complete"]
    negative_events = [
        item
        for item in recommendation_events
        if item.event_type in {"resource_too_hard", "resource_too_easy", "resource_irrelevant", "resource_format_dislike", "resource_skip"}
    ]
    scored = [item.score for item in behaviors if item.score is not None]
    completed_assessments = [item for item in assessments if item.status == "completed"]
    improvements = [item.improvement for item in interventions if item.improvement is not None]
    resource_type_count = len({item.resource_type for item in resources})
    duplicate_titles = len(resources) - len({item.title for item in resources})
    cold_start_profiles = len({item.profile_id for item in resources}) - len({item.profile_id for item in recommendation_events})

    return {
        "recommendation": {
            "resource_count": len(resources),
            "event_count": len(recommendation_events),
            "completion_rate": percent(len(completed_events), len(recommendation_events)),
            "negative_feedback_rate": percent(len(negative_events), len(recommendation_events)),
            "safety_blocked": len([item for item in resources if "blocked" in item.review_status]),
            "exposure_count": len(exposures),
            "click_count": len(clicks),
            "start_count": len(starts),
            "complete_count": len(completed_events),
            "click_rate": percent(len(clicks), len(exposures)),
            "start_rate": percent(len(starts), len(clicks)),
            "complete_rate": percent(len(completed_events), len(starts)),
            "diversity_type_count": resource_type_count,
            "duplicate_title_rate": percent(duplicate_titles, len(resources)),
            "cold_start_profile_count": max(0, cold_start_profiles),
        },
        "learning_effect": {
            "behavior_count": len(behaviors),
            "scored_behavior_count": len(scored),
            "average_score": round(mean(scored), 1) if scored else 0,
            "assessment_completion_rate": percent(len(completed_assessments), len(assessments)),
        },
        "intervention": {
            "task_count": len(interventions),
            "completed_count": len([item for item in interventions if item.status == "completed"]),
            "completion_rate": percent(len([item for item in interventions if item.status == "completed"]), len(interventions)),
            "average_improvement": round(mean(improvements), 1) if improvements else 0,
        },
        "assessment": {
            "batch_count": len(assessments),
            "diagnostic_count": len([item for item in assessments if item.batch_type == "diagnostic"]),
            "stage_count": len([item for item in assessments if item.batch_type == "stage"]),
            "delayed_count": len([item for item in assessments if item.batch_type == "delayed"]),
            "transfer_count": len([item for item in assessments if item.batch_type == "transfer"]),
        },
        "strategy": load_strategy_config(),
        "ab_test": build_ab_test_metrics(behaviors),
        "drilldown": build_drilldown(resources, behaviors, interventions, assessments),
        "strategy_effect_curve": build_strategy_effect_curve(behaviors),
    }


def percent(part: int, total: int) -> int:
    if total <= 0:
        return 0
    return round(part / total * 100)


def load_ab_test_config() -> dict:
    if AB_TEST_PATH.exists():
        try:
            parsed = json.loads(AB_TEST_PATH.read_text(encoding="utf-8"))
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass
    return {
        "enabled": False,
        "experiment_name": "推荐策略 A/B 对比",
        "control_version": "baseline",
        "experiment_version": "current",
        "traffic_percent": 20,
        "start_at": "",
        "end_at": "",
        "primary_metric": "resource_complete_rate",
        "significance": "样本不足，暂不判断显著性。",
    }


def save_ab_test_config(payload: dict) -> dict:
    current = load_ab_test_config()
    saved = {**current, **payload}
    AB_TEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    AB_TEST_PATH.write_text(json.dumps(saved, ensure_ascii=False, indent=2), encoding="utf-8")
    return saved


def build_drilldown(resources, behaviors, interventions, assessments) -> dict:
    by_profile: dict[str, dict[str, int]] = {}
    for resource in resources:
        row = by_profile.setdefault(str(resource.profile_id), {"resources": 0, "behaviors": 0, "interventions": 0, "assessments": 0})
        row["resources"] += 1
    for behavior in behaviors:
        row = by_profile.setdefault(str(behavior.profile_id), {"resources": 0, "behaviors": 0, "interventions": 0, "assessments": 0})
        row["behaviors"] += 1
    for intervention in interventions:
        row = by_profile.setdefault(str(intervention.profile_id), {"resources": 0, "behaviors": 0, "interventions": 0, "assessments": 0})
        row["interventions"] += 1
    for assessment in assessments:
        row = by_profile.setdefault(str(assessment.profile_id), {"resources": 0, "behaviors": 0, "interventions": 0, "assessments": 0})
        row["assessments"] += 1
    by_course: dict[str, dict[str, int]] = {}
    for resource in resources:
        row = by_course.setdefault(str(resource.course_id), {"resources": 0, "behaviors": 0, "assessments": 0})
        row["resources"] += 1
    for assessment in assessments:
        row = by_course.setdefault(str(assessment.course_id), {"resources": 0, "behaviors": 0, "assessments": 0})
        row["assessments"] += 1
    return {"by_profile": by_profile, "by_course": by_course}


def build_ab_test_metrics(behaviors: list[LearningBehavior]) -> dict:
    config = load_ab_test_config()
    rows = {
        "control": {"exposure": 0, "complete": 0, "negative": 0},
        "experiment": {"exposure": 0, "complete": 0, "negative": 0},
    }
    for behavior in behaviors:
        group = extract_note_value(behavior.note, "experiment_group") or "control"
        if group not in rows:
            group = "control"
        if behavior.event_type == "resource_exposure":
            rows[group]["exposure"] += 1
        if behavior.event_type == "resource_complete":
            rows[group]["complete"] += 1
        if behavior.event_type in {"resource_too_hard", "resource_too_easy", "resource_irrelevant", "resource_format_dislike", "resource_skip"}:
            rows[group]["negative"] += 1
    control_rate = safe_rate(rows["control"]["complete"], rows["control"]["exposure"])
    experiment_rate = safe_rate(rows["experiment"]["complete"], rows["experiment"]["exposure"])
    z_score = two_proportion_z_score(
        rows["control"]["complete"],
        rows["control"]["exposure"],
        rows["experiment"]["complete"],
        rows["experiment"]["exposure"],
    )
    significance = "样本不足"
    if z_score is not None:
        significance = "显著提升" if z_score >= 1.96 else "显著下降" if z_score <= -1.96 else "暂未显著"
    return {
        **config,
        "control_group": rows["control"],
        "experiment_group": rows["experiment"],
        "control_complete_rate": round(control_rate * 100, 1),
        "experiment_complete_rate": round(experiment_rate * 100, 1),
        "uplift": round((experiment_rate - control_rate) * 100, 1),
        "z_score": round(z_score, 3) if z_score is not None else 0,
        "significance": significance,
    }


def build_strategy_effect_curve(behaviors: list[LearningBehavior]) -> list[dict[str, int | float | str]]:
    bucketed: dict[str, dict[str, int]] = {}
    for behavior in behaviors:
        version = extract_note_value(behavior.note, "strategy_version") or "unknown"
        day = behavior.created_at.strftime("%Y-%m-%d")
        key = f"{day}|{version}"
        row = bucketed.setdefault(key, {"exposure": 0, "complete": 0, "negative": 0})
        if behavior.event_type == "resource_exposure":
            row["exposure"] += 1
        if behavior.event_type == "resource_complete":
            row["complete"] += 1
        if behavior.event_type in {"resource_too_hard", "resource_too_easy", "resource_irrelevant", "resource_format_dislike", "resource_skip"}:
            row["negative"] += 1
    result = []
    for key, row in sorted(bucketed.items())[-30:]:
        day, version = key.split("|", 1)
        result.append(
            {
                "date": day,
                "strategy_version": version,
                "exposure": row["exposure"],
                "complete_rate": percent(row["complete"], row["exposure"]),
                "negative_rate": percent(row["negative"], row["exposure"]),
            }
        )
    return result


def extract_note_value(note: str, key: str) -> str:
    prefix = f"{key}="
    for part in (note or "").replace("；", ";").split(";"):
        part = part.strip()
        if part.startswith(prefix):
            return part[len(prefix) :].strip()
    return ""


def safe_rate(part: int, total: int) -> float:
    return part / total if total > 0 else 0


def two_proportion_z_score(control_success: int, control_total: int, experiment_success: int, experiment_total: int) -> float | None:
    if control_total < 5 or experiment_total < 5:
        return None
    p1 = control_success / control_total
    p2 = experiment_success / experiment_total
    pooled = (control_success + experiment_success) / (control_total + experiment_total)
    standard_error = math.sqrt(pooled * (1 - pooled) * (1 / control_total + 1 / experiment_total))
    if standard_error == 0:
        return None
    return (p2 - p1) / standard_error
