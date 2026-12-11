import json
from datetime import datetime
from typing import TYPE_CHECKING

from app.schemas.student_profile import ProfileCreate
from app.services.llm_service import chat_completion_with_meta, is_llm_available, parse_json_response

if TYPE_CHECKING:
    from sqlalchemy.orm import Session

    from app.models import StudentProfile


EXTRACT_PROFILE_FIELD_KEYS: tuple[str, ...] = (
    "major",
    "grade",
    "learning_goal",
    "foundation_level",
    "weak_points",
    "learning_preference",
    "weekly_hours",
    "common_mistakes",
    "coding_ability",
    "cognitive_style",
    "attention_span",
    "preferred_modality",
    "practice_preference",
    "self_regulation_level",
    "emotion_risk",
    "current_focus",
)


def _foundation_level_zh(level: str) -> str:
    mapping = {"beginner": "初级", "intermediate": "中级", "advanced": "高级"}
    return mapping.get(level, level)


def build_profile_summary(payload: ProfileCreate) -> str:
    focus = payload.current_focus or payload.weak_points
    return (
        f"{payload.grade}{payload.major}学生，学习目标为{payload.learning_goal}。"
        f"知识基础：{_foundation_level_zh(payload.foundation_level)}；薄弱点：{payload.weak_points}。"
        f"学习偏好：{payload.learning_preference}；偏好形式：{payload.preferred_modality}。"
        f"每周可投入 {payload.weekly_hours} 小时；编程能力：{payload.coding_ability}。"
        f"常见错误：{payload.common_mistakes}；当前重点：{focus}。"
    )


def derive_risk_tags(payload: ProfileCreate, completeness: int | None = None) -> list[str]:
    tags: list[str] = []
    if payload.foundation_level == "beginner":
        tags.append("foundation_gap")
    if payload.self_regulation_level == "low":
        tags.append("self_regulation_risk")
    if payload.emotion_risk in {"medium", "high"}:
        tags.append("emotion_risk")
    if (completeness or 100) < 75:
        tags.append("insufficient_profile_signal")
    if "diagram" in payload.preferred_modality.lower() or "visual" in payload.learning_preference.lower():
        tags.append("visual_preference")
    if "code" in payload.preferred_modality.lower() or "debug" in payload.practice_preference.lower():
        tags.append("practice_first")
    return tags


def extract_profile_from_conversation(conversation_text: str, latest_profile=None) -> dict[str, str | int]:
    text = conversation_text.lower()
    base = {
        "major": getattr(latest_profile, "major", "软件工程"),
        "grade": getattr(latest_profile, "grade", "大三"),
        "learning_goal": getattr(latest_profile, "learning_goal", "准备期末考试并巩固核心概念"),
        "foundation_level": getattr(latest_profile, "foundation_level", "intermediate"),
        "weak_points": getattr(latest_profile, "weak_points", "二叉树遍历、图最短路径"),
        "learning_preference": getattr(latest_profile, "learning_preference", "例题驱动与可视化讲解"),
        "weekly_hours": getattr(latest_profile, "weekly_hours", 8),
        "common_mistakes": getattr(latest_profile, "common_mistakes", "混淆递归边界条件"),
        "coding_ability": getattr(latest_profile, "coding_ability", "基础到中级"),
        "cognitive_style": getattr(latest_profile, "cognitive_style", "结构化与例题驱动"),
        "attention_span": getattr(latest_profile, "attention_span", "30-40分钟"),
        "preferred_modality": getattr(latest_profile, "preferred_modality", "文字+图解"),
        "practice_preference": getattr(latest_profile, "practice_preference", "渐进式练习"),
        "self_regulation_level": getattr(latest_profile, "self_regulation_level", "medium"),
        "emotion_risk": getattr(latest_profile, "emotion_risk", "low"),
        "current_focus": getattr(latest_profile, "current_focus", "二叉树遍历与图论练习"),
    }

    foundation_keywords = {
        "advanced": ["advanced", "strong foundation", "solid foundation", "熟练", "扎实"],
        "intermediate": ["intermediate", "average", "一般", "中等"],
        "beginner": ["beginner", "weak foundation", "new to", "基础薄弱", "刚学"],
    }
    for level, keywords in foundation_keywords.items():
        if any(keyword in text for keyword in keywords):
            base["foundation_level"] = level
            break

    if "computer" in text or "计算机" in text:
        base["major"] = "计算机科学"
    elif "software" in text or "软件" in text:
        base["major"] = "软件工程"
    elif "ai" in text or "人工智能" in text:
        base["major"] = "人工智能"

    if "freshman" in text or "大一" in text:
        base["grade"] = "大一"
    elif "sophomore" in text or "大二" in text:
        base["grade"] = "大二"
    elif "junior" in text or "大三" in text:
        base["grade"] = "大三"
    elif "senior" in text or "大四" in text:
        base["grade"] = "大四"

    for hours in range(4, 21):
        if f"{hours} hour" in text or f"{hours}小时" in text or f"每周{hours}" in text:
            base["weekly_hours"] = hours
            break

    topic_map = {
        "二叉树遍历": ["tree", "二叉树", "遍历", "递归"],
        "图最短路径": ["graph", "图", "最短路径", "dijkstra"],
        "排序复杂度分析": ["sorting", "排序", "复杂度"],
        "栈与队列": ["stack", "queue", "栈", "队列"],
        "动态规划": ["dynamic programming", "dp", "动态规划"],
    }
    matched_topics = [topic for topic, keywords in topic_map.items() if any(keyword in text for keyword in keywords)]
    if matched_topics:
        base["weak_points"] = "、".join(matched_topics[:3])
        base["current_focus"] = f"专项修复{matched_topics[0]}"

    if "visual" in text or "图" in text or "mindmap" in text:
        base["learning_preference"] = "可视化讲解与结构化图解"
        base["preferred_modality"] = "图解+卡片"
        base["cognitive_style"] = "视觉优先与结构先行"
    elif "code" in text or "实操" in text or "编程" in text:
        base["learning_preference"] = "代码驱动与实操优先"
        base["preferred_modality"] = "代码+讲解"
        base["practice_preference"] = "动手调试"
    elif "example" in text or "案例" in text:
        base["learning_preference"] = "例题驱动与分步讲解"
        base["cognitive_style"] = "例题优先"

    if "interview" in text or "面试" in text:
        base["learning_goal"] = "准备编程面试并增强问题求解信心"
    elif "final exam" in text or "期末" in text:
        base["learning_goal"] = "准备期末考试并巩固核心概念"
    elif "project" in text or "项目" in text:
        base["learning_goal"] = "支撑课程项目并提升实现能力"

    if "pointer" in text or "指针" in text:
        base["common_mistakes"] = "混淆指针、递归出口与边界条件"
    elif "complexity" in text or "复杂度" in text:
        base["common_mistakes"] = "误判时间复杂度并选错算法模式"

    if "strong coding" in text or "熟练" in text or "代码能力强" in text:
        base["coding_ability"] = "中级到高级"
    elif "basic" in text or "基础编程" in text:
        base["coding_ability"] = "基础到中级"

    if "attention" in text or "分心" in text:
        base["attention_span"] = "20-30分钟"
    elif "focused" in text or "专注" in text:
        base["attention_span"] = "45-60分钟"

    if "self-discipline" in text or "自律" in text:
        base["self_regulation_level"] = "high"
    elif "procrast" in text or "拖延" in text:
        base["self_regulation_level"] = "low"

    if "stress" in text or "焦虑" in text or "紧张" in text:
        base["emotion_risk"] = "medium"

    return base


def calculate_profile_completeness(profile_data: dict[str, str | int]) -> int:
    filled = 0
    for field in EXTRACT_PROFILE_FIELD_KEYS:
        value = profile_data.get(field, "")
        if isinstance(value, str) and value.strip():
            filled += 1
        elif isinstance(value, int) and value > 0:
            filled += 1
    return round((filled / len(EXTRACT_PROFILE_FIELD_KEYS)) * 100)


def build_dynamic_profile_insight(payload: ProfileCreate) -> tuple[str, list[str], list[str], str, str]:
    focus = payload.current_focus or payload.weak_points
    completeness = calculate_profile_completeness(payload.model_dump())
    risk_tags = derive_risk_tags(payload, completeness)
    recommended_actions = [
        f"围绕「{focus}」保持学习闭环：先讲解，再练习，最后用简短测验验证。",
        f"将每周 {payload.weekly_hours} 小时拆分为与专注时长（{payload.attention_span}）匹配的短时段学习。",
        f"优先使用{payload.preferred_modality}形式资源，并保持与{payload.practice_preference}一致的练习节奏。",
    ]
    risk_alerts: list[str] = []
    if "foundation_gap" in risk_tags:
        risk_alerts.append("基础知识偏弱，建议在推进阶段前补充一轮复习资源。")
    if "emotion_risk" in risk_tags:
        risk_alerts.append("存在情绪或压力风险，建议缩短单次任务时长并增加正向反馈。")
    if "self_regulation_risk" in risk_tags:
        risk_alerts.append("自我管理能力偏弱，建议使用更短任务并设置明确的完成检查点。")
    if "insufficient_profile_signal" in risk_tags:
        risk_alerts.append("画像完整度仍偏低，建议在大幅重规划前收集更多学习行为数据。")

    mastery_snapshot = json.dumps(
        [
            {"label": "概念理解", "value": 58 if payload.foundation_level == "intermediate" else 42},
            {"label": "代码执行", "value": 64 if "高级" in payload.coding_ability or "advanced" in payload.coding_ability else 48},
            {"label": "薄弱点修复", "value": 38},
        ],
        ensure_ascii=False,
    )
    behavior_summary = json.dumps(
        [
            f"当前重点：{focus}",
            f"偏好形式：{payload.preferred_modality}",
            f"练习风格：{payload.practice_preference}",
            f"风险标签：{'、'.join(risk_tags) if risk_tags else '无'}",
        ],
        ensure_ascii=False,
    )
    insight = (
        f"当前学习「{focus}」时，采用{payload.preferred_modality}形式效果最佳。"
        f"建议以{payload.attention_span}为单次学习节奏，配合{payload.practice_preference}持续巩固。"
    )
    return insight, recommended_actions, risk_alerts, mastery_snapshot, behavior_summary


def merge_profile_signals(
    latest_profile: dict[str, str | int] | None, extracted_profile: dict[str, str | int]
) -> dict[str, str | int]:
    if not latest_profile:
        return extracted_profile
    merged = dict(latest_profile)
    for key, value in extracted_profile.items():
        if isinstance(value, str):
            if value.strip():
                merged[key] = value
        elif value is not None:
            merged[key] = value
    return merged


def _strip_json_fence(content: str) -> str:
    s = content.strip()
    if not s.startswith("```"):
        return s
    lines = s.split("\n")
    if lines and lines[0].startswith("```"):
        lines = lines[1:]
    if lines and lines[-1].strip() == "```":
        lines = lines[:-1]
    return "\n".join(lines).strip()


def _clamp01(value: object) -> float | None:
    try:
        x = float(value)
    except (TypeError, ValueError):
        return None
    return max(0.0, min(1.0, x))


def _normalize_tristate(value: object, fallback: str, allowed: tuple[str, ...]) -> str:
    if value is None:
        return fallback
    v = str(value).strip().lower()
    return v if v in allowed else fallback


def _normalize_llm_fields(
    raw_fields: dict[str, object], rule_fallback: dict[str, str | int]
) -> dict[str, str | int]:
    out: dict[str, str | int] = {}
    for key in EXTRACT_PROFILE_FIELD_KEYS:
        raw = raw_fields.get(key)
        fb = rule_fallback.get(key, "")
        if raw is None or (isinstance(raw, str) and not str(raw).strip()):
            out[key] = fb
            continue
        if key == "weekly_hours":
            try:
                n = int(float(str(raw)))
                out[key] = max(1, min(40, n))
            except (ValueError, TypeError):
                out[key] = fb
        elif key == "foundation_level":
            v = str(raw).strip().lower()
            out[key] = v if v in ("beginner", "intermediate", "advanced") else str(fb)
        elif key in ("self_regulation_level", "emotion_risk"):
            out[key] = _normalize_tristate(raw, str(fb), ("low", "medium", "high"))
        else:
            out[key] = str(raw).strip()
    return out


def _normalize_confidence_map(raw: object) -> dict[str, float]:
    if not isinstance(raw, dict):
        return {}
    out: dict[str, float] = {}
    for key in EXTRACT_PROFILE_FIELD_KEYS:
        if key not in raw:
            continue
        c = _clamp01(raw.get(key))
        if c is not None:
            out[key] = round(c, 3)
    return out


def extract_profile_from_conversation_with_meta(
    conversation_text: str,
    latest_profile=None,
) -> tuple[dict[str, str | int], dict[str, float], str, str | None]:
    rule_profile = extract_profile_from_conversation(conversation_text, latest_profile)
    if not is_llm_available():
        return rule_profile, {}, "rules_fallback", "llm_not_available"

    system_prompt = (
        "You are a learner portrait extraction agent for higher education. Return strict JSON only with keys "
        "'fields' and 'confidence'. Fields must only contain: "
        + ", ".join(EXTRACT_PROFILE_FIELD_KEYS)
        + ". Confidence values must be between 0 and 1."
    )
    user_prompt = f"Learner self-description:\n{conversation_text[:12000]}"

    llm_result = chat_completion_with_meta(system_prompt, user_prompt, temperature=0.12)
    raw_content = llm_result.get("content")
    if not raw_content or not isinstance(raw_content, str):
        note = str(llm_result.get("error") or "empty_llm_content")
        return rule_profile, {}, "rules_fallback", note

    parsed = parse_json_response(_strip_json_fence(raw_content))
    if not parsed.get("ok") or not isinstance(parsed.get("data"), dict):
        note = str(parsed.get("error") or "json_parse_failed")
        return rule_profile, {}, "rules_fallback", note

    data = parsed["data"]
    fields_obj = data.get("fields")
    if not isinstance(fields_obj, dict):
        return rule_profile, {}, "rules_fallback", "missing_fields_object"

    normalized = _normalize_llm_fields(fields_obj, rule_profile)
    conf = _normalize_confidence_map(data.get("confidence"))
    return normalized, conf, "llm", None


# ---------- 追问建议生成 ----------

# 低置信度阈值
LOW_CONFIDENCE_THRESHOLD = 0.6

# 追问建议模板
FOLLOW_UP_TEMPLATES: dict[str, list[str]] = {
    "major": [
        "你具体是哪个专业方向？比如软件工程、计算机科学还是人工智能？",
        "能否告诉我你的专业全称？",
    ],
    "grade": [
        "你现在是大几？大一、大二、大三还是大四？",
        "你目前的年级是？",
    ],
    "learning_goal": [
        "你学习这门课程的主要目标是什么？是准备考试、面试还是做项目？",
        "你希望达到什么样的学习成果？",
    ],
    "foundation_level": [
        "你对这门课的基础掌握程度如何？是刚入门、有一定基础还是已经很熟练了？",
        "能描述一下你的知识基础水平吗？",
    ],
    "weak_points": [
        "你觉得哪些知识点是你比较薄弱的？",
        "有没有哪些内容是你特别想加强的？",
    ],
    "learning_preference": [
        "你更喜欢什么样的学习方式？比如看例子、做练习、看图解还是看视频？",
        "哪种学习形式对你来说最有效？",
    ],
    "weekly_hours": [
        "你每周大概能投入多少时间在这门课上？",
        "你计划每周花几个小时学习？",
    ],
    "common_mistakes": [
        "你在学习过程中经常犯哪些错误？",
        "有没有什么常见的误区或困惑？",
    ],
    "coding_ability": [
        "你的编程能力如何？是初学者、中级还是高级水平？",
        "能描述一下你的编程经验吗？",
    ],
    "preferred_modality": [
        "你更喜欢哪种学习资源形式？文字、图解、代码案例还是视频？",
        "什么样的学习材料对你最有帮助？",
    ],
    "practice_preference": [
        "你更喜欢什么样的练习方式？边学边练还是学完再练？",
        "你喜欢做练习题、调试代码还是做项目？",
    ],
    "current_focus": [
        "你当前最想优先解决的知识点是什么？",
        "你现在最想攻克哪个部分？",
    ],
}


def calculate_profile_completeness_from_dict(profile_data: dict[str, str | int]) -> int:
    """从字典计算画像完整度分数（0-100）。"""
    filled = 0
    for key in EXTRACT_PROFILE_FIELD_KEYS:
        value = profile_data.get(key, "")
        if isinstance(value, str) and value.strip():
            filled += 1
        elif isinstance(value, int) and value > 0:
            filled += 1
    return round((filled / len(EXTRACT_PROFILE_FIELD_KEYS)) * 100)


def find_low_confidence_fields(field_confidence: dict[str, float]) -> list[str]:
    """找出置信度低于阈值的字段。"""
    return [
        field
        for field, confidence in field_confidence.items()
        if confidence < LOW_CONFIDENCE_THRESHOLD
    ]


def generate_follow_up_suggestions(
    extracted_profile: dict[str, str | int],
    field_confidence: dict[str, float],
    current_round: int,
) -> list[str]:
    """根据抽取结果和置信度生成追问建议。"""
    suggestions: list[str] = []
    low_confidence_fields = find_low_confidence_fields(field_confidence)

    # 优先追问低置信度字段
    for field in low_confidence_fields:
        if field in FOLLOW_UP_TEMPLATES and len(suggestions) < 3:
            suggestions.append(FOLLOW_UP_TEMPLATES[field][0])

    # 如果追问不足，根据当前轮次和已抽取信息补充
    if len(suggestions) < 3:
        # 检查关键字段是否为空
        key_fields = ["weak_points", "learning_goal", "learning_preference"]
        for field in key_fields:
            value = extracted_profile.get(field)
            # 修复：正确处理 int 类型字段（如 weekly_hours=0）
            is_empty = value is None or (isinstance(value, str) and not value.strip()) or (isinstance(value, int) and value <= 0)
            if is_empty and len(suggestions) < 3:
                if field in FOLLOW_UP_TEMPLATES:
                    suggestions.append(FOLLOW_UP_TEMPLATES[field][0])

    # 根据轮次调整追问策略
    if current_round == 1 and len(suggestions) == 0:
        # 第一轮如果没有低置信度字段，追问学习偏好
        suggestions.append("你更喜欢什么样的学习方式？比如看例子、做练习、看图解还是看视频？")
    elif current_round == 2 and len(suggestions) == 0:
        # 第二轮追问薄弱点和目标
        suggestions.append("你觉得哪些知识点是你比较薄弱的？")
    elif current_round >= 3 and len(suggestions) == 0:
        # 第三轮及以后追问学习目标和投入时间
        suggestions.append("你学习这门课程的主要目标是什么？是准备考试、面试还是做项目？")

    return suggestions[:3]  # 最多返回3个追问建议


def create_student_profile(db: "Session", payload: ProfileCreate, user_id: int | None = None) -> "StudentProfile":
    from app.models import StudentProfile
    from app.services.generation_service import generate_learning_package

    dynamic_insight, recommended_actions, risk_alerts, mastery_snapshot, behavior_summary = build_dynamic_profile_insight(
        payload
    )
    profile = StudentProfile(
        **payload.model_dump(),
        user_id=user_id,
        mastery_snapshot_json=mastery_snapshot,
        behavior_summary_json=behavior_summary,
        dynamic_insight=dynamic_insight,
        recommended_actions_json=json.dumps(recommended_actions, ensure_ascii=False),
        risk_alerts_json=json.dumps(risk_alerts, ensure_ascii=False),
        profile_summary=build_profile_summary(payload),
    )
    db.add(profile)
    db.commit()
    db.refresh(profile)
    generate_learning_package(db, profile)
    db.refresh(profile)
    return profile


def update_profile_from_behavior(
    db: "Session",
    profile: "StudentProfile",
    *,
    event_type: str,
    stage: int,
    score: int | None,
    engagement_level: str,
    note: str,
) -> dict[str, object]:
    changed_fields: list[str] = []
    normalized_note = (note or "").strip()
    low_score = score is not None and score < 60
    high_score = score is not None and score >= 85
    old_version = int(profile.profile_version or 1)

    old_values = {
        "current_focus": profile.current_focus or "",
        "common_mistakes": profile.common_mistakes or "",
        "self_regulation_level": profile.self_regulation_level or "medium",
        "weekly_hours": int(profile.weekly_hours or 0),
        "emotion_risk": profile.emotion_risk or "low",
        "weak_points": profile.weak_points or "",
        "preferred_modality": profile.preferred_modality or "text + diagram",
        "foundation_level": profile.foundation_level or "intermediate",
    }

    if normalized_note:
        profile.current_focus = normalized_note[:200]
    elif low_score:
        profile.current_focus = f"Stage {stage} remediation for {event_type}"
    elif high_score and old_values["current_focus"]:
        profile.current_focus = f"Advance from {old_values['current_focus'][:80]}"

    if profile.current_focus != old_values["current_focus"]:
        changed_fields.append("current_focus")

    if normalized_note and normalized_note not in old_values["common_mistakes"]:
        profile.common_mistakes = f"{old_values['common_mistakes']}; {normalized_note}".strip("; ").strip()
        changed_fields.append("common_mistakes")
    elif low_score and "recent low-score quiz" not in old_values["common_mistakes"]:
        profile.common_mistakes = f"{old_values['common_mistakes']}; recent low-score quiz".strip("; ").strip()
        changed_fields.append("common_mistakes")

    if low_score and profile.current_focus and profile.current_focus not in old_values["weak_points"]:
        profile.weak_points = f"{old_values['weak_points']}, {profile.current_focus}".strip(", ")
        changed_fields.append("weak_points")

    lowered_note = normalized_note.lower()
    if any(token in lowered_note for token in ("diagram", "visual", "图")) and old_values["preferred_modality"] != "diagram + card":
        profile.preferred_modality = "diagram + card"
        changed_fields.append("preferred_modality")
    elif any(token in lowered_note for token in ("code", "debug", "编程")) and old_values["preferred_modality"] != "code + walkthrough":
        profile.preferred_modality = "code + walkthrough"
        changed_fields.append("preferred_modality")

    if engagement_level == "low" and old_values["self_regulation_level"] != "low":
        profile.self_regulation_level = "low"
        changed_fields.append("self_regulation_level")
    elif engagement_level == "high" and old_values["self_regulation_level"] == "low":
        profile.self_regulation_level = "medium"
        changed_fields.append("self_regulation_level")

    if low_score and old_values["emotion_risk"] == "low":
        profile.emotion_risk = "medium"
        changed_fields.append("emotion_risk")
    elif high_score and old_values["emotion_risk"] == "medium":
        profile.emotion_risk = "low"
        changed_fields.append("emotion_risk")

    if engagement_level == "high" and high_score:
        profile.weekly_hours = min(40, max(1, old_values["weekly_hours"] + 1))
    elif engagement_level == "low" and low_score:
        profile.weekly_hours = max(1, old_values["weekly_hours"] - 1)
    if int(profile.weekly_hours) != old_values["weekly_hours"]:
        changed_fields.append("weekly_hours")

    if low_score and old_values["foundation_level"] == "advanced":
        profile.foundation_level = "intermediate"
        changed_fields.append("foundation_level")
    elif low_score and old_values["foundation_level"] == "intermediate":
        profile.foundation_level = "beginner"
        changed_fields.append("foundation_level")
    elif high_score and old_values["foundation_level"] == "beginner":
        profile.foundation_level = "intermediate"
        changed_fields.append("foundation_level")

    if changed_fields:
        # Record update history in timeline
        timeline = json.loads(profile.update_timeline_json or "[]")
        timeline.append({
            "timestamp": datetime.now().isoformat(),
            "event_type": event_type,
            "changed_fields": changed_fields,
            "summary": f"学习行为触发画像更新：{', '.join(changed_fields)}",
            "score": score,
            "engagement_level": engagement_level,
        })
        timeline = timeline[-50:]
        profile.update_timeline_json = json.dumps(timeline, ensure_ascii=False)

        profile.profile_version = old_version + 1
        payload = ProfileCreate(
            course_id=profile.course_id,
            major=profile.major,
            grade=profile.grade,
            learning_goal=profile.learning_goal,
            foundation_level=profile.foundation_level,
            weak_points=profile.weak_points,
            learning_preference=profile.learning_preference,
            weekly_hours=profile.weekly_hours,
            common_mistakes=profile.common_mistakes,
            coding_ability=profile.coding_ability,
            cognitive_style=profile.cognitive_style,
            attention_span=profile.attention_span,
            preferred_modality=profile.preferred_modality,
            practice_preference=profile.practice_preference,
            self_regulation_level=profile.self_regulation_level,
            emotion_risk=profile.emotion_risk,
            current_focus=profile.current_focus,
        )
        dynamic_insight, recommended_actions, risk_alerts, mastery_snapshot, behavior_summary = build_dynamic_profile_insight(payload)
        profile.profile_summary = build_profile_summary(payload)
        profile.dynamic_insight = dynamic_insight
        profile.recommended_actions_json = json.dumps(recommended_actions, ensure_ascii=False)
        profile.risk_alerts_json = json.dumps(risk_alerts, ensure_ascii=False)
        profile.mastery_snapshot_json = mastery_snapshot
        profile.behavior_summary_json = behavior_summary
        db.add(profile)
        db.commit()
        db.refresh(profile)
        return {
            "profile_version_before": old_version,
            "profile_version_after": profile.profile_version,
            "changed_fields": changed_fields,
            "summary": f"Learner portrait updated from behavior signals: {', '.join(changed_fields)}.",
        }

    return {}
