from __future__ import annotations

import json
from typing import TYPE_CHECKING

from app.db.session import SessionLocal
from app.models import AgentWorkflowTaskRecord

if TYPE_CHECKING:
    from app.services.agent_workflow_service import WorkflowStepState, WorkflowTaskState


def persist_workflow_task(task: WorkflowTaskState) -> None:
    db = SessionLocal()
    try:
        record = db.query(AgentWorkflowTaskRecord).filter(AgentWorkflowTaskRecord.task_id == task.id).first()
        if record is None:
            record = AgentWorkflowTaskRecord(task_id=task.id, profile_id=task.profile_id)
            db.add(record)

        record.profile_id = task.profile_id
        record.status = task.status
        record.error = task.error
        record.failed_step_key = task.failed_step_key
        record.retry_count = task.retry_count
        record.checkpoints_json = json.dumps(task.checkpoints, ensure_ascii=False)
        record.steps_json = json.dumps(_serialize_steps(task.steps), ensure_ascii=False)
        record.created_at_ms = task.created_at_ms
        record.updated_at_ms = task.updated_at_ms
        record.started_at_ms = task.started_at_ms
        record.finished_at_ms = task.finished_at_ms
        db.commit()
    finally:
        db.close()


def load_workflow_task(task_id: str) -> WorkflowTaskState | None:
    db = SessionLocal()
    try:
        record = db.query(AgentWorkflowTaskRecord).filter(AgentWorkflowTaskRecord.task_id == task_id).first()
        if record is None:
            return None
        return _deserialize_record(record)
    finally:
        db.close()


def list_workflow_tasks(profile_id: int | None = None, limit: int = 10) -> list[WorkflowTaskState]:
    db = SessionLocal()
    try:
        query = db.query(AgentWorkflowTaskRecord).order_by(AgentWorkflowTaskRecord.updated_at_ms.desc())
        if profile_id is not None:
            query = query.filter(AgentWorkflowTaskRecord.profile_id == profile_id)
        records = query.limit(max(limit, 1)).all()
        return [_deserialize_record(record) for record in records]
    finally:
        db.close()


def hydrate_workflow_tasks(limit: int = 50) -> list[WorkflowTaskState]:
    tasks = list_workflow_tasks(profile_id=None, limit=limit)
    for task in tasks:
        if task.status == "running":
            task.status = "failed"
            task.error = task.error or "服务重启导致工作流中断，可从失败步骤续跑。"
            task.finished_at_ms = task.updated_at_ms
            persist_workflow_task(task)
    return tasks


def _serialize_steps(steps: list[WorkflowStepState]) -> list[dict]:
    return [
        {
            "key": step.key,
            "name": step.name,
            "status": step.status,
            "message": step.message,
            "elapsed_ms": step.elapsed_ms,
            "input_summary": step.input_summary,
            "output_summary": step.output_summary,
            "artifact_refs": step.artifact_refs,
            "handoff_to": step.handoff_to,
            "retry_count": step.retry_count,
        }
        for step in steps
    ]


def _deserialize_record(record: AgentWorkflowTaskRecord) -> WorkflowTaskState:
    from app.services.agent_workflow_service import WorkflowStepState, WorkflowTaskState

    try:
        checkpoints = json.loads(record.checkpoints_json or "{}")
        if not isinstance(checkpoints, dict):
            checkpoints = {}
    except json.JSONDecodeError:
        checkpoints = {}

    try:
        raw_steps = json.loads(record.steps_json or "[]")
        if not isinstance(raw_steps, list):
            raw_steps = []
    except json.JSONDecodeError:
        raw_steps = []

    steps = [
        WorkflowStepState(
            key=str(item.get("key", "")),
            name=str(item.get("name", "")),
            status=str(item.get("status", "waiting")),
            message=str(item.get("message", "")),
            elapsed_ms=int(item.get("elapsed_ms", 0)),
            input_summary=str(item.get("input_summary", "")),
            output_summary=str(item.get("output_summary", "")),
            artifact_refs=[str(ref) for ref in item.get("artifact_refs", []) if ref],
            handoff_to=str(item.get("handoff_to", "")),
            retry_count=int(item.get("retry_count", 0)),
        )
        for item in raw_steps
        if isinstance(item, dict) and item.get("key")
    ]

    return WorkflowTaskState(
        id=record.task_id,
        profile_id=record.profile_id,
        status=record.status,
        created_at_ms=record.created_at_ms,
        updated_at_ms=record.updated_at_ms,
        started_at_ms=record.started_at_ms,
        finished_at_ms=record.finished_at_ms,
        error=record.error,
        retry_count=record.retry_count,
        failed_step_key=record.failed_step_key,
        checkpoints=checkpoints,
        steps=steps,
    )
