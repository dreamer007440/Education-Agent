from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.routes_auth import get_current_user_optional
from app.db.session import get_db
from app.models import UserAccount
from app.models import StudentProfile
from app.schemas.profile_ai import (
    ProfileConversationCreateResponse,
    ProfileConversationRequest,
    ProfileConversationResponse,
    ProfileConversationRoundRequest,
    ProfileConversationRoundResponse,
    ProfileFieldChangeRead,
)
from app.schemas.student_profile import ProfileCreate
from app.services.profile_service import (
    build_dynamic_profile_insight,
    build_profile_summary,
    calculate_profile_completeness_from_dict,
    create_student_profile,
    extract_profile_from_conversation_with_meta,
    find_low_confidence_fields,
    generate_follow_up_suggestions,
    merge_profile_signals,
)

router = APIRouter()


PROFILE_LABELS = {
    "major": "专业",
    "grade": "年级",
    "learning_goal": "学习目标",
    "foundation_level": "基础水平",
    "weak_points": "薄弱点",
    "learning_preference": "学习偏好",
    "weekly_hours": "每周投入时间",
    "common_mistakes": "常见错误",
    "coding_ability": "编程能力",
    "cognitive_style": "认知风格",
    "attention_span": "注意力时长",
    "preferred_modality": "资源形式偏好",
    "practice_preference": "练习偏好",
    "self_regulation_level": "自我管理水平",
    "emotion_risk": "情绪风险",
    "current_focus": "当前学习重点",
}

PROFILE_CREATE_BASELINE = {
    "major": "Computer Science",
    "grade": "Sophomore",
    "learning_goal": "",
    "foundation_level": "",
    "weak_points": "",
    "learning_preference": "",
    "weekly_hours": 0,
    "common_mistakes": "",
    "coding_ability": "",
    "cognitive_style": "structured and example-driven",
    "attention_span": "30-40 minutes",
    "preferred_modality": "text + diagram",
    "practice_preference": "progressive practice",
    "self_regulation_level": "medium",
    "emotion_risk": "low",
    "current_focus": "",
}


@router.post("/conversation", response_model=ProfileConversationResponse)
def parse_profile_conversation(payload: ProfileConversationRequest, db: Session = Depends(get_db)):
    latest_profile = db.query(StudentProfile).order_by(StudentProfile.id.desc()).first()
    extracted, field_confidence, extraction_mode, extraction_note = extract_profile_from_conversation_with_meta(
        payload.conversation_text, latest_profile
    )
    latest_data = {field: getattr(latest_profile, field) for field in PROFILE_LABELS} if latest_profile else None
    merged = merge_profile_signals(latest_data, extracted)
    normalized_payload = ProfileCreate(course_id=payload.course_id, **merged)
    summary = build_profile_summary(normalized_payload)
    dynamic_insight, recommended_actions, risk_alerts, _, _ = build_dynamic_profile_insight(normalized_payload)

    update_log: list[ProfileFieldChangeRead] = []
    for field, label in PROFILE_LABELS.items():
        previous = getattr(latest_profile, field, "") if latest_profile else ""
        current = extracted.get(field, "")
        if str(previous) != str(current):
            update_log.append(
                ProfileFieldChangeRead(
                    field=field,
                    label=label,
                    previous=str(previous),
                    current=str(current),
                )
            )

    return ProfileConversationResponse(
        extracted_profile=extracted,
        profile_summary=summary,
        dynamic_insight=dynamic_insight,
        recommended_actions=recommended_actions,
        risk_alerts=risk_alerts,
        update_log=update_log,
        extraction_mode=extraction_mode,
        field_confidence=field_confidence,
        extraction_note=extraction_note,
    )


@router.post("/conversation/create", response_model=ProfileConversationCreateResponse)
def create_profile_from_conversation(
    payload: ProfileConversationRequest,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    """仅依据自然语言自述抽取画像并立即创建新画像（不与上一条画像做字段合并）。"""
    extracted, field_confidence, extraction_mode, extraction_note = extract_profile_from_conversation_with_meta(
        payload.conversation_text, None
    )
    merged = merge_profile_signals(None, extracted)
    normalized_payload = ProfileCreate(course_id=payload.course_id, **merged)
    summary = build_profile_summary(normalized_payload)
    dynamic_insight, recommended_actions, risk_alerts, _, _ = build_dynamic_profile_insight(normalized_payload)

    baseline_data = {"course_id": payload.course_id, **PROFILE_CREATE_BASELINE}
    update_log: list[ProfileFieldChangeRead] = []
    for field, label in PROFILE_LABELS.items():
        previous = str(baseline_data.get(field, ""))
        current = str(getattr(normalized_payload, field))
        if previous != current:
            update_log.append(
                ProfileFieldChangeRead(
                    field=field,
                    label=label,
                    previous=previous,
                    current=current,
                )
            )

    user_id = current_user.id if current_user is not None and current_user.role == "student" else None
    created = create_student_profile(db, normalized_payload, user_id=user_id)

    return ProfileConversationCreateResponse(
        extracted_profile=extracted,
        profile_summary=summary,
        dynamic_insight=dynamic_insight,
        recommended_actions=recommended_actions,
        risk_alerts=risk_alerts,
        update_log=update_log,
        extraction_mode=extraction_mode,
        field_confidence=field_confidence,
        extraction_note=extraction_note,
        created_profile_id=created.id,
        created_profile=created,
    )


# ---------- 单轮对话解析（用于实时预览） ----------


@router.post("/conversation/round", response_model=ProfileConversationRoundResponse)
def parse_conversation_round(
    payload: ProfileConversationRoundRequest,
    db: Session = Depends(get_db),
):
    """单轮对话解析，支持实时预览和追问建议。"""
    # 调用现有的提取函数
    extracted, field_confidence, extraction_mode, extraction_note = extract_profile_from_conversation_with_meta(
        payload.conversation_text, None
    )

    # 计算画像完整度
    completeness_score = calculate_profile_completeness_from_dict(extracted)

    # 生成画像摘要
    normalized_payload = ProfileCreate(course_id=payload.course_id, **extracted)
    profile_summary = build_profile_summary(normalized_payload)

    # 找出低置信度字段
    low_confidence_fields = find_low_confidence_fields(field_confidence)

    # 生成追问建议
    follow_up_suggestions = generate_follow_up_suggestions(
        extracted, field_confidence, payload.current_round
    )

    return ProfileConversationRoundResponse(
        extracted_profile=extracted,
        profile_summary=profile_summary,
        field_confidence=field_confidence,
        follow_up_suggestions=follow_up_suggestions,
        low_confidence_fields=low_confidence_fields,
        extraction_mode=extraction_mode,
        extraction_note=extraction_note,
        completeness_score=completeness_score,
    )
