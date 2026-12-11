import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import KnowledgeDocument, LearningBehavior, LearningPath, LearningResource, StudentProfile
from app.schemas.agent_status import (
    AgentCardRead,
    AgentStatusResponse,
    AgentStepRead,
    AgentWorkflowRetryRequest,
    AgentWorkflowStartRequest,
    AgentWorkflowTaskRead,
    AgentWorkflowTaskStepRead,
    WorkflowTraceEventRead,
    WorkflowTraceTimelineRead,
)
from app.services.agent_workflow_service import WorkflowTaskState, agent_workflow_manager
from app.services.workflow_trace_service import get_task_trace_timeline, list_workflow_trace_events
from app.services.learning_cycle_service import build_metric_set

router = APIRouter()


def to_task_read(task: WorkflowTaskState) -> AgentWorkflowTaskRead:
    return AgentWorkflowTaskRead(
        task_id=task.id,
        profile_id=task.profile_id,
        status=task.status,
        created_at_ms=task.created_at_ms,
        updated_at_ms=task.updated_at_ms,
        started_at_ms=task.started_at_ms,
        finished_at_ms=task.finished_at_ms,
        error=task.error,
        retry_count=task.retry_count,
        failed_step_key=task.failed_step_key,
        checkpoints=task.checkpoints,
        steps=[
            AgentWorkflowTaskStepRead(
                key=item.key,
                name=item.name,
                status=item.status,
                message=item.message,
                elapsed_ms=item.elapsed_ms,
                input_summary=item.input_summary,
                output_summary=item.output_summary,
                artifact_refs=item.artifact_refs,
                handoff_to=item.handoff_to,
                retry_count=item.retry_count,
            )
            for item in task.steps
        ],
    )


@router.get("/status", response_model=AgentStatusResponse)
def get_agent_status(profile_id: int | None = None, db: Session = Depends(get_db)):
    profiles = db.query(StudentProfile).order_by(StudentProfile.id.asc()).all()
    profile = None
    if profiles:
        profile = profiles[-1] if profile_id is None else next((item for item in profiles if item.id == profile_id), profiles[-1])

    resources = db.query(LearningResource).filter(LearningResource.profile_id == profile.id).all() if profile else []
    path = (
        db.query(LearningPath).filter(LearningPath.profile_id == profile.id).order_by(LearningPath.id.desc()).first()
        if profile
        else None
    )
    behaviors = (
        db.query(LearningBehavior).filter(LearningBehavior.profile_id == profile.id).order_by(LearningBehavior.created_at.asc()).all()
        if profile
        else []
    )
    document_count = db.query(KnowledgeDocument).count()
    recommended_actions = _load_json_list(profile.recommended_actions_json if profile else "[]")
    risk_alerts = _load_json_list(profile.risk_alerts_json if profile else "[]")
    metrics, behavior_metrics, _basis, _recommendations = (
        build_metric_set(profile, path, resources, behaviors) if profile else ([], {}, [], [])
    )
    metric_summary = {item["key"]: item["value"] for item in metrics if isinstance(item, dict)}
    latest_task = agent_workflow_manager.list_tasks(profile_id=profile.id if profile else None, limit=1)
    latest_task_read = to_task_read(latest_task[0]) if latest_task else None
    resource_types = sorted({item.resource_type for item in resources})

    agent_specs = [
        {
            "key": "profile",
            "name": "画像构建智能体",
            "title": "画像抽取智能体",
            "responsibility": "从对话与学习行为中抽取结构化画像字段、置信度与风险标签。",
            "input_summary": profile.learning_goal if profile else "等待学习者输入",
            "output_summary": profile.dynamic_insight if profile else "暂无画像洞察",
            "status": "completed" if profile else "waiting",
            "highlight": "、".join(risk_alerts[:3]) if risk_alerts else (profile.current_focus if profile else "暂无风险标签"),
            "decision_basis": [
                f"画像版本={getattr(profile, 'profile_version', 0)}" if profile else "画像版本=0",
                f"风险标签数={len(risk_alerts)}",
                f"推荐行动数={len(recommended_actions)}",
            ],
            "handoff_summary": "将画像信号、薄弱点与风险标签传递给知识检索与路径规划智能体。",
            "failure_strategy": "若无新的对话证据，则回退到最近一次已保存的画像。",
            "evidence_count": len(risk_alerts) + len(recommended_actions),
        },
        {
            "key": "knowledge",
            "name": "知识检索智能体",
            "title": "知识依据智能体",
            "responsibility": "从课程知识库检索证据块、来源引用与置信度信号。",
            "input_summary": f"已索引文档 {document_count} 份",
            "output_summary": "为下游智能体提供证据块与引用依据。",
            "status": "completed" if document_count >= 1 else "waiting",
            "highlight": latest_task_read.steps[1].output_summary if latest_task_read and len(latest_task_read.steps) >= 2 else f"可用文档 {document_count} 份",
            "decision_basis": [
                f"文档数={document_count}",
                f"最近任务={'有' if latest_task_read else '无'}",
                f"行为记录数={len(behaviors)}",
            ],
            "handoff_summary": "将证据块、引用与置信度提示交给规划、生成与问答流程。",
            "failure_strategy": "证据不足时主动降级，避免强行生成缺乏依据的内容。",
            "evidence_count": document_count,
        },
        {
            "key": "planner",
            "name": "路径规划智能体",
            "title": "学习路径规划智能体",
            "responsibility": "构建阶段目标、先修要求、完成标准与交接说明。",
            "input_summary": profile.weak_points if profile else "等待薄弱点诊断结果",
            "output_summary": path.adjust_reason if path else "尚未生成学习路径",
            "status": "completed" if path else ("running" if profile else "waiting"),
            "highlight": f"第 {path.current_stage}/{path.total_stages} 阶段" if path else "暂无活跃阶段",
            "decision_basis": [
                f"路径版本={getattr(path, 'path_version', 0)}" if path else "路径版本=0",
                f"薄弱点={profile.weak_points}" if profile else "薄弱点=无",
                f"行为记录数={len(behaviors)}",
            ],
            "handoff_summary": "将画像与证据转化为阶段目标、完成标准与明确的下一步交接。",
            "failure_strategy": "若无法生成新的依据化方案，则复用最近一次有效路径。",
            "evidence_count": path.total_stages if path else 0,
        },
        {
            "key": "resource",
            "name": "资源生成智能体",
            "title": "学习资源生成智能体",
            "responsibility": "生成 5 类以上有依据的个性化资源，并记录每项资源的推荐理由。",
            "input_summary": f"已准备 {len(resources)} 条资源" if resources else "等待规划智能体交接",
            "output_summary": "、".join(resource_types) if resources else "暂无资源",
            "status": "completed" if len(resources) >= 5 else ("running" if profile else "waiting"),
            "highlight": resources[-1].generation_reason if resources else "暂无生成依据",
            "decision_basis": [
                f"资源数={len(resources)}",
                f"资源类型数={len(resource_types)}",
                f"安全拦截数={len([item for item in resources if item.review_status in {'blocked_by_safety', 'blocked_by_safety_output'}])}",
            ],
            "handoff_summary": "打包“讲解-练习-测验”资源闭环，并将依据化产物送入评估环节。",
            "failure_strategy": "当大模型输出不可用或无效时，回退到模板化资源草稿。",
            "evidence_count": len(resources),
        },
        {
            "key": "evaluation",
            "name": "质量审核智能体",
            "title": "学习评估调优智能体",
            "responsibility": "计算可解释评估指标，并通过路径与资源更新建议闭合学习闭环。",
            "input_summary": f"{len(behaviors)} 条学习行为记录" if profile else "等待学习行为证据",
            "output_summary": f"正确率={metric_summary.get('accuracy', 0)} 参与度={metric_summary.get('engagement', 0)}",
            "status": "completed" if profile else "waiting",
            "highlight": recommended_actions[0] if recommended_actions else "暂无调优建议",
            "decision_basis": [
                f"指标数={len(metrics)}",
                f"平均得分={behavior_metrics.get('score_avg', 0)}",
                f"调优触发次数={behavior_metrics.get('adjustment_hits', 0)}",
            ],
            "handoff_summary": "将更新后的指标与调优建议反馈给画像、路径与资源决策。",
            "failure_strategy": "证据较弱时保持当前阶段，避免过度推进学习者。",
            "evidence_count": len(behaviors),
        },
    ]

    steps = [
        AgentStepRead(
            step=1,
            agent_key="profile",
            agent_name="画像构建智能体",
            status="completed" if profile else "waiting",
            description="从对话与新行为中抽取画像字段、置信度与风险标签。",
        ),
        AgentStepRead(
            step=2,
            agent_key="knowledge",
            agent_name="知识检索智能体",
            status="completed" if document_count >= 1 else "waiting",
            description="为规划、生成与问答检索证据块和引用来源。",
        ),
        AgentStepRead(
            step=3,
            agent_key="planner",
            agent_name="路径规划智能体",
            status="completed" if path else ("running" if profile else "waiting"),
            description="构建有依据的阶段计划与明确交接说明。",
        ),
        AgentStepRead(
            step=4,
            agent_key="resource",
            agent_name="资源生成智能体",
            status="completed" if len(resources) >= 5 else ("running" if profile else "waiting"),
            description="生成“讲解-练习-测验”资源包，并附带知识依据。",
        ),
        AgentStepRead(
            step=5,
            agent_key="evaluation",
            agent_name="质量审核智能体",
            status="completed" if profile else "waiting",
            description="评估学习进度，更新画像，并触发下一轮路径与资源决策。",
        ),
    ]

    return AgentStatusResponse(
        active_profile_id=profile.id if profile else None,
        flow_title="基于证据的多智能体学习协作流程",
        agents=[AgentCardRead(**item) for item in agent_specs],
        steps=steps,
        latest_workflow_task=latest_task_read,
    )


@router.post("/tasks/start", response_model=AgentWorkflowTaskRead)
def start_agent_workflow(payload: AgentWorkflowStartRequest, db: Session = Depends(get_db)):
    profile = db.query(StudentProfile).filter(StudentProfile.id == payload.profile_id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="未找到学生画像。")
    task = agent_workflow_manager.create_task(payload.profile_id)
    return to_task_read(task)


@router.get("/tasks/{task_id}", response_model=AgentWorkflowTaskRead)
def get_agent_workflow_task(task_id: str):
    task = agent_workflow_manager.get_task(task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="未找到任务。")
    return to_task_read(task)


@router.post("/tasks/{task_id}/retry", response_model=AgentWorkflowTaskRead)
def retry_agent_workflow_task(task_id: str, payload: AgentWorkflowRetryRequest | None = None):
    task = agent_workflow_manager.retry_task(
        task_id,
        from_step=payload.from_step if payload else None,
        force_full=bool(payload.force_full) if payload else False,
    )
    if task is None:
        raise HTTPException(status_code=404, detail="未找到任务。")
    return to_task_read(task)


@router.get("/tasks", response_model=list[AgentWorkflowTaskRead])
def list_agent_workflow_tasks(profile_id: int | None = None, limit: int = 10):
    tasks = agent_workflow_manager.list_tasks(profile_id=profile_id, limit=limit)
    return [to_task_read(item) for item in tasks]


@router.get("/traces", response_model=list[WorkflowTraceEventRead])
def list_workflow_traces(task_id: str | None = None, limit: int = 50):
    events = list_workflow_trace_events(task_id=task_id, limit=limit)
    return [WorkflowTraceEventRead(**item) for item in events]


@router.get("/traces/timeline", response_model=list[WorkflowTraceTimelineRead])
def list_workflow_trace_timeline(limit: int = 10):
    timeline = get_task_trace_timeline(limit=limit)
    return [WorkflowTraceTimelineRead(**item) for item in timeline]


def _load_json_list(raw: str | None) -> list[str]:
    try:
        data = json.loads(raw or "[]")
        return [str(item) for item in data] if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []
