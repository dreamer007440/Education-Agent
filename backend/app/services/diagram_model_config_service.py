from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.services.llm_service import is_hidream_image_available, is_spark_tti_image_available

CONFIG_PATH = Path(__file__).resolve().parents[2] / "data" / "diagram_model_config.json"

PROVIDER_LABELS = {
    "spark_tti": "讯飞图片生成（星火 TTI）",
    "hidream": "HiDream 图片生成",
}

PROVIDER_DESCRIPTIONS = {
    "spark_tti": "同步文生图，适合教育信息图与概念图解。",
    "hidream": "异步 2K 文生图，细节更丰富，生成耗时略长。",
}


def _default_config() -> dict[str, Any]:
    return {
        "spark_tti_enabled": True,
        "hidream_enabled": False,
        "allow_student_choice": False,
        "default_provider": "spark_tti",
        "primary_mode": "structured",
        "tti_enhance": False,
        "prompt_version": "v1",
    }


def load_diagram_model_config() -> dict[str, Any]:
    if not CONFIG_PATH.exists():
        return _default_config()
    try:
        data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return _default_config()
    if not isinstance(data, dict):
        return _default_config()
    merged = _default_config()
    merged.update({key: data[key] for key in merged if key in data})
    if merged.get("primary_mode") not in {"structured", "tti"}:
        merged["primary_mode"] = "structured"
    if merged["default_provider"] not in PROVIDER_LABELS:
        merged["default_provider"] = "spark_tti"
    if not merged["spark_tti_enabled"] and not merged["hidream_enabled"]:
        merged["spark_tti_enabled"] = True
    if merged["default_provider"] == "hidream" and not merged["hidream_enabled"]:
        merged["default_provider"] = "spark_tti"
    if merged["default_provider"] == "spark_tti" and not merged["spark_tti_enabled"]:
        merged["default_provider"] = "hidream" if merged["hidream_enabled"] else "spark_tti"
    return merged


def save_diagram_model_config(payload: dict[str, Any]) -> dict[str, Any]:
    current = load_diagram_model_config()
    current.update(
        {
            "spark_tti_enabled": bool(payload.get("spark_tti_enabled", current["spark_tti_enabled"])),
            "hidream_enabled": bool(payload.get("hidream_enabled", current["hidream_enabled"])),
            "allow_student_choice": bool(payload.get("allow_student_choice", current["allow_student_choice"])),
            "default_provider": str(payload.get("default_provider", current["default_provider"])),
            "primary_mode": str(payload.get("primary_mode", current.get("primary_mode", "structured"))),
            "tti_enhance": bool(payload.get("tti_enhance", current.get("tti_enhance", False))),
            "prompt_version": str(payload.get("prompt_version", current.get("prompt_version", "v1"))),
        }
    )
    if current.get("primary_mode") not in {"structured", "tti"}:
        current["primary_mode"] = "structured"
    if current["default_provider"] not in PROVIDER_LABELS:
        current["default_provider"] = "spark_tti"
    if not current["spark_tti_enabled"] and not current["hidream_enabled"]:
        current["spark_tti_enabled"] = True
    if current["default_provider"] == "hidream" and not current["hidream_enabled"]:
        current["default_provider"] = "spark_tti"
    if current["default_provider"] == "spark_tti" and not current["spark_tti_enabled"]:
        current["default_provider"] = "hidream" if current["hidream_enabled"] else "spark_tti"
    if not current["hidream_enabled"]:
        current["allow_student_choice"] = False
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_PATH.write_text(json.dumps(current, ensure_ascii=False, indent=2), encoding="utf-8")
    return current


def _provider_available(provider: str) -> bool:
    if provider == "spark_tti":
        return is_spark_tti_image_available()
    if provider == "hidream":
        return is_hidream_image_available()
    return False


def _provider_enabled(provider: str, config: dict[str, Any]) -> bool:
    if provider == "spark_tti":
        return bool(config.get("spark_tti_enabled"))
    if provider == "hidream":
        return bool(config.get("hidream_enabled"))
    return False


def build_diagram_model_config_read() -> dict[str, Any]:
    config = load_diagram_model_config()
    spark_available = _provider_available("spark_tti")
    hidream_available = _provider_available("hidream")
    enabled_ids = [
        provider
        for provider in ("spark_tti", "hidream")
        if _provider_enabled(provider, config) and _provider_available(provider)
    ]
    student_choice_enabled = bool(config.get("allow_student_choice")) and len(enabled_ids) >= 2
    options = [
        {
            "id": provider,
            "label": PROVIDER_LABELS[provider],
            "enabled": _provider_enabled(provider, config),
            "available": _provider_available(provider),
            "description": PROVIDER_DESCRIPTIONS[provider],
        }
        for provider in ("spark_tti", "hidream")
    ]
    return {
        **config,
        "student_choice_enabled": student_choice_enabled,
        "available_providers": options,
        "spark_tti_available": spark_available,
        "hidream_available": hidream_available,
    }


def resolve_diagram_provider(requested: str | None = None) -> tuple[str | None, str | None]:
    config = load_diagram_model_config()
    enabled_available = [
        provider
        for provider in ("spark_tti", "hidream")
        if _provider_enabled(provider, config) and _provider_available(provider)
    ]
    if not enabled_available:
        return None, "diagram_provider_unavailable"

    normalized = (requested or "").strip().lower()
    if normalized in {"spark_tti", "hidream"}:
        if normalized not in enabled_available:
            return None, f"diagram_provider_disabled:{normalized}"
        if not config.get("allow_student_choice") and len(enabled_available) >= 2 and normalized != config.get("default_provider"):
            return None, "diagram_provider_choice_not_allowed"
        return normalized, None

    if len(enabled_available) == 1:
        return enabled_available[0], None

    default_provider = str(config.get("default_provider") or "spark_tti")
    if default_provider in enabled_available:
        return default_provider, None
    return enabled_available[0], None
