from __future__ import annotations

import json
import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Callable

from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.models import KnowledgeDocument, LearningBehavior, LearningPath, LearningResource, StudentProfile
from app.services.generation_service import create_learning_path, get_profile_context, regenerate_learning_resources
from app.services.learning_cycle_service import build_metric_set, suggest_path_adjustment
from app.services.profile_service import extract_profile_from_conversation_with_meta
from app.services.workflow_task_store import (
    hydrate_workflow_tasks,
    list_workflow_tasks,
    load_workflow_task,
    persist_workflow_task,
)
from app.services.workflow_trace_service import record_workflow_trace_event


TERMINAL_STATUSES = {"completed", "failed"}
STEP_ORDER = ["profile", "knowledge", "planner", "resource", "evaluation"]
MAX_STEP_RETRIES = 2


@dataclass
class WorkflowStepState:
    key: str
    name: str
    status: str = "waiting"
    message: str = ""
    elapsed_ms: int = 0
    input_summary: str = ""
    output_summary: str = ""
    artifact_refs: list[str] = field(default_factory=list)
    handoff_to: str = ""
    retry_count: int = 0


@dataclass
class WorkflowTaskState:
    id: str
    profile_id: int
    status: str = "pending"
    created_at_ms: int = field(default_factory=lambda: int(time.time() * 1000))
    updated_at_ms: int = field(default_factory=lambda: int(time.time() * 1000))
    started_at_ms: int | None = None
    finished_at_ms: int | None = None
    error: str | None = None
    retry_count: int = 0
    failed_step_key: str | None = None
    checkpoints: dict[str, dict[str, Any]] = field(default_factory=dict)
    steps: list[WorkflowStepState] = field(default_factory=list)


class AgentWorkflowManager:
    def __init__(self) -> None:
        self._tasks: dict[str, WorkflowTaskState] = {}
        self._lock = threading.Lock()

    def restore_persisted_tasks(self) -> None:
        for task in hydrate_workflow_tasks(limit=50):
            with self._lock:
                self._tasks[task.id] = task

    def _persist(self, task: WorkflowTaskState) -> None:
        persist_workflow_task(task)

    def create_task(self, profile_id: int) -> WorkflowTaskState:
        task_id = str(uuid.uuid4())
        task = WorkflowTaskState(
            id=task_id,
            profile_id=profile_id,
            steps=[
                WorkflowStepState(key="profile", name="画像构建智能体", handoff_to="knowledge"),
                WorkflowStepState(key="knowledge", name="知识检索智能体", handoff_to="planner"),
                WorkflowStepState(key="planner", name="路径规划智能体", handoff_to="resource"),
                WorkflowStepState(key="resource", name="资源生成智能体", handoff_to="evaluation"),
                WorkflowStepState(key="evaluation", name="质量审核智能体", handoff_to="profile"),
            ],
        )
        with self._lock:
            self._tasks[task_id] = task
        self._persist(task)
        record_workflow_trace_event(
            task_id=task.id,
            profile_id=task.profile_id,
            event_type="task_created",
            status="pending",
            message="工作流任务已创建。",
        )
        threading.Thread(target=self._run_task, args=(task_id, 0), daemon=True).start()
        return task

    def get_task(self, task_id: str) -> WorkflowTaskState | None:
        with self._lock:
            task = self._tasks.get(task_id)
        if task is not None:
            return task
        restored = load_workflow_task(task_id)
        if restored is None:
            return None
        with self._lock:
            self._tasks[task_id] = restored
        return restored

    def retry_task(self, task_id: str, from_step: str | None = None, force_full: bool = False) -> WorkflowTaskState | None:
        with self._lock:
            task = self._tasks.get(task_id)
            if task is None:
                return None
            if task.status not in TERMINAL_STATUSES:
                return task

            if force_full:
                start_index = 0
                task.checkpoints = {}
            else:
                resume_step = from_step or task.failed_step_key or STEP_ORDER[0]
                start_index = STEP_ORDER.index(resume_step) if resume_step in STEP_ORDER else 0

            task.status = "pending"
            task.started_at_ms = None
            task.finished_at_ms = None
            task.error = None
            task.failed_step_key = None
            task.updated_at_ms = int(time.time() * 1000)
            task.retry_count += 1

            for index, step in enumerate(task.steps):
                if index < start_index:
                    continue
                step.status = "waiting"
                step.message = ""
                step.elapsed_ms = 0
                step.input_summary = ""
                step.output_summary = ""
                step.artifact_refs = []
                if index >= start_index:
                    step.retry_count += 1

        self._persist(task)
        threading.Thread(target=self._run_task, args=(task_id, start_index), daemon=True).start()
        return task

    def list_tasks(self, profile_id: int | None = None, limit: int = 10) -> list[WorkflowTaskState]:
        with self._lock:
            memory_tasks = list(self._tasks.values())
        merged: dict[str, WorkflowTaskState] = {
            item.id: item for item in list_workflow_tasks(profile_id=None, limit=100)
        }
        for item in memory_tasks:
            merged[item.id] = item
        tasks = list(merged.values())
        if profile_id is not None:
            tasks = [item for item in tasks if item.profile_id == profile_id]
        tasks.sort(key=lambda item: item.updated_at_ms, reverse=True)
        return tasks[: max(limit, 1)]

    def _run_task(self, task_id: str, start_index: int = 0) -> None:
        db = SessionLocal()
        try:
            task = self.get_task(task_id)
            if task is None:
                return
            self._mark_task_running(task)
            start = task.started_at_ms or int(time.time() * 1000)

            profile = db.query(StudentProfile).filter(StudentProfile.id == task.profile_id).first()
            if profile is None:
                raise ValueError("工作流任务未找到对应的学生画像。")

            context: dict[str, Any] = {"profile": profile, "checkpoints": task.checkpoints}
            if start_index > 0:
                context.update(self._restore_context_from_checkpoints(task.checkpoints, profile, db))

            step_runners: list[tuple[str, Callable[[Session, WorkflowTaskState, dict[str, Any], int], None]]] = [
                ("profile", self._execute_profile_step),
                ("knowledge", self._execute_knowledge_step),
                ("planner", self._execute_planner_step),
                ("resource", self._execute_resource_step),
                ("evaluation", self._execute_evaluation_step),
            ]

            for step_index, (step_key, runner) in enumerate(step_runners):
                if step_index < start_index:
                    continue

                last_error: Exception | None = None
                for attempt in range(1, MAX_STEP_RETRIES + 1):
                    try:
                        runner(db, task, context, start)
                        self._save_checkpoint(task, step_key, context)
                        last_error = None
                        break
                    except Exception as exc:  # noqa: BLE001
                        last_error = exc
                        with self._lock:
                            target = next((item for item in task.steps if item.key == step_key), None)
                            if target is not None:
                                target.retry_count = attempt
                        if attempt < MAX_STEP_RETRIES:
                            time.sleep(0.4 * attempt)

                if last_error is not None:
                    self._mark_step_failed(task, step_key, str(last_error), start)
                    self._mark_task_failed(task, str(last_error), step_key)
                    return

            self._mark_task_completed(task)
        except Exception as exc:  # noqa: BLE001
            task = self.get_task(task_id)
            if task is not None:
                self._mark_task_failed(task, str(exc), task.failed_step_key)
        finally:
            db.close()

    def _restore_context_from_checkpoints(
        self, checkpoints: dict[str, dict[str, Any]], profile: StudentProfile, db: Session
    ) -> dict[str, Any]:
        restored: dict[str, Any] = {}
        if "knowledge" in checkpoints:
            restored["evidence"] = checkpoints["knowledge"].get("evidence", [])
            restored["doc_count"] = checkpoints["knowledge"].get("doc_count", 0)
        if "planner" in checkpoints:
            path_id = checkpoints["planner"].get("path_id")
            if path_id:
                path = db.query(LearningPath).filter(LearningPath.id == path_id).first()
                if path is not None:
                    restored["path"] = path
        if "resource" in checkpoints:
            resource_ids = checkpoints["resource"].get("resource_ids", [])
            if resource_ids:
                restored["resources"] = (
                    db.query(LearningResource).filter(LearningResource.id.in_(resource_ids)).all()
                )
        restored["profile"] = profile
        return restored

    def _execute_profile_step(
        self, db: Session, task: WorkflowTaskState, context: dict[str, Any], start: int
    ) -> None:
        profile = context["profile"]
        portrait, confidence, mode, note = extract_profile_from_conversation_with_meta(profile.profile_summary, profile)
        risk_tags = _load_json_list(profile.risk_alerts_json)
        context["portrait"] = portrait
        self._run_step(
            task,
            "profile",
            "completed",
            "学习者画像已就绪，可传递给下游智能体。",
            start,
            input_summary=f"画像编号={task.profile_id}；来源=画像摘要",
            output_summary=(
                f"抽取模式={mode}；基础水平={portrait.get('foundation_level')}；当前重点={portrait.get('current_focus')}；"
                f"置信度字段数={len(confidence)}"
            ),
            artifact_refs=[f"risk:{tag}" for tag in risk_tags] + ([f"note:{note}"] if note else []),
        )

    def _execute_knowledge_step(
        self, db: Session, task: WorkflowTaskState, context: dict[str, Any], start: int
    ) -> None:
        profile = context["profile"]
        evidence = get_profile_context(db, profile, limit=4)
        doc_count = db.query(KnowledgeDocument).count()
        context["evidence"] = evidence
        context["doc_count"] = doc_count
        degraded = not evidence and doc_count == 0
        self._run_step(
            task,
            "knowledge",
            "completed" if not degraded else "completed",
            "知识检索智能体已收集规划与生成所需的证据依据。" if evidence else "知识库证据有限，已降级继续后续规划。",
            start,
            input_summary=f"查询={profile.learning_goal} | {profile.weak_points}",
            output_summary=f"证据块数={len(evidence)}；文档数={doc_count}",
            artifact_refs=[f"{item['title']}#chunk{item['chunk_id']}" for item in evidence[:4]],
        )

    def _execute_planner_step(
        self, db: Session, task: WorkflowTaskState, context: dict[str, Any], start: int
    ) -> None:
        profile = context["profile"]
        evidence = context.get("evidence", [])
        path = context.get("path")
        if path is None:
            path = db.query(LearningPath).filter(LearningPath.profile_id == task.profile_id).order_by(LearningPath.id.desc()).first()
        if path is None:
            path = create_learning_path(db, profile)
            planner_message = "路径规划智能体已创建新的有依据阶段方案。"
        else:
            planner_message = "路径规划智能体复用最新路径并刷新证据交接。"
        context["path"] = path
        planner_artifacts = _extract_stage_artifacts(path)
        self._run_step(
            task,
            "planner",
            "completed",
            planner_message,
            start,
            input_summary=f"薄弱点={profile.weak_points}；证据块数={len(evidence)}",
            output_summary=f"阶段={path.current_stage}/{path.total_stages}；版本={path.path_version}",
            artifact_refs=planner_artifacts,
        )

    def _execute_resource_step(
        self, db: Session, task: WorkflowTaskState, context: dict[str, Any], start: int
    ) -> None:
        profile = context["profile"]
        path = context["path"]
        resources = regenerate_learning_resources(db, profile, replace_existing=True)
        context["resources"] = resources
        resource_artifacts = [f"{item.resource_type}:{item.title}" for item in resources[:6]]
        blocked = len([item for item in resources if item.review_status == "blocked_by_safety_output"])
        self._run_step(
            task,
            "resource",
            "completed",
            "资源生成智能体已产出多类型学习资源包。",
            start,
            input_summary=f"路径阶段={path.current_stage}；交接来源=规划智能体",
            output_summary=f"资源数={len(resources)}；拦截数={blocked}",
            artifact_refs=resource_artifacts,
        )

    def _execute_evaluation_step(
        self, db: Session, task: WorkflowTaskState, context: dict[str, Any], start: int
    ) -> None:
        profile = context["profile"]
        path = context["path"]
        resources = context.get("resources", [])
        behaviors = (
            db.query(LearningBehavior)
            .filter(LearningBehavior.profile_id == profile.id)
            .order_by(LearningBehavior.created_at.asc())
            .all()
        )
        metrics, behavior_metrics, _basis, recommendations = build_metric_set(profile, path, resources, behaviors)
        adjustment = suggest_path_adjustment(profile, path, resources, behaviors)
        self._run_step(
            task,
            "evaluation",
            "completed",
            "质量审核智能体已计算评估指标并生成调优建议。",
            start,
            input_summary=f"行为数={len(behaviors)}；资源数={len(resources)}",
            output_summary=(
                f"学习进度={metrics[0]['value']} 正确率={metrics[1]['value']} "
                f"薄弱点修复度={metrics[2]['value']} 调优动作={adjustment['action']}"
            ),
            artifact_refs=[
                f"score_avg={behavior_metrics['score_avg']}",
                f"engagement={behavior_metrics['engagement_avg']}",
                f"recommend:{recommendations[0]}",
            ],
        )

    def _save_checkpoint(self, task: WorkflowTaskState, step_key: str, context: dict[str, Any]) -> None:
        payload: dict[str, Any] = {"saved_at_ms": int(time.time() * 1000)}
        if step_key == "knowledge":
            payload["evidence"] = context.get("evidence", [])
            payload["doc_count"] = context.get("doc_count", 0)
        elif step_key == "planner" and context.get("path") is not None:
            payload["path_id"] = context["path"].id
        elif step_key == "resource" and context.get("resources"):
            payload["resource_ids"] = [item.id for item in context["resources"]]
        elif step_key == "profile" and context.get("portrait") is not None:
            payload["portrait"] = context["portrait"]

        with self._lock:
            task.checkpoints[step_key] = payload
            task.updated_at_ms = int(time.time() * 1000)
        self._persist(task)
        record_workflow_trace_event(
            task_id=task.id,
            profile_id=task.profile_id,
            event_type="checkpoint_saved",
            status="completed",
            step_key=step_key,
            message=f"步骤 {step_key} checkpoint 已保存。",
            metadata={"checkpoint_keys": list(task.checkpoints.keys())},
        )

    def _run_step(
        self,
        task: WorkflowTaskState,
        key: str,
        status: str,
        message: str,
        start: int,
        input_summary: str = "",
        output_summary: str = "",
        artifact_refs: list[str] | None = None,
    ) -> None:
        elapsed_ms = 0
        with self._lock:
            target = next((item for item in task.steps if item.key == key), None)
            if target is None:
                return
            target.status = status
            target.message = message
            elapsed_ms = int(time.time() * 1000) - start
            target.elapsed_ms = elapsed_ms
            target.input_summary = input_summary
            target.output_summary = output_summary
            target.artifact_refs = artifact_refs or []
            task.updated_at_ms = int(time.time() * 1000)
        self._persist(task)
        record_workflow_trace_event(
            task_id=task.id,
            profile_id=task.profile_id,
            event_type="step_completed",
            status=status,
            step_key=key,
            elapsed_ms=elapsed_ms,
            message=message,
            metadata={"output_summary": output_summary},
        )

    def _mark_step_failed(self, task: WorkflowTaskState, step_key: str, error: str, start: int) -> None:
        with self._lock:
            target = next((item for item in task.steps if item.key == step_key), None)
            if target is not None:
                target.status = "failed"
                target.message = error
                target.elapsed_ms = int(time.time() * 1000) - start
        self._persist(task)
        record_workflow_trace_event(
            task_id=task.id,
            profile_id=task.profile_id,
            event_type="step_failed",
            status="failed",
            step_key=step_key,
            elapsed_ms=int(time.time() * 1000) - start,
            message=error,
        )

    def _mark_task_running(self, task: WorkflowTaskState) -> None:
        with self._lock:
            now = int(time.time() * 1000)
            task.status = "running"
            task.started_at_ms = now
            task.updated_at_ms = now
        self._persist(task)
        record_workflow_trace_event(
            task_id=task.id,
            profile_id=task.profile_id,
            event_type="task_running",
            status="running",
            message="工作流任务开始执行。",
        )

    def _mark_task_completed(self, task: WorkflowTaskState) -> None:
        with self._lock:
            now = int(time.time() * 1000)
            task.status = "completed"
            task.failed_step_key = None
            task.finished_at_ms = now
            task.updated_at_ms = now
        self._persist(task)
        record_workflow_trace_event(
            task_id=task.id,
            profile_id=task.profile_id,
            event_type="task_completed",
            status="completed",
            message="工作流任务已全部完成。",
            metadata={"checkpoint_count": len(task.checkpoints)},
        )

    def _mark_task_failed(self, task: WorkflowTaskState, error: str, failed_step: str | None = None) -> None:
        with self._lock:
            now = int(time.time() * 1000)
            task.status = "failed"
            task.error = error
            task.failed_step_key = failed_step
            task.finished_at_ms = now
            task.updated_at_ms = now
        self._persist(task)
        record_workflow_trace_event(
            task_id=task.id,
            profile_id=task.profile_id,
            event_type="task_failed",
            status="failed",
            step_key=failed_step,
            message=error,
            metadata={"failed_step_key": failed_step},
        )


def _extract_stage_artifacts(path: LearningPath) -> list[str]:
    try:
        stages = json.loads(path.stages_json or "[]")
    except json.JSONDecodeError:
        stages = []
    refs: list[str] = []
    for stage in stages[:3]:
        if not isinstance(stage, dict):
            continue
        refs.append(f"stage{stage.get('stage')}:{stage.get('focus_topic', stage.get('title', 'n/a'))}")
        for evidence in stage.get("evidence_refs", [])[:2] if isinstance(stage.get("evidence_refs"), list) else []:
            refs.append(f"evidence:{evidence}")
    return refs


def _load_json_list(raw: str | None) -> list[str]:
    try:
        data = json.loads(raw or "[]")
        return [str(item) for item in data] if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


agent_workflow_manager = AgentWorkflowManager()
