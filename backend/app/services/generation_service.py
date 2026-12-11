from __future__ import annotations

import json
import re
import time
from collections.abc import Callable
from html import escape
from pathlib import Path

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Course, LearningPath, LearningResource, StudentProfile
from app.services.knowledge_service import search_knowledge
from app.services.diagram_model_config_service import resolve_diagram_provider
from app.services.llm_service import chat_completion_with_meta, create_diagram_image_bytes, default_image_size, parse_json_response
from app.services.localization_service import default_course_name, infer_language, localize_text
from app.services.safety_service import review_output_text

GENERATED_ASSET_DIR = Path(__file__).resolve().parents[2] / "data" / "generated_assets"


def generate_learning_package(db: Session, profile: StudentProfile) -> None:
    create_learning_path(db, profile)
    create_learning_resources(db, profile)


def regenerate_learning_resources(db: Session, profile: StudentProfile, replace_existing: bool = True) -> list[LearningResource]:
    if replace_existing:
        db.query(LearningResource).filter(LearningResource.profile_id == profile.id).delete()
        db.commit()
    return create_learning_resources(db, profile)


def resolve_course_name(db: Session, course_id: int | None, language: str = "en") -> str:
    if course_id is None:
        return default_course_name(language)
    course = db.query(Course).filter(Course.id == course_id).first()
    return course.name if course else default_course_name(language)


def split_topics(raw_text: str) -> list[str]:
    normalized = raw_text.replace(";", ",").replace("，", ",").replace("、", ",")
    topics = [item.strip().title() for item in normalized.split(",") if item.strip()]
    return topics or ["核心概念", "问题求解"]


def build_structured_practice_content(
    topic: str,
    context_summary: str,
    language: str = "zh",
    include_quiz_tone: bool = False,
) -> str:
    heading = localize_text(language, "阶段测验", "Stage Quiz") if include_quiz_tone else localize_text(language, "递进式练习集", "Progressive Practice Set")
    return localize_text(
        language,
        (
            f"## 知识点讲解\n"
            f"围绕「{topic}」整理核心概念，作答前请先阅读：\n"
            f"{context_summary}\n\n"
            f"## 一、选择题\n"
            f"1. 关于 {topic}，下列说法正确的是？\n"
            f"A. 只要记住定义即可，无需理解过程\n"
            f"B. 需要结合具体场景理解关键步骤\n"
            f"C. 与前置知识点完全无关\n"
            f"D. 只能通过死记硬背掌握\n"
            f"答案：B\n"
            f"解析：{topic} 通常需要结合定义、步骤和应用场景综合理解。\n\n"
            f"## 二、填空题\n"
            f"1. 学习 {topic} 时，最容易忽略的是______。\n"
            f"答案：边界条件\n"
            f"解析：边界条件决定了算法或概念是否成立，是常见薄弱点。\n\n"
            f"## 三、判断题\n"
            f"1. 只要看过讲义，就不需要再做 {topic} 相关练习。（  ）\n"
            f"答案：错误\n"
            f"解析：练习和反馈是巩固理解的重要环节。\n\n"
            f"## 四、简答题\n"
            f"1. 请用自己的话说明 {topic} 的核心思路，并举一个容易出错的例子。\n"
            f"答案：先说明核心定义，再给出关键步骤，最后指出一个常见误区。\n"
            f"解析：简答题重点在于能否讲清“是什么、怎么做、容易错在哪里”。"
        ),
        (
            f"## Knowledge Review\n"
            f"Review the core ideas behind {topic.lower()} before answering:\n"
            f"{context_summary}\n\n"
            f"## 1. Multiple Choice\n"
            f"1. Which statement about {topic.lower()} is most accurate?\n"
            f"A. Memorizing definitions is enough\n"
            f"B. You need to connect definitions, steps, and use cases\n"
            f"C. It is unrelated to prior knowledge\n"
            f"D. It can only be learned by rote memorization\n"
            f"Answer: B\n"
            f"Explanation: {topic.lower()} is best understood by linking concepts and applications.\n\n"
            f"## 2. Fill in the Blank\n"
            f"1. When studying {topic.lower()}, learners often overlook ______.\n"
            f"Answer: boundary conditions\n"
            f"Explanation: Boundary conditions often determine whether the method is valid.\n\n"
            f"## 3. True / False\n"
            f"1. Reading the lesson note alone is enough; no practice is needed for {topic.lower()}. ( )\n"
            f"Answer: False\n"
            f"Explanation: Practice and feedback are essential for consolidation.\n\n"
            f"## 4. Short Answer\n"
            f"1. Explain the core idea of {topic.lower()} and give one common mistake.\n"
            f"Answer: Define the concept, explain the key steps, and mention one typical error.\n"
            f"Explanation: Short answers should cover what it is, how it works, and what goes wrong."
        ),
    )


def get_profile_context(db: Session, profile: StudentProfile, limit: int = 5) -> list[dict[str, str | int]]:
    query = f"{profile.learning_goal} {profile.weak_points} {profile.common_mistakes} {profile.current_focus}"
    return search_knowledge(db, query=query, course_id=profile.course_id, limit=limit)


def build_context_line(results: list[dict[str, str | int]], language: str = "en") -> str:
    if not results:
        return localize_text(language, "当前暂无可追溯课程证据。", "No grounded course evidence is available yet.")
    return "\n".join(f"- {item['title']}: {item['content']}" for item in results)


def build_source_refs(results: list[dict[str, str | int]], language: str = "en") -> str:
    if not results:
        return localize_text(language, "当前暂无来源引用。", "No source references available.")
    return "; ".join(f"{item['title']} (chunk {item['chunk_id']}, score {item['score']})" for item in results)


def build_source_chunks(results: list[dict[str, str | int]]) -> list[dict[str, str | int]]:
    return [
        {
            "title": str(item.get("title", "")),
            "chunk_id": int(item.get("chunk_id", 0)),
            "excerpt": str(item.get("content", ""))[:220],
            "score": int(item.get("score", 0)),
        }
        for item in results[:5]
    ]


def build_evidence_trace(results: list[dict[str, str | int]]) -> dict[str, object]:
    if not results:
        return {"evidence_count": 0, "evidence_confidence": 0, "top_titles": []}
    scores = [int(item.get("score", 0)) for item in results]
    return {
        "evidence_count": len(results),
        "evidence_confidence": round(sum(scores) / max(len(scores), 1), 1),
        "top_titles": [str(item.get("title", "")) for item in results[:3]],
    }


def build_profile_signal_summary(profile: StudentProfile) -> list[str]:
    language = infer_language(
        profile.learning_goal,
        profile.weak_points,
        profile.preferred_modality,
        profile.practice_preference,
        profile.current_focus,
        profile.common_mistakes,
    )
    signals = [
        localize_text(language, f"薄弱点：{profile.weak_points}", f"Weak points: {profile.weak_points}"),
        localize_text(language, f"偏好模态：{profile.preferred_modality}", f"Preferred modality: {profile.preferred_modality}"),
        localize_text(language, f"基础水平：{profile.foundation_level}", f"Foundation level: {profile.foundation_level}"),
        localize_text(language, f"练习偏好：{profile.practice_preference}", f"Practice preference: {profile.practice_preference}"),
    ]
    if profile.current_focus:
        signals.append(localize_text(language, f"当前学习重点：{profile.current_focus}", f"Current focus: {profile.current_focus}"))
    if profile.common_mistakes:
        signals.append(localize_text(language, f"常见错误：{profile.common_mistakes}", f"Common mistakes: {profile.common_mistakes}"))
    return signals


def build_resource_loop_role(resource_type: str) -> str:
    if resource_type in {"lesson_note", "mindmap", "reading", "ppt_outline"}:
        return "explain"
    if resource_type in {"exercise", "code_case", "practice_project"}:
        return "practice"
    return "verify"


def build_recommendation_reasons(profile: StudentProfile, spec: dict[str, object]) -> list[str]:
    language = infer_language(
        profile.learning_goal,
        profile.weak_points,
        profile.current_focus,
        profile.preferred_modality,
        str(spec.get("focus", "")),
    )
    focus = str(spec.get("focus", "")).strip()
    modality = str(spec.get("modality", "")).strip()
    reasons = [
        localize_text(
            language,
            f"直接针对薄弱点：{focus or profile.current_focus or profile.weak_points}",
            f"Targets weak point: {focus or profile.current_focus or profile.weak_points}",
        ),
        localize_text(language, f"匹配偏好模态：{profile.preferred_modality}", f"Matches preferred modality: {profile.preferred_modality}"),
        localize_text(language, f"支撑学习路径第 {spec.get('stage', 1)} 阶段", f"Supports stage {spec.get('stage', 1)} of the learning path"),
    ]
    if modality and modality not in profile.preferred_modality.lower():
        reasons.append(localize_text(language, f"补充当前学习方式：{modality}", f"Complements current study mix with {modality}"))
    if profile.current_focus and focus and focus.lower() in profile.current_focus.lower():
        reasons.append(
            localize_text(language, f"与当前重点主题一致：{profile.current_focus}", f"Aligned with the current focus topic: {profile.current_focus}")
        )
    return reasons


def build_resource_safety_summary(review_status: str, language: str) -> dict[str, str | bool]:
    blocked = review_status == "blocked_by_safety_output"
    return {
        "status": "blocked" if blocked else "grounded",
        "blocked": blocked,
        "message": localize_text(
            language,
            "内容已被安全审核拦截。" if blocked else "已通过知识依据校验与安全审核。",
            "Output blocked by safety review." if blocked else "Passed grounding and safety review.",
        ),
    }


def create_learning_path(db: Session, profile: StudentProfile) -> LearningPath:
    language = infer_language(
        profile.major,
        profile.grade,
        profile.learning_goal,
        profile.weak_points,
        profile.learning_preference,
        profile.current_focus,
    )
    course_name = resolve_course_name(db, profile.course_id, language)
    context_results = get_profile_context(db, profile, limit=4)
    stages, stage_meta = build_learning_stages(profile, course_name, context_results)
    weekly_plan = build_weekly_plan(profile, stages)
    evidence_trace = build_evidence_trace(context_results)
    llm_note = localize_text(
        language,
        f"规划智能体已回退到模板方案，原因：{stage_meta.get('error', 'unknown')}"
        if stage_meta.get("fallback")
        else "规划智能体已生成结构化阶段学习方案。",
        f"Planner fallback: {stage_meta.get('error', 'unknown')}"
        if stage_meta.get("fallback")
        else "Planner agent produced a structured stage plan.",
    )

    path = LearningPath(
        course_id=profile.course_id,
        profile_id=profile.id,
        title=localize_text(language, f"{course_name}个性化学习路径", f"{course_name} Personalized Learning Path"),
        goal=localize_text(
            language,
            f"围绕“{profile.learning_goal}”构建个性化学习安排，重点修复 {profile.weak_points}，结合每周 {profile.weekly_hours} 小时投入与 {profile.preferred_modality} 偏好推进学习。",
            f"Support '{profile.learning_goal}' for a {profile.grade.lower()} learner. Focus on {profile.weak_points} with {profile.weekly_hours} weekly hours and modality {profile.preferred_modality}.",
        ),
        total_stages=len(stages),
        status="active",
        current_stage=1,
        path_version=getattr(profile, "profile_version", 1),
        adjust_reason=localize_text(
            language,
            f"系统基于学生画像与知识证据生成学习路径。{llm_note}",
            f"Planner agent built the path from learner portrait and grounded evidence. {llm_note}",
        ),
        weekly_plan_json=json.dumps(weekly_plan, ensure_ascii=False),
        stages_json=json.dumps(stages, ensure_ascii=False),
    )
    db.add(path)
    db.commit()
    db.refresh(path)

    if stages:
        stages[0]["planner_meta"] = {
            "course_name": course_name,
            "profile_version": getattr(profile, "profile_version", 1),
            "evidence_trace": evidence_trace,
        }
        path.stages_json = json.dumps(stages, ensure_ascii=False)
        db.add(path)
        db.commit()
        db.refresh(path)
    return path


def create_learning_resources(db: Session, profile: StudentProfile) -> list[LearningResource]:
    language = infer_language(
        profile.major,
        profile.grade,
        profile.learning_goal,
        profile.weak_points,
        profile.learning_preference,
        profile.current_focus,
    )
    course_name = resolve_course_name(db, profile.course_id, language)
    weak_points = split_topics(profile.weak_points)
    first_topic = weak_points[0]
    second_topic = weak_points[1] if len(weak_points) > 1 else weak_points[0]
    context_results = get_profile_context(db, profile, limit=5)
    context_summary = build_context_line(context_results, language)
    source_refs = build_source_refs(context_results, language)
    source_chunks = build_source_chunks(context_results)
    evidence_trace = build_evidence_trace(context_results)
    llm_pack, llm_meta = build_resource_pack_with_llm(profile, course_name, context_results)
    bundle_reason = build_learning_loop_bundle(profile)
    common_meta = {
        "bundle": bundle_reason,
        "source_chunks": source_chunks,
        "agent_trace": {
            "producer": "resource_generation_agent",
            "handoff_from": "planner_agent",
            "reviewed_by": "safety_guard",
        },
        "evidence_trace": evidence_trace,
        "llm_fallback": bool(llm_meta.get("fallback")),
        "llm_error": llm_meta.get("error"),
        "llm_mode": "template_fallback" if llm_meta.get("fallback") else "llm_generated",
        "profile_version": getattr(profile, "profile_version", 1),
        "matched_profile_signals": build_profile_signal_summary(profile),
    }

    resource_specs = [
        {
            "resource_type": "lesson_note",
            "title": localize_text(language, f"{first_topic}引导讲解讲义", f"{first_topic} Guided Lesson Note"),
            "content": llm_pack.get("lesson_note")
            or (
                localize_text(
                    language,
                    f"本讲义围绕 {course_name} 中的 {first_topic} 展开讲解，结合 {profile.learning_preference} 学习偏好，并重点规避 {profile.common_mistakes}。\n\n知识依据：\n{context_summary}",
                    f"This note explains {first_topic.lower()} in {course_name}. It uses {profile.learning_preference} and focuses on avoiding {profile.common_mistakes}.\n\nGrounded evidence:\n{context_summary}",
                )
            ),
            "summary": localize_text(language, f"面向 {first_topic} 的个性化讲解讲义。", f"Personalized explanation note for {first_topic.lower()}."),
            "difficulty": profile.foundation_level,
            "minutes": 25,
            "stage": 1,
            "reason": localize_text(language, f"结合学生偏好模态，优先修复 {first_topic}。", f"Chosen to repair {first_topic.lower()} using the learner's preferred modality."),
            "modality": "text",
            "focus": first_topic,
        },
        {
            "resource_type": "exercise",
            "title": localize_text(language, f"{second_topic}针对性练习集", f"{second_topic} Targeted Practice Set"),
            "content": llm_pack.get("exercise")
            or build_structured_practice_content(second_topic, context_summary, language),
            "summary": localize_text(language, f"用于强化 {second_topic} 的专项练习。", f"Practice set for strengthening {second_topic.lower()}."),
            "difficulty": "intermediate" if profile.foundation_level == "advanced" else profile.foundation_level,
            "minutes": 30,
            "stage": 2,
            "reason": localize_text(language, f"练习形式匹配 {profile.practice_preference}，同时覆盖当前薄弱点。", f"Exercises are aligned with {profile.practice_preference} and current weak points."),
            "modality": "exercise",
            "focus": second_topic,
        },
        {
            "resource_type": "mindmap",
            "title": localize_text(language, "薄弱点修复思维导图", "Weak-Point Repair Mindmap"),
            "content": llm_pack.get("mindmap")
            or (
                localize_text(
                    language,
                    f"根节点：{course_name}复盘\n- {first_topic}\n- {second_topic}\n- 常见误区\n- 记忆线索\n\n知识依据：\n{context_summary}",
                    f"Root: {course_name} review\n- {first_topic}\n- {second_topic}\n- common pitfalls\n- retrieval cues\n\nGrounded evidence:\n{context_summary}",
                )
            ),
            "summary": localize_text(language, "对当前薄弱点进行结构化梳理。", "Compact structural overview of the learner's current weak points."),
            "difficulty": "beginner",
            "minutes": 15,
            "stage": 1,
            "reason": localize_text(language, "在练习和测验前先建立整体知识结构。", "Mindmap is used as the overview resource before practice and quiz."),
            "modality": "diagram",
            "focus": "knowledge structure",
        },
        {
            "resource_type": "reading",
            "title": localize_text(language, "概念巩固拓展阅读", "Extended Reading for Concept Reinforcement"),
            "content": llm_pack.get("reading")
            or (
                localize_text(
                    language,
                    f"围绕 {profile.current_focus or profile.weak_points} 提供概念深化阅读材料。\n\n知识依据：\n{context_summary}",
                    f"Reading package to deepen the concepts behind {profile.current_focus or profile.weak_points}.\n\nGrounded evidence:\n{context_summary}",
                )
            ),
            "summary": localize_text(language, "带有知识依据锚点的概念巩固阅读材料。", "Concept-reinforcement reading material with evidence-backed anchors."),
            "difficulty": profile.foundation_level,
            "minutes": 20,
            "stage": 2,
            "reason": localize_text(language, "帮助学生把例题经验回扣到理论概念。", "Reading is added to help the learner connect examples to theory."),
            "modality": "reading",
            "focus": "concept reinforcement",
        },
        {
            "resource_type": "code_case",
            "title": localize_text(language, f"{first_topic}代码实操解析", f"{first_topic} Code Walkthrough"),
            "content": llm_pack.get("code_case")
            or (
                localize_text(
                    language,
                    f"围绕 {first_topic} 的带注释代码实操解析，并附带调试提醒。\n\n知识依据：\n{context_summary}",
                    f"Annotated code walkthrough for {first_topic.lower()} with debugging reminders.\n\nGrounded evidence:\n{context_summary}",
                )
            ),
            "summary": localize_text(language, f"把 {first_topic} 转化为可执行能力的代码案例。", f"Code walkthrough that turns {first_topic.lower()} into an executable skill."),
            "difficulty": profile.coding_ability,
            "minutes": 35,
            "stage": 3,
            "reason": localize_text(language, "将概念修复进一步落实到实现与调试层面。", "Code case translates conceptual repair into implementation confidence."),
            "modality": "code",
            "focus": first_topic,
        },
        {
            "resource_type": "quiz",
            "title": localize_text(language, f"{first_topic}阶段测验", f"{first_topic} Stage Quiz"),
            "content": llm_pack.get("quiz")
            or build_structured_practice_content(first_topic, context_summary, language, include_quiz_tone=True),
            "summary": localize_text(language, "用于阶段掌握度检查的验证性测验。", "Verification quiz used for stage-level mastery check."),
            "difficulty": profile.foundation_level,
            "minutes": 18,
            "stage": 3,
            "reason": localize_text(language, "用测验闭合“讲解-练习-验证”的学习回路。", "Quiz closes the explain-practice-check loop for this learner."),
            "modality": "quiz",
            "focus": "stage check",
        },
        {
            "resource_type": "ppt_outline",
            "title": localize_text(language, f"{course_name}答辩型PPT大纲", f"{course_name} Presentation Outline"),
            "content": llm_pack.get("ppt_outline")
            or localize_text(
                language,
                (
                    f"# {course_name} 个性化学习资源方案\n\n"
                    "## 1. 封面页\n"
                    f"- 课程：{course_name}\n- 学习目标：{profile.learning_goal}\n- 学生画像关键词：{profile.foundation_level} / {profile.preferred_modality}\n\n"
                    "## 2. 目录页\n"
                    "- 学生画像\n- 学习路径\n- 多智能体资源生成\n- 多模态成果\n- 评估闭环\n\n"
                    "## 3. 知识点讲解页\n"
                    f"- 重点一：{first_topic}\n- 重点二：{second_topic}\n- 依据知识块：{source_refs}\n\n"
                    "## 4. 案例与练习页\n"
                    f"- 代码案例：{first_topic}\n- 针对练习：{second_topic}\n- 常见错误：{profile.common_mistakes}\n\n"
                    "## 5. 总结与下一步\n"
                    f"- 当前学习重点：{profile.current_focus or profile.weak_points}\n- 建议下一步：结合评估页继续动态调优"
                ),
                (
                    f"# {course_name} Personalized Learning Resource Plan\n\n"
                    "## 1. Cover Slide\n"
                    f"- Course: {course_name}\n- Goal: {profile.learning_goal}\n- Learner portrait: {profile.foundation_level} / {profile.preferred_modality}\n\n"
                    "## 2. Agenda\n"
                    "- Learner portrait\n- Learning path\n- Multi-agent generation\n- Multimodal outputs\n- Evaluation loop\n\n"
                    "## 3. Knowledge Slides\n"
                    f"- Focus topic A: {first_topic}\n- Focus topic B: {second_topic}\n- Grounded evidence: {source_refs}\n\n"
                    "## 4. Case & Practice Slides\n"
                    f"- Code case: {first_topic}\n- Practice set: {second_topic}\n- Common mistakes: {profile.common_mistakes}\n\n"
                    "## 5. Summary & Next Step\n"
                    f"- Current focus: {profile.current_focus or profile.weak_points}\n- Next step: continue dynamic tuning with the evaluation loop"
                ),
            ),
            "summary": localize_text(language, "用于答辩展示的 PPT 大纲资源。", "Presentation-ready PPT outline for demo and defense."),
            "difficulty": profile.foundation_level,
            "minutes": 12,
            "stage": 2,
            "reason": localize_text(language, "用于把学习路径、资源成果和评估闭环整理成可展示方案。", "Used to package the path, resources, and evaluation loop into a presentation-ready artifact."),
            "modality": "slide",
            "focus": "presentation packaging",
        },
        {
            "resource_type": "practice_project",
            "title": localize_text(language, f"{first_topic}实践项目材料", f"{first_topic} Practice Project Pack"),
            "content": llm_pack.get("practice_project")
            or localize_text(
                language,
                (
                    f"# {first_topic} 实践项目材料\n\n"
                    "## 项目目标\n"
                    f"- 围绕 {first_topic} 完成一个小型课程实践\n"
                    f"- 同时覆盖 {second_topic} 的迁移应用\n\n"
                    "## 任务拆解\n"
                    "1. 阅读讲解资料并整理关键概念\n"
                    "2. 完成核心功能实现\n"
                    "3. 用一个测试样例验证结果\n"
                    "4. 记录调试问题与修复过程\n\n"
                    "## 输入 / 输出\n"
                    f"- 输入：课程知识块、{profile.common_mistakes or '典型错误'}、示例数据\n"
                    "- 输出：代码结果、实验记录、反思总结\n\n"
                    "## 实施步骤\n"
                    f"- Step 1: 根据知识依据复盘 {first_topic}\n"
                    f"- Step 2: 设计与 {second_topic} 相关的扩展任务\n"
                    "- Step 3: 完成实现并截图记录\n"
                    "- Step 4: 对照验收清单自检\n\n"
                    "## 验收清单\n"
                    "- 功能可运行\n- 能解释关键设计\n- 能指出一个常见错误及修复\n\n"
                    f"## 知识依据\n{context_summary}"
                ),
                (
                    f"# {first_topic} Practice Project Pack\n\n"
                    "## Project Goal\n"
                    f"- Finish one compact practical task around {first_topic}\n"
                    f"- Reuse {second_topic} in a transfer scenario\n\n"
                    "## Task Breakdown\n"
                    "1. Review the grounded lesson materials\n"
                    "2. Implement the core feature\n"
                    "3. Validate the result with one test sample\n"
                    "4. Log debugging issues and fixes\n\n"
                    "## Input / Output\n"
                    f"- Input: grounded course chunks, {profile.common_mistakes or 'typical mistakes'}, sample data\n"
                    "- Output: runnable result, experiment notes, and reflection\n\n"
                    "## Implementation Steps\n"
                    f"- Step 1: recap {first_topic} with the evidence-backed materials\n"
                    f"- Step 2: add one extension task linked to {second_topic}\n"
                    "- Step 3: implement and capture the outcome\n"
                    "- Step 4: validate against the acceptance checklist\n\n"
                    "## Acceptance Checklist\n"
                    "- Feature runs correctly\n- Key design can be explained\n- One common bug and fix are documented\n\n"
                    f"## Grounded Evidence\n{context_summary}"
                ),
            ),
            "summary": localize_text(language, "面向课程实操与答辩展示的实践项目学习材料。", "Practice project material for hands-on learning and defense demos."),
            "difficulty": "intermediate" if profile.foundation_level == "beginner" else profile.foundation_level,
            "minutes": 45,
            "stage": 3,
            "reason": localize_text(language, "把薄弱点修复延伸到项目化实践，强化“学以致用”的证据。", "Extends weak-point repair into project-based practice and stronger application evidence."),
            "modality": "project",
            "focus": first_topic,
        },
    ]

    resources = [
        LearningResource(
            course_id=profile.course_id,
            profile_id=profile.id,
            resource_type=spec["resource_type"],
            title=spec["title"],
            content=str(spec["content"]),
            summary=str(spec["summary"]),
            difficulty_level=str(spec["difficulty"]),
            estimated_minutes=int(spec["minutes"]),
            target_stage=int(spec["stage"]),
            generation_reason=str(spec["reason"]),
            review_status="pending_teacher_review",
            modality=str(spec["modality"]),
            resource_meta_json=json.dumps(
                {
                    **common_meta,
                    "focus": spec["focus"],
                    "stage_alignment": {
                        "stage": int(spec["stage"]),
                        "focus": str(spec["focus"]),
                        "objective": str(spec["summary"]),
                    },
                    "recommendation_reasons": build_recommendation_reasons(profile, spec),
                    "resource_role_in_loop": build_resource_loop_role(str(spec["resource_type"])),
                    "safety_summary": build_resource_safety_summary("pending_teacher_review", language),
                },
                ensure_ascii=False,
            ),
            source_refs=source_refs,
        )
        for spec in resource_specs
    ]
    attach_visual_assets(resources)
    apply_output_safety_review(resources)

    db.add_all(resources)
    db.commit()
    for resource in resources:
        db.refresh(resource)

    from app.services.multimodal_service import enrich_resource_documents

    enrich_resource_documents(db, resources)
    for resource in resources:
        db.refresh(resource)
    return resources


def build_learning_stages(
    profile: StudentProfile, course_name: str, context_results: list[dict[str, str | int]]
) -> tuple[list[dict[str, object]], dict[str, str | bool | None]]:
    llm_stages, llm_meta = build_learning_stages_with_llm(profile, course_name, context_results)
    if llm_stages:
        return llm_stages, llm_meta

    weak_points = split_topics(profile.weak_points)
    language = infer_language(
        profile.learning_goal,
        profile.weak_points,
        profile.learning_preference,
        profile.current_focus,
        course_name,
    )
    evidence_trace = build_evidence_trace(context_results)
    stages = [
        {
            "stage": 1,
            "title": localize_text(language, "基础巩固", "Foundation Refresh"),
            "objective": localize_text(
                language,
                f"利用可追溯知识依据，重建 {weak_points[0]} 相关核心概念。",
                f"Rebuild the key concepts behind {weak_points[0].lower()} using grounded review material.",
            ),
            "knowledge_basis": build_context_line(context_results, language),
            "prerequisites": localize_text(
                language,
                ["了解课程基础术语", "准备复盘已有误区"],
                ["Know the basic vocabulary of the course", "Be ready to review misconceptions"],
            ),
            "recommended_resource_types": ["lesson_note", "mindmap", "reading"],
            "estimated_minutes": 90,
            "completion_criteria": localize_text(
                language,
                ["能够清晰讲出核心概念", "完成一个误区修正记录"],
                ["Explain the concept clearly", "Mark one misconception as fixed"],
            ),
            "next_action": localize_text(
                language,
                "先阅读引导讲义，再复盘思维导图，并写下一条误区修正记录。",
                "Read the guided lesson note, review the mindmap, and write one misconception fix.",
            ),
            "focus_topic": weak_points[0],
            "evidence_refs": evidence_trace["top_titles"],
            "handoff_to": "resource_generation_agent",
        }
    ]
    for index, topic in enumerate(weak_points[:2], start=2):
        stages.append(
            {
                "stage": index,
                "title": localize_text(language, f"专项修复：{topic}", f"Focused Repair: {topic}"),
                "objective": localize_text(
                    language,
                    f"通过证据支撑的例题、练习与反思，专项修复 {topic}。",
                    f"Repair {topic.lower()} through evidence-backed examples, practice, and short reflection.",
                ),
                "knowledge_basis": build_context_line(context_results, language),
                "prerequisites": localize_text(
                    language,
                    ["完成上一阶段学习", f"回忆 {topic} 的核心术语"],
                    ["Complete the previous stage", f"Recall the vocabulary for {topic.lower()}"],
                ),
                "recommended_resource_types": ["exercise", "code_case", "practice_project", "quiz"],
                "estimated_minutes": 110,
                "completion_criteria": localize_text(
                    language,
                    ["完成一组专项练习", "完成一个代码案例", "阶段测验达到 70% 以上"],
                    ["Finish one practice set", "Complete one code walkthrough", "Reach 70%+ on the stage quiz"],
                ),
                "next_action": localize_text(
                    language,
                    f"先完成 {topic} 练习，再通过代码案例与阶段测验进行验证。",
                    f"Practice {topic.lower()} first, then validate through code and the stage quiz.",
                ),
                "focus_topic": topic,
                "evidence_refs": evidence_trace["top_titles"],
                "handoff_to": "evaluation_adjustment_agent",
            }
        )
    return stages, llm_meta


def build_learning_stages_with_llm(
    profile: StudentProfile, course_name: str, context_results: list[dict[str, str | int]]
) -> tuple[list[dict[str, object]] | None, dict[str, str | bool | None]]:
    language = infer_language(profile.learning_goal, profile.weak_points, profile.current_focus, course_name)
    context = build_context_line(context_results, language)
    system_prompt = (
        "You are a learning path planning agent. Build a grounded stage-based learning plan for a university learner. "
        "Return strict JSON array. Each item must contain: stage, title, objective, knowledge_basis, prerequisites, "
        "recommended_resource_types, estimated_minutes, completion_criteria, next_action, focus_topic, evidence_refs, handoff_to."
    )
    user_prompt = (
        f"Course: {course_name}\n"
        f"Goal: {profile.learning_goal}\n"
        f"Foundation: {profile.foundation_level}\n"
        f"Weak points: {profile.weak_points}\n"
        f"Preference: {profile.learning_preference}\n"
        f"Weekly hours: {profile.weekly_hours}\n"
        f"Common mistakes: {profile.common_mistakes}\n\n"
        f"Grounded evidence:\n{context}"
    )
    llm_result = chat_completion_with_meta(system_prompt, user_prompt, temperature=0.2)
    parsed_result = parse_json_response(llm_result.get("content"))
    if not parsed_result["ok"] or not isinstance(parsed_result["data"], list):
        return None, {
            "fallback": True,
            "error": llm_result.get("error") or parsed_result.get("error"),
            "mode": "template_fallback",
        }
    return parsed_result["data"], {"fallback": False, "error": None, "mode": "llm_generated"}


def build_resource_pack_with_llm(
    profile: StudentProfile, course_name: str, context_results: list[dict[str, str | int]]
) -> tuple[dict[str, str], dict[str, str | bool | None]]:
    language = infer_language(profile.learning_goal, profile.weak_points, profile.current_focus, course_name)
    context = build_context_line(context_results, language)
    system_prompt = (
        "You are a resource generation agent. Produce eight grounded resource drafts as strict JSON object with keys: "
        "lesson_note, exercise, mindmap, reading, code_case, quiz, ppt_outline, practice_project. Every draft must stay within the provided evidence. "
        "For exercise and quiz, use Markdown with sections: ## 知识点讲解, ## 一、选择题, ## 二、填空题, ## 三、判断题, ## 四、简答题. "
        "Each question must include 答案 and 解析 fields."
    )
    user_prompt = (
        f"Course: {course_name}\n"
        f"Goal: {profile.learning_goal}\n"
        f"Foundation: {profile.foundation_level}\n"
        f"Weak points: {profile.weak_points}\n"
        f"Preference: {profile.learning_preference}\n"
        f"Coding ability: {profile.coding_ability}\n"
        f"Common mistakes: {profile.common_mistakes}\n\n"
        f"Grounded evidence:\n{context}"
    )
    llm_result = chat_completion_with_meta(system_prompt, user_prompt, temperature=0.3)
    parsed_result = parse_json_response(llm_result.get("content"))
    if not parsed_result["ok"] or not isinstance(parsed_result["data"], dict):
        return {}, {
            "fallback": True,
            "error": llm_result.get("error") or parsed_result.get("error"),
            "mode": "template_fallback",
        }
    return {str(key): str(value) for key, value in parsed_result["data"].items()}, {
        "fallback": False,
        "error": None,
        "mode": "llm_generated",
    }


def build_weekly_plan(profile: StudentProfile, stages: list[dict[str, object]]) -> list[dict[str, object]]:
    weekly_hours = max(profile.weekly_hours, 4)
    session_minutes = max(25, weekly_hours * 60 // 4)
    language = infer_language(profile.learning_goal, profile.weak_points, profile.current_focus)
    return [
        {
            "day": index + 1,
            "focus": str(stage.get("focus_topic", stage.get("title", "review"))),
            "minutes": session_minutes,
            "task": str(
                stage.get(
                    "next_action",
                    stage.get("objective", localize_text(language, "复习当前学习材料", "review the current material")),
                )
            ),
        }
        for index, stage in enumerate(stages[:4])
    ]


def build_learning_loop_bundle(profile: StudentProfile) -> str:
    focus = getattr(profile, "current_focus", "") or profile.weak_points
    language = infer_language(profile.learning_goal, profile.weak_points, profile.current_focus)
    return localize_text(
        language,
        f"围绕 {focus} 构建“讲解-练习-验证”闭环，并以知识依据作为支撑。",
        f"Explain, practice, and verify around {focus} with grounded evidence.",
    )


def apply_output_safety_review(resources: list[LearningResource]) -> None:
    for resource in resources:
        language = infer_language(resource.title, resource.summary, resource.content)
        safe_content, blocked_content = review_output_text(resource.content)
        safe_summary, blocked_summary = review_output_text(resource.summary)
        resource.content = safe_content
        resource.summary = safe_summary
        if blocked_content or blocked_summary:
            resource.review_status = "blocked_by_safety_output"
            try:
                meta = json.loads(resource.resource_meta_json or "{}")
            except json.JSONDecodeError:
                meta = {}
            meta["safety_blocked"] = True
            meta["safety_reason"] = "blocked_by_safety_output"
            meta["safety_summary"] = build_resource_safety_summary("blocked_by_safety_output", language)
            resource.resource_meta_json = json.dumps(meta, ensure_ascii=False)
        else:
            try:
                meta = json.loads(resource.resource_meta_json or "{}")
            except json.JSONDecodeError:
                meta = {}
            meta["safety_summary"] = build_resource_safety_summary(resource.review_status, language)
            resource.resource_meta_json = json.dumps(meta, ensure_ascii=False)


def attach_visual_assets(resources: list[LearningResource]) -> None:
    GENERATED_ASSET_DIR.mkdir(parents=True, exist_ok=True)
    for resource in resources:
        if resource.resource_type not in {"mindmap", "code_case"}:
            continue
        asset_url = generate_visual_asset_svg(resource)
        try:
            meta = json.loads(resource.resource_meta_json or "{}")
        except json.JSONDecodeError:
            meta = {}
        meta.update(
            {
                "asset_type": "svg",
                "asset_url": asset_url,
                "asset_ready": True,
                "asset_kind": "mindmap_card" if resource.resource_type == "mindmap" else "code_case_card",
            }
        )
        resource.modality = "image+text"
        resource.resource_meta_json = json.dumps(meta, ensure_ascii=False)


def sanitize_filename(value: str) -> str:
    cleaned = "".join(ch if ch.isalnum() else "_" for ch in value.strip().lower())
    return cleaned[:40] or "untitled"


def safe_lines(text: str, max_lines: int, line_width: int) -> list[str]:
    compact = " ".join(text.replace("\n", " ").split())
    if not compact:
        return ["N/A"]
    return [compact[i : i + line_width] for i in range(0, len(compact), line_width)][:max_lines]


def render_svg_card(title: str, subtitle: str, summary_lines: list[str], body_lines: list[str], accent: str) -> str:
    width = 920
    height = 560
    body_start_y = 230
    summary_block = "\n".join(
        f'<text x="48" y="{124 + idx * 32}" class="summary">{escape(line)}</text>' for idx, line in enumerate(summary_lines)
    )
    body_block = "\n".join(
        f'<text x="56" y="{body_start_y + idx * 36}" class="body">{escape(line)}</text>' for idx, line in enumerate(body_lines)
    )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">\n'
        "<defs>\n"
        f'  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f8fbff" />'
        f'<stop offset="100%" stop-color="{accent}22" /></linearGradient>\n'
        "</defs>\n"
        f'<rect x="0" y="0" width="{width}" height="{height}" fill="url(#bg)" rx="24"/>\n'
        f'<rect x="28" y="28" width="{width - 56}" height="{height - 56}" fill="white" rx="20" stroke="{accent}" stroke-opacity="0.35"/>\n'
        f'<text x="48" y="72" class="tag">{escape(subtitle)} VISUAL CARD</text>\n'
        f'<text x="48" y="108" class="title">{escape(title)}</text>\n'
        f"{summary_block}\n"
        f'<rect x="44" y="182" width="{width - 88}" height="{height - 228}" fill="{accent}10" rx="14" stroke="{accent}" stroke-opacity="0.25"/>\n'
        f"{body_block}\n"
        "<style>"
        ".tag{font:600 18px 'Segoe UI',sans-serif;fill:#0f172a;letter-spacing:0.08em;}"
        ".title{font:700 32px 'Segoe UI',sans-serif;fill:#0f172a;}"
        ".summary{font:500 20px 'Segoe UI',sans-serif;fill:#334155;}"
        ".body{font:500 22px 'Consolas','Segoe UI',sans-serif;fill:#1e293b;}"
        "</style>\n"
        "</svg>\n"
    )


def generate_visual_asset_svg(resource: LearningResource) -> str:
    file_name = f"resource_{resource.profile_id}_{resource.resource_type}_{sanitize_filename(resource.title)}.svg"
    output_path = GENERATED_ASSET_DIR / file_name
    output_path.write_text(
        render_svg_card(
            title=resource.title,
            subtitle=resource.resource_type.upper(),
            summary_lines=safe_lines(resource.summary, 2, 44),
            body_lines=safe_lines(resource.content, 6, 40),
            accent="#0ea5e9" if resource.resource_type == "mindmap" else "#6366f1",
        ),
        encoding="utf-8",
    )
    return f"/assets/generated/{file_name}"


def extract_diagram_keywords(text: str, max_items: int = 6) -> list[str]:
    normalized = text.replace("；", "\n").replace("，", "\n").replace("、", "\n")
    keywords: list[str] = []
    for line in normalized.splitlines():
        cleaned = re.sub(r"^[-*•#\d.)、\s]+", "", line.strip()).strip()
        if not cleaned or len(cleaned) > 40:
            continue
        if cleaned not in keywords:
            keywords.append(cleaned[:24])
        if len(keywords) >= max_items:
            return keywords

    if len(keywords) >= 2:
        return keywords

    compact = " ".join(text.replace("\n", " ").split())
    for part in re.split(r"[，,;；、]", compact):
        cleaned = part.strip()[:24]
        if cleaned and cleaned not in keywords:
            keywords.append(cleaned)
        if len(keywords) >= max_items:
            break
    return keywords[:max_items] or ["核心概念", "知识要点"]


def build_diagram_image_prompt(resource: LearningResource) -> str:
    keywords = extract_diagram_keywords(resource.content)
    branch_lines = "\n".join(f"- {keyword}" for keyword in keywords)
    center = resource.title.strip() or "知识导图"
    summary = (resource.summary or "").strip()[:80]
    return (
        "绘制一张大学计算机课程教育信息图，扁平矢量风格，白色背景，浅蓝与浅紫色系。\n"
        f"中心主题：{center}\n"
        f"围绕中心分出 {len(keywords)} 个分支节点，用简洁图标和2到4字关键词表示：\n"
        f"{branch_lines}\n"
        f"说明：{summary}\n"
        "要求：层级清晰、箭头连接、适合课堂展示；不要长段落文字、不要照片写实、不要3D效果、不要水印、不要乱码。"
    )


def build_qa_diagram_image_prompt(question: str, answer: str, evidence: list[str] | None = None) -> str:
    keywords = extract_diagram_keywords(answer, max_items=4)
    if evidence:
        for item in evidence[:2]:
            for keyword in extract_diagram_keywords(item, max_items=2):
                if keyword not in keywords and len(keywords) < 5:
                    keywords.append(keyword)
    branch_lines = "\n".join(f"- {keyword}" for keyword in keywords)
    return (
        "绘制一张教学辅导用教育信息图，扁平矢量风格，白色背景，浅蓝色系。\n"
        f"中心主题：{question.strip()[:60]}\n"
        f"分支要点（图标+短关键词）：\n{branch_lines}\n"
        f"答案摘要：{answer.strip()[:120]}\n"
        "要求：结构清晰、箭头连接；不要长段落文字、不要照片写实、不要乱码。"
    )


def _diagram_provider_meta(provider: str) -> tuple[str, str]:
    if provider == "hidream":
        return "xfyun_hidream_api", "xfyun-hidream"
    return "xfyun_image_generation_api", settings.llm_image_model


def generate_knowledge_diagram_image(
    db: Session,
    resource_id: int,
    max_retries: int = 3,
    requested_provider: str | None = None,
    force_tti: bool = False,
) -> dict[str, int | str | bool | None]:
    from app.services.diagram_model_config_service import load_diagram_model_config
    from app.services.diagram_structured_service import generate_structured_diagram_for_resource

    resource = db.query(LearningResource).filter(LearningResource.id == resource_id).first()
    if resource is None:
        return {"ok": False, "error": "resource_not_found", "resource_id": resource_id}
    if resource.resource_type != "mindmap":
        return {"ok": False, "error": "only_mindmap_supported", "resource_id": resource_id}

    diagram_config = load_diagram_model_config()
    use_structured_first = (
        str(diagram_config.get("primary_mode", "structured")) == "structured"
        and not force_tti
        and not requested_provider
    )
    if use_structured_first:
        structured_result = generate_structured_diagram_for_resource(db, resource)
        if structured_result.get("ok") and not diagram_config.get("tti_enhance"):
            return structured_result

    provider, provider_error = resolve_diagram_provider(requested_provider)
    if provider is None:
        return {"ok": False, "error": provider_error, "resource_id": resource_id}

    prompt = build_diagram_image_prompt(resource)
    provider_name, model_name = _diagram_provider_meta(provider)
    last_error: str | None = None
    used = 0
    for attempt in range(1, max_retries + 1):
        used = attempt
        result = create_diagram_image_bytes(prompt, provider=provider, size=default_image_size())
        if result.get("ok") and result.get("bytes"):
            suffix = "hidream" if provider == "hidream" else "llm"
            file_name = f"resource_{resource.id}_diagram_{suffix}_{int(time.time() * 1000)}.png"
            GENERATED_ASSET_DIR.mkdir(parents=True, exist_ok=True)
            output_path = GENERATED_ASSET_DIR / file_name
            output_path.write_bytes(result["bytes"])
            asset_url = f"/assets/generated/{file_name}"
            try:
                meta = json.loads(resource.resource_meta_json or "{}")
            except json.JSONDecodeError:
                meta = {}
            meta.update(
                {
                    "asset_type": "png",
                    "asset_url": asset_url,
                    "asset_ready": True,
                    "asset_kind": "llm_knowledge_diagram",
                    "diagram_provider": provider_name,
                    "diagram_model": model_name,
                    "diagram_engine": provider,
                    "diagram_retries": attempt,
                    "diagram_error": None,
                }
            )
            resource.modality = "image+text"
            resource.resource_meta_json = json.dumps(meta, ensure_ascii=False)
            db.commit()
            db.refresh(resource)
            return {
                "ok": True,
                "resource_id": resource.id,
                "asset_url": asset_url,
                "asset_kind": "llm_knowledge_diagram",
                "provider": provider_name,
                "model_used": model_name,
                "diagram_engine": provider,
                "retries_used": attempt,
                "error": None,
            }
        last_error = str(result.get("error") or "unknown")
        if attempt < max_retries:
            time.sleep(0.6 * attempt)

    fallback_url = generate_visual_asset_svg(resource)
    try:
        meta = json.loads(resource.resource_meta_json or "{}")
    except json.JSONDecodeError:
        meta = {}
    meta.update(
        {
            "asset_type": "svg",
            "asset_url": fallback_url,
            "asset_ready": True,
            "asset_kind": "mindmap_svg_fallback",
            "diagram_provider": "local_svg_fallback",
            "diagram_model": "none",
            "diagram_error": last_error,
            "diagram_retries": max_retries,
            "diagram_last_failed_at_ms": int(time.time() * 1000),
        }
    )
    resource.resource_meta_json = json.dumps(meta, ensure_ascii=False)
    db.commit()
    db.refresh(resource)
    return {
        "ok": True,
        "resource_id": resource.id,
        "error": "image_generation_fallback_svg",
        "retries_used": used,
        "asset_url": fallback_url,
        "asset_kind": "mindmap_svg_fallback",
        "provider": "local_svg_fallback",
        "model_used": "none",
    }


def generate_knowledge_diagram_with_progress(
    db: Session,
    resource_id: int,
    max_retries: int = 3,
    requested_provider: str | None = None,
    force_tti: bool = False,
    on_progress: Callable[[dict], None] | None = None,
) -> dict[str, int | str | bool | None]:
    """SSE-aware wrapper around generate_knowledge_diagram_image with progress callbacks."""

    from app.services.diagram_model_config_service import load_diagram_model_config
    from app.services.diagram_structured_service import generate_structured_diagram_for_resource

    resource = db.query(LearningResource).filter(LearningResource.id == resource_id).first()
    if resource is None:
        return {"ok": False, "error": "resource_not_found", "resource_id": resource_id}
    if resource.resource_type != "mindmap":
        return {"ok": False, "error": "only_mindmap_supported", "resource_id": resource_id}

    diagram_config = load_diagram_model_config()
    use_structured_first = (
        str(diagram_config.get("primary_mode", "structured")) == "structured"
        and not force_tti
        and not requested_provider
    )

    if use_structured_first:
        if on_progress:
            on_progress({
                "stage": "structured",
                "progress_percent": 20,
                "engine": "structured_svg",
                "message": "使用结构化 SVG 生成中...",
            })
        structured_result = generate_structured_diagram_for_resource(db, resource)
        if structured_result.get("ok") and not diagram_config.get("tti_enhance"):
            if on_progress:
                on_progress({
                    "stage": "done",
                    "progress_percent": 100,
                    "engine": "structured_svg",
                    "message": "图解生成完成",
                })
            return structured_result

    provider, provider_error = resolve_diagram_provider(requested_provider)
    if provider is None:
        return {"ok": False, "error": provider_error, "resource_id": resource_id}

    prompt = build_diagram_image_prompt(resource)
    provider_name, model_name = _diagram_provider_meta(provider)
    last_error: str | None = None
    used = 0
    for attempt in range(1, max_retries + 1):
        used = attempt
        if on_progress:
            pct = 20 + int(60 * (attempt - 1) / max_retries)
            on_progress({
                "stage": "tti",
                "progress_percent": pct,
                "attempt": attempt,
                "max_retries": max_retries,
                "engine": provider,
                "message": f"正在调用 AI 图像生成 (第 {attempt} 次)...",
            })
        result = create_diagram_image_bytes(prompt, provider=provider, size=default_image_size())
        if result.get("ok") and result.get("bytes"):
            suffix = "hidream" if provider == "hidream" else "llm"
            file_name = f"resource_{resource.id}_diagram_{suffix}_{int(time.time() * 1000)}.png"
            GENERATED_ASSET_DIR.mkdir(parents=True, exist_ok=True)
            output_path = GENERATED_ASSET_DIR / file_name
            output_path.write_bytes(result["bytes"])
            asset_url = f"/assets/generated/{file_name}"
            try:
                meta = json.loads(resource.resource_meta_json or "{}")
            except json.JSONDecodeError:
                meta = {}
            meta.update(
                {
                    "asset_type": "png",
                    "asset_url": asset_url,
                    "asset_ready": True,
                    "asset_kind": "llm_knowledge_diagram",
                    "diagram_provider": provider_name,
                    "diagram_model": model_name,
                    "diagram_engine": provider,
                    "diagram_retries": attempt,
                    "diagram_error": None,
                }
            )
            resource.modality = "image+text"
            resource.resource_meta_json = json.dumps(meta, ensure_ascii=False)
            db.commit()
            db.refresh(resource)
            if on_progress:
                on_progress({
                    "stage": "done",
                    "progress_percent": 100,
                    "engine": provider,
                    "message": "图解生成完成",
                })
            return {
                "ok": True,
                "resource_id": resource.id,
                "asset_url": asset_url,
                "asset_kind": "llm_knowledge_diagram",
                "provider": provider_name,
                "model_used": model_name,
                "diagram_engine": provider,
                "retries_used": attempt,
                "error": None,
            }
        last_error = str(result.get("error") or "unknown")
        if attempt < max_retries:
            if on_progress:
                on_progress({
                    "stage": "retry",
                    "progress_percent": 20 + int(60 * attempt / max_retries),
                    "attempt": attempt,
                    "max_retries": max_retries,
                    "engine": provider,
                    "message": f"生成失败，正在重试 ({attempt}/{max_retries})...",
                })
            time.sleep(0.6 * attempt)

    fallback_url = generate_visual_asset_svg(resource)
    try:
        meta = json.loads(resource.resource_meta_json or "{}")
    except json.JSONDecodeError:
        meta = {}
    meta.update(
        {
            "asset_type": "svg",
            "asset_url": fallback_url,
            "asset_ready": True,
            "asset_kind": "mindmap_svg_fallback",
            "diagram_provider": "local_svg_fallback",
            "diagram_model": "none",
            "diagram_error": last_error,
            "diagram_retries": max_retries,
            "diagram_last_failed_at_ms": int(time.time() * 1000),
        }
    )
    resource.resource_meta_json = json.dumps(meta, ensure_ascii=False)
    db.commit()
    db.refresh(resource)
    if on_progress:
        on_progress({
            "stage": "fallback",
            "progress_percent": 90,
            "engine": "local_svg_fallback",
            "message": f"图解生成失败：{last_error}，已使用 SVG 备用方案",
        })
    return {
        "ok": True,
        "resource_id": resource.id,
        "error": "image_generation_fallback_svg",
        "retries_used": used,
        "asset_url": fallback_url,
        "asset_kind": "mindmap_svg_fallback",
        "provider": "local_svg_fallback",
        "model_used": "none",
    }


def generate_qa_diagram_image(
    question: str,
    answer: str,
    evidence: list[str] | None = None,
    requested_provider: str | None = None,
    force_tti: bool = False,
) -> dict[str, object]:
    from app.services.diagram_model_config_service import load_diagram_model_config
    from app.services.diagram_structured_service import generate_qa_structured_diagram

    diagram_config = load_diagram_model_config()
    use_structured_first = (
        str(diagram_config.get("primary_mode", "structured")) == "structured"
        and not force_tti
        and not requested_provider
    )
    if use_structured_first:
        structured_result = generate_qa_structured_diagram(question, answer)
        if structured_result.get("ok") and not diagram_config.get("tti_enhance"):
            return structured_result

    provider, provider_error = resolve_diagram_provider(requested_provider)
    if provider is None:
        return {"ok": False, "error": provider_error, "asset_url": None, "asset_kind": None}

    prompt = build_qa_diagram_image_prompt(question, answer, evidence)
    result = create_diagram_image_bytes(prompt, provider=provider, size=default_image_size())
    if not result.get("ok") or not result.get("bytes"):
        GENERATED_ASSET_DIR.mkdir(parents=True, exist_ok=True)
        svg_name = f"knowledge_qa_diagram_{int(time.time() * 1000)}.svg"
        svg_path = GENERATED_ASSET_DIR / svg_name
        svg_path.write_text(
            render_svg_card(
                title=f"Q&A Diagram: {question[:42]}",
                subtitle="KNOWLEDGE QA",
                summary_lines=safe_lines(answer, 2, 44),
                body_lines=safe_lines("; ".join((evidence or [])[:4]) or answer, 6, 40),
                accent="#0ea5e9",
            ),
            encoding="utf-8",
        )
        return {
            "ok": True,
            "error": "image_api_unavailable_fallback_svg",
            "asset_url": f"/assets/generated/{svg_name}",
            "asset_kind": "knowledge_qa_diagram_svg_fallback",
        }
    file_name = f"knowledge_qa_diagram_{int(time.time() * 1000)}.png"
    output_path = GENERATED_ASSET_DIR / file_name
    output_path.write_bytes(result["bytes"])
    return {
        "ok": True,
        "error": None,
        "asset_url": f"/assets/generated/{file_name}",
        "asset_kind": "knowledge_qa_diagram",
    }


def _split_content_for_scenes(content: str, max_scenes: int = 4) -> list[str]:
    lines = [line.strip() for line in content.splitlines() if line.strip()]
    if not lines:
        return ["Use the lesson note summary as the narration and add one worked example."]
    if len(lines) <= max_scenes:
        return lines[:max_scenes]
    step = max(1, len(lines) // max_scenes)
    return [" ".join(lines[i * step : (i + 1) * step])[:400] for i in range(max_scenes)]


def build_video_draft_with_llm_attempt(resource: LearningResource) -> tuple[dict[str, object] | None, str | None, str | None]:
    system_prompt = (
        "You are a short educational video storyboard agent. Return strict JSON object with fields: "
        "title, estimated_duration_sec, scenes. scenes must be an array with 3 to 5 items, each containing "
        "id, title, narration_zh, visual_hint, duration_sec, key_takeaway."
    )
    user_prompt = f"Title: {resource.title}\nSummary: {resource.summary}\nLesson content: {resource.content[:2000]}"
    llm_result = chat_completion_with_meta(system_prompt, user_prompt, temperature=0.35)
    parsed = parse_json_response(llm_result.get("content"))
    model_used = (
        llm_result.get("response_model")
        if isinstance(llm_result.get("response_model"), str)
        else (llm_result.get("requested_model") if isinstance(llm_result.get("requested_model"), str) else None)
    )
    if not parsed.get("ok") or not isinstance(parsed.get("data"), dict):
        return None, str(llm_result.get("error") or parsed.get("error") or "llm_parse_failed"), model_used
    return parsed.get("data"), None, model_used


def generate_video_draft_for_resource(db: Session, resource_id: int, max_retries: int = 3) -> dict[str, int | str | bool | None]:
    resource = db.query(LearningResource).filter(LearningResource.id == resource_id).first()
    if resource is None:
        return {"ok": False, "error": "resource_not_found", "resource_id": resource_id}
    if resource.resource_type != "lesson_note":
        return {"ok": False, "error": "only_lesson_note_supported", "resource_id": resource_id}

    last_error: str | None = None
    used = 0
    payload: dict[str, object] | None = None
    model_used: str | None = None
    for attempt in range(1, max_retries + 1):
        used = attempt
        data, error, model = build_video_draft_with_llm_attempt(resource)
        if model and not model_used:
            model_used = model
        if data is not None:
            payload = data
            break
        last_error = error
        if attempt < max_retries:
            time.sleep(0.4 * attempt)

    if payload is None:
        chunks = _split_content_for_scenes(resource.content)
        payload = {
            "version": 1,
            "title": resource.title,
            "estimated_duration_sec": min(120, 20 * len(chunks)),
            "scenes": [
                {
                    "id": idx + 1,
                    "title": f"Scene {idx + 1}",
                    "narration_zh": chunk[:500],
                    "visual_hint": "Show the concept, one example, and one key takeaway.",
                    "duration_sec": 20,
                    "key_takeaway": "Remember the concept and connect it to one grounded example.",
                }
                for idx, chunk in enumerate(chunks)
            ],
            "fallback": True,
            "fallback_reason": last_error or "template_storyboard",
        }

    scenes = payload.get("scenes", []) if isinstance(payload.get("scenes"), list) else []
    normalized_scenes: list[dict[str, object]] = []
    for idx, scene in enumerate(scenes, start=1):
        if not isinstance(scene, dict):
            continue
        normalized_scenes.append(
            {
                "id": int(scene.get("id", idx)),
                "title": str(scene.get("title", f"Scene {idx}")),
                "narration_zh": str(scene.get("narration_zh", "")),
                "visual_hint": str(scene.get("visual_hint", "")),
                "duration_sec": int(scene.get("duration_sec", 20) or 20),
                "key_takeaway": str(scene.get("key_takeaway", "")),
            }
        )
    payload["scenes"] = normalized_scenes

    md_lines = [
        f"# Short Explain Video Script - {resource.title}",
        "",
        f"> Estimated duration: {payload.get('estimated_duration_sec', 60)} sec",
        "",
    ]
    for scene in normalized_scenes:
        md_lines.append(f"## Scene {scene.get('id', '')} - {scene.get('title', '')}")
        md_lines.append("")
        md_lines.append(str(scene.get("narration_zh", "")))
        md_lines.append("")
        md_lines.append(f"_Visual hint: {scene.get('visual_hint', '')}_")
        if scene.get("key_takeaway"):
            md_lines.append("")
            md_lines.append(f"_Key takeaway: {scene.get('key_takeaway', '')}_")
        md_lines.append("")

    GENERATED_ASSET_DIR.mkdir(parents=True, exist_ok=True)
    json_name = f"resource_{resource.id}_video_draft.json"
    md_name = f"resource_{resource.id}_video_draft.md"
    (GENERATED_ASSET_DIR / json_name).write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    (GENERATED_ASSET_DIR / md_name).write_text("\n".join(md_lines), encoding="utf-8")

    try:
        meta = json.loads(resource.resource_meta_json or "{}")
    except json.JSONDecodeError:
        meta = {}
    meta.update(
        {
            "video_draft_ready": True,
            "video_draft_json_url": f"/assets/generated/{json_name}",
            "video_draft_markdown_url": f"/assets/generated/{md_name}",
            "video_draft_retries": used,
            "video_draft_error": last_error if payload.get("fallback") else None,
            "video_draft_kind": "short_explain_storyboard",
            "video_draft_model": model_used or "template_fallback",
            "video_draft_payload": payload,
        }
    )
    resource.resource_meta_json = json.dumps(meta, ensure_ascii=False)
    db.commit()
    db.refresh(resource)
    return {
        "ok": True,
        "resource_id": resource.id,
        "json_url": f"/assets/generated/{json_name}",
        "markdown_url": f"/assets/generated/{md_name}",
        "retries_used": used,
        "model_used": model_used or "template_fallback",
        "error": None,
    }
