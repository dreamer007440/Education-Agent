from __future__ import annotations

import json
import time
import uuid
from base64 import b64encode
from typing import Any
from urllib import error, request

from app.core.config import settings
from app.db.session import SessionLocal
from app.models import WorkflowTraceEvent

LIFECYCLE_EVENT_TYPES = {"task_created", "task_running", "task_completed", "task_failed"}


def record_workflow_trace_event(
    *,
    task_id: str,
    profile_id: int,
    event_type: str,
    status: str,
    message: str = "",
    step_key: str | None = None,
    elapsed_ms: int = 0,
    metadata: dict[str, Any] | None = None,
) -> None:
    if not settings.workflow_trace_enabled:
        return

    trace_id = task_id
    created_at_ms = int(time.time() * 1000)
    metadata_json = json.dumps(metadata or {}, ensure_ascii=False)

    db = SessionLocal()
    try:
        db.add(
            WorkflowTraceEvent(
                trace_id=trace_id,
                task_id=task_id,
                profile_id=profile_id,
                step_key=step_key,
                event_type=event_type,
                status=status,
                elapsed_ms=elapsed_ms,
                message=message,
                metadata_json=metadata_json,
                created_at_ms=created_at_ms,
            )
        )
        db.commit()
    finally:
        db.close()

    maybe_forward_to_langfuse(
        trace_id=trace_id,
        task_id=task_id,
        profile_id=profile_id,
        event_type=event_type,
        status=status,
        message=message,
        step_key=step_key,
        elapsed_ms=elapsed_ms,
        metadata=metadata or {},
        created_at_ms=created_at_ms,
    )


def list_workflow_trace_events(task_id: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
    db = SessionLocal()
    try:
        query = db.query(WorkflowTraceEvent).order_by(WorkflowTraceEvent.created_at_ms.desc())
        if task_id:
            query = query.filter(WorkflowTraceEvent.task_id == task_id)
        records = query.limit(max(limit, 1)).all()
        return [_serialize_event(record) for record in records]
    finally:
        db.close()


def count_workflow_trace_events() -> int:
    db = SessionLocal()
    try:
        return db.query(WorkflowTraceEvent).count()
    finally:
        db.close()


def langfuse_is_configured() -> bool:
    return bool(
        settings.langfuse_enabled
        and settings.langfuse_public_key.strip()
        and settings.langfuse_secret_key.strip()
        and settings.langfuse_base_url.strip()
    )


def maybe_forward_to_langfuse(
    *,
    trace_id: str,
    task_id: str,
    profile_id: int,
    event_type: str,
    status: str,
    message: str,
    step_key: str | None,
    elapsed_ms: int,
    metadata: dict[str, Any],
    created_at_ms: int,
) -> None:
    if not langfuse_is_configured():
        return

    timestamp = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(created_at_ms / 1000))
    event_id = str(uuid.uuid4())
    span_name = step_key or event_type
    body: dict[str, Any] = {
        "id": event_id,
        "traceId": trace_id,
        "name": span_name,
        "startTime": timestamp,
        "endTime": timestamp,
        "metadata": {
            "task_id": task_id,
            "profile_id": profile_id,
            "event_type": event_type,
            "status": status,
            **metadata,
        },
        "output": message,
        "level": "ERROR" if status == "failed" else "DEFAULT",
    }
    if elapsed_ms > 0:
        body["metadata"]["elapsed_ms"] = elapsed_ms

    payload = {
        "batch": [
            {
                "id": event_id,
                "timestamp": timestamp,
                "type": "span-create",
                "body": body,
            }
        ]
    }

    base_url = settings.langfuse_base_url.rstrip("/")
    url = f"{base_url}/api/public/ingestion"
    auth = b64encode(
        f"{settings.langfuse_public_key.strip()}:{settings.langfuse_secret_key.strip()}".encode("utf-8")
    ).decode("ascii")
    req = request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Basic {auth}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with request.urlopen(req, timeout=5):
            return
    except (error.URLError, TimeoutError, ValueError):
        return


def get_task_trace_timeline(limit: int = 10) -> list[dict[str, Any]]:
    """按 task_id 聚合 trace 事件，返回时间线摘要。"""
    db = SessionLocal()
    try:
        records = (
            db.query(WorkflowTraceEvent)
            .order_by(WorkflowTraceEvent.created_at_ms.desc())
            .all()
        )
    finally:
        db.close()

    # 按 task_id 分组，保持首次出现顺序（最新在前）
    grouped: dict[str, list[WorkflowTraceEvent]] = {}
    order: list[str] = []
    for record in records:
        tid = record.task_id
        if tid not in grouped:
            grouped[tid] = []
            order.append(tid)
        grouped[tid].append(record)

    result: list[dict[str, Any]] = []
    for task_id in order[: max(limit, 1)]:
        events = grouped[task_id]
        # 按 created_at_ms 正序
        events.sort(key=lambda e: e.created_at_ms)

        profile_id = events[0].profile_id if events else 0

        # 提取每个 step_key 的事件组：状态取最新事件，耗时优先取正数 elapsed_ms，
        # 避免 checkpoint_saved 这类 0ms 事件覆盖 step_completed 的真实耗时。
        step_map: dict[str, list[WorkflowTraceEvent]] = {}
        step_order: list[str] = []
        for event in events:
            key = event.step_key or event.event_type
            if key not in step_order:
                step_order.append(key)
                step_map[key] = []
            step_map[key].append(event)

        steps: list[dict[str, Any]] = []
        total_elapsed = 0
        overall_status = "completed"
        for key in step_order:
            event_group = step_map[key]
            ev = event_group[-1]
            is_lifecycle_event = ev.step_key is None and ev.event_type in LIFECYCLE_EVENT_TYPES
            positive_elapsed_values = [item.elapsed_ms for item in event_group if item.elapsed_ms > 0]
            estimated_elapsed = max(positive_elapsed_values, default=0)
            if not is_lifecycle_event and estimated_elapsed == 0 and len(event_group) >= 2:
                estimated_elapsed = max(0, event_group[-1].created_at_ms - event_group[0].created_at_ms)
            steps.append({
                "step_key": ev.step_key,
                "event_type": ev.event_type,
                "status": ev.status,
                "elapsed_ms": estimated_elapsed,
                "message": ev.message,
                "created_at_ms": ev.created_at_ms,
            })
            if not is_lifecycle_event:
                total_elapsed += estimated_elapsed
            if ev.status == "failed":
                overall_status = "failed"
            elif ev.status == "running" and overall_status != "failed":
                overall_status = "running"

        if total_elapsed == 0:
            executable_events = [event for event in events if event.step_key]
            if len(executable_events) >= 2:
                total_elapsed = max(0, executable_events[-1].created_at_ms - executable_events[0].created_at_ms)

        result.append({
            "task_id": task_id,
            "profile_id": profile_id,
            "status": overall_status,
            "total_elapsed_ms": total_elapsed,
            "created_at_ms": events[0].created_at_ms if events else 0,
            "steps": steps,
            "event_count": len(events),
        })

    return result


def _serialize_event(record: WorkflowTraceEvent) -> dict[str, Any]:
    try:
        metadata = json.loads(record.metadata_json or "{}")
        if not isinstance(metadata, dict):
            metadata = {}
    except json.JSONDecodeError:
        metadata = {}

    return {
        "id": record.id,
        "trace_id": record.trace_id,
        "task_id": record.task_id,
        "profile_id": record.profile_id,
        "step_key": record.step_key,
        "event_type": record.event_type,
        "status": record.status,
        "elapsed_ms": record.elapsed_ms,
        "message": record.message,
        "metadata": metadata,
        "created_at_ms": record.created_at_ms,
    }
