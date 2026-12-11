"""多模态资产统计：图解 PNG 与视频草稿 JSON/Markdown 分别计数。"""

from __future__ import annotations

import json
from datetime import datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.models import LearningResource

GENERATED_ASSET_DIR = Path(__file__).resolve().parents[2] / "data" / "generated_assets"


def _meta_dict(meta_json: str | None) -> dict:
    try:
        return json.loads(meta_json or "{}")
    except json.JSONDecodeError:
        return {}


def _is_recent_file(url: str | None, seven_days_ago: datetime) -> bool:
    if not url or not isinstance(url, str):
        return False
    file_name = url.strip().split("/")[-1]
    if not file_name:
        return False
    file_path = GENERATED_ASSET_DIR / file_name
    if not file_path.exists():
        return False
    return datetime.fromtimestamp(file_path.stat().st_mtime) >= seven_days_ago


def compute_multimodal_metrics(resources: list[LearningResource]) -> tuple[int, int, dict[str, int]]:
    """
    返回 (总单位数, 近7天新增单位数, 类型占比百分数字典)。
    单位：每条资源上的「图解资产」与「视频草稿资产」各计 1（可叠加）。
    """
    seven_days_ago = datetime.now() - timedelta(days=7)
    diagram_units = 0
    video_units = 0
    new_7d = 0

    for item in resources:
        meta = _meta_dict(getattr(item, "resource_meta_json", None))
        asset_url = str(meta.get("asset_url") or "")
        has_diagram = bool(meta.get("asset_ready") and asset_url)
        json_u = meta.get("video_draft_json_url")
        md_u = meta.get("video_draft_markdown_url")
        has_video = bool(meta.get("video_draft_ready") and (json_u or md_u))

        if has_diagram:
            diagram_units += 1
            if _is_recent_file(asset_url, seven_days_ago):
                new_7d += 1
        if has_video:
            video_units += 1
            primary = json_u if json_u else md_u
            if _is_recent_file(str(primary) if primary else None, seven_days_ago):
                new_7d += 1

    total = diagram_units + video_units
    if total > 0:
        ratio = {
            "knowledge_diagram": round((diagram_units / total) * 100),
            "video_draft": round((video_units / total) * 100),
        }
    else:
        ratio = {"knowledge_diagram": 0, "video_draft": 0}

    return total, new_7d, ratio
