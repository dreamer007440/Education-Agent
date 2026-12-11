from __future__ import annotations

import json
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_FIXED_EVAL_JSON = PROJECT_ROOT / "docs" / "fixed_eval_result.json"


def load_fixed_eval_summary() -> dict[str, object] | None:
    if not DEFAULT_FIXED_EVAL_JSON.exists():
        return None
    try:
        payload = json.loads(DEFAULT_FIXED_EVAL_JSON.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None
    return payload if isinstance(payload, dict) else None
