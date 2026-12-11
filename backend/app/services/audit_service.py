from __future__ import annotations

import json
from typing import Any

from sqlalchemy.orm import Session

from app.models import AuditLog


def write_audit_log(
    db: Session,
    *,
    actor_user_id: int | None,
    action: str,
    target_type: str,
    target_id: int | str | None = "",
    result: str = "success",
    detail: dict[str, Any] | None = None,
) -> AuditLog:
    record = AuditLog(
        actor_user_id=actor_user_id,
        action=action,
        target_type=target_type,
        target_id=str(target_id or ""),
        result=result,
        detail_json=json.dumps(detail or {}, ensure_ascii=False),
    )
    db.add(record)
    return record
