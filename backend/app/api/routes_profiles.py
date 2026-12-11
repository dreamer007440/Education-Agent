import json
import asyncio
from collections.abc import Iterator

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.routes_auth import get_current_user_optional
from app.db.session import get_db
from app.models import StudentProfile, UserAccount
from app.schemas.student_profile import ProfileCreate, ProfileRead
from app.services.profile_service import create_student_profile
from app.services.access_control import ensure_profile_access
from app.services.llm_service import is_llm_available, iter_chat_completion_tokens

router = APIRouter()


AI_ADVICE_MODELS = [
    {"id": "spark-x1", "label": "讯飞星火 X1"},
    {"id": "spark-max", "label": "讯飞星火 Max"},
    {"id": "deepseek", "label": "DeepSeek"},
    {"id": "qwen", "label": "通义千问"},
    {"id": "glm", "label": "智谱 GLM"},
    {"id": "local-rules", "label": "本地规则分析"},
]


class ProfileAiAdviceRequest(BaseModel):
    model: str = "spark-x1"


def _safe_json_loads(raw: str, fallback):
    try:
        parsed = json.loads(raw or "")
        return parsed if parsed is not None else fallback
    except json.JSONDecodeError:
        return fallback


def _profile_prompt(profile: StudentProfile, requested_model: str) -> tuple[str, str]:
    mastery = _safe_json_loads(profile.mastery_snapshot_json, [])
    behavior = _safe_json_loads(profile.behavior_summary_json, [])
    recommended_actions = _safe_json_loads(profile.recommended_actions_json, [])
    risk_alerts = _safe_json_loads(profile.risk_alerts_json, [])

    system_prompt = (
        "你是一个面向软件工程学习平台的学生画像分析助手。"
        "请基于学生画像输出清晰、可解释、可执行的中文建议，避免空泛鼓励。"
        "输出必须极简，便于学生一眼抓重点。"
        "只输出 4 条建议，每条以“- ”开头，每条 45 到 70 个中文字符。"
        "每条建议包含：关键结论 + 一句行动建议。不要输出标题、编号、长段解释、字段名或英文路径。"
    )
    user_prompt = json.dumps(
        {
            "requested_model": requested_model,
            "profile": {
                "major": profile.major,
                "grade": profile.grade,
                "learning_goal": profile.learning_goal,
                "foundation_level": profile.foundation_level,
                "weak_points": profile.weak_points,
                "common_mistakes": profile.common_mistakes,
                "coding_ability": profile.coding_ability,
                "learning_preference": profile.learning_preference,
                "weekly_hours": profile.weekly_hours,
                "cognitive_style": profile.cognitive_style,
                "attention_span": profile.attention_span,
                "preferred_modality": profile.preferred_modality,
                "practice_preference": profile.practice_preference,
                "self_regulation_level": profile.self_regulation_level,
                "emotion_risk": profile.emotion_risk,
                "current_focus": profile.current_focus,
                "profile_summary": profile.profile_summary,
                "dynamic_insight": profile.dynamic_insight,
                "mastery_snapshot": mastery,
                "behavior_summary": behavior,
                "recommended_actions": recommended_actions,
                "risk_alerts": risk_alerts,
            },
            "requirements": [
                "第一条说明优势或当前状态",
                "第二条指出最主要风险",
                "第三条给出未来一周行动",
                "第四条给出资源或复测建议",
                "如果样本不足，只用一句话提示置信度偏低",
                "不要编造不存在的学习记录",
            ],
        },
        ensure_ascii=False,
    )
    return system_prompt, user_prompt


def _local_advice_chunks(profile: StudentProfile, requested_model: str) -> Iterator[str]:
    weak_points = [item.strip() for item in profile.weak_points.replace("，", ",").replace("、", ",").split(",") if item.strip()]
    primary_weak = weak_points[0] if weak_points else "当前薄弱点"
    focus = profile.current_focus or primary_weak
    risk = "偏高" if "高" in profile.emotion_risk or "high" in profile.emotion_risk.lower() else "可控"
    hours = max(int(profile.weekly_hours or 0), 0)
    cadence = "拆成 3 次短练习" if hours < 5 else "安排 2 次复盘和 2 次练习"

    chunks = [
        f"- 当前目标聚焦「{profile.learning_goal}」，学习重点是「{focus}」，建议先围绕一个主线推进。\n",
        f"- 主要风险在「{primary_weak}」，状态风险{risk}，不要继续堆资源，先修正高频错因。\n",
        f"- 未来一周按每周 {hours} 小时节奏，{cadence}，每次练完记录错因和掌握变化。\n",
        f"- 资源优先选择「{profile.preferred_modality}」形式，完成后用阶段测或复测验证是否真正掌握。\n",
    ]
    yield from chunks


def _sse(event_type: str, data: dict) -> str:
    return f"event: {event_type}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.get("", response_model=list[ProfileRead])
def list_profiles(
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    query = db.query(StudentProfile)
    if current_user is not None and current_user.role == "student":
        query = query.filter(
            (StudentProfile.user_id == current_user.id) | (StudentProfile.user_id.is_(None))
        )
    return query.order_by(StudentProfile.id.asc()).all()


@router.post("", response_model=ProfileRead)
def create_profile(
    payload: ProfileCreate,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    user_id = current_user.id if current_user is not None and current_user.role == "student" else None
    return create_student_profile(db, payload, user_id=user_id)


@router.get("/{profile_id}/update-timeline")
def get_update_timeline(
    profile_id: int,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    ensure_profile_access(db, profile_id, current_user)
    profile = db.query(StudentProfile).filter(StudentProfile.id == profile_id).first()
    if not profile:
        return {"timeline": []}

    timeline = json.loads(profile.update_timeline_json or "[]")
    return {"timeline": timeline[-10:]}


@router.post("/{profile_id}/ai-advice/stream")
async def stream_profile_ai_advice(
    profile_id: int,
    payload: ProfileAiAdviceRequest,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    ensure_profile_access(db, profile_id, current_user)
    profile = db.query(StudentProfile).filter(StudentProfile.id == profile_id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found.")

    requested_model = payload.model.strip() or "spark-x1"
    model_ids = {item["id"] for item in AI_ADVICE_MODELS}
    if requested_model not in model_ids:
        requested_model = "spark-x1"

    async def event_generator():
        yield _sse("progress", {"stage": "profile", "message": "正在读取画像字段与学习证据"})
        await asyncio.sleep(0)

        llm_available = is_llm_available() and requested_model != "local-rules"
        yield _sse(
            "meta",
            {
                "requested_model": requested_model,
                "mode": "llm_stream" if llm_available else "local_rules",
                "fallback": not llm_available,
                "message": "已连接真实模型，正在生成建议" if llm_available else "未配置真实模型密钥，使用本地规则生成建议",
                "models": AI_ADVICE_MODELS,
            },
        )
        await asyncio.sleep(0)

        yield _sse("progress", {"stage": "analysis", "message": "正在生成画像分析与行动建议"})
        await asyncio.sleep(0)

        if llm_available:
            system_prompt, user_prompt = _profile_prompt(profile, requested_model)
            emitted = False
            for token in iter_chat_completion_tokens(system_prompt, user_prompt, temperature=0.25):
                emitted = True
                yield _sse("token", {"content": token})
                await asyncio.sleep(0)
            if not emitted:
                yield _sse(
                    "progress",
                    {"stage": "fallback", "message": "模型流式返回为空，已切换为本地规则分析"},
                )
                await asyncio.sleep(0)
                for chunk in _local_advice_chunks(profile, requested_model):
                    yield _sse("token", {"content": chunk})
                    await asyncio.sleep(0.03)
        else:
            for chunk in _local_advice_chunks(profile, requested_model):
                yield _sse("token", {"content": chunk})
                await asyncio.sleep(0.03)

        yield _sse("done", {"ok": True})

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
