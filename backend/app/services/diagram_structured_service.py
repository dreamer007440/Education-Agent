from __future__ import annotations

import json
import math
from html import escape

from sqlalchemy.orm import Session

from app.models import LearningResource
from app.services.generation_service import GENERATED_ASSET_DIR, extract_diagram_keywords, sanitize_filename


def build_mindmap_spec(title: str, content: str) -> dict[str, object]:
    center = (title or "知识导图").strip()[:40]
    branches = extract_diagram_keywords(content or title, max_items=6)
    return {"center": center, "branches": branches}


def render_mindmap_radial_svg(spec: dict[str, object]) -> str:
    center = str(spec.get("center") or "知识导图")
    branches = [str(item) for item in spec.get("branches", []) if str(item).strip()]
    if not branches:
        branches = ["核心概念", "知识要点"]

    width, height = 920, 620
    cx, cy = width // 2, height // 2 + 10
    radius = 210
    colors = ["#0ea5e9", "#6366f1", "#14b8a6", "#f59e0b", "#ec4899", "#8b5cf6"]

    branch_nodes: list[str] = []
    lines: list[str] = []
    for index, label in enumerate(branches):
        angle = (-math.pi / 2) + (index * (2 * math.pi) / max(len(branches), 1))
        x = cx + radius * math.cos(angle)
        y = cy + radius * math.sin(angle)
        color = colors[index % len(colors)]
        lines.append(
            f'<line x1="{cx}" y1="{cy}" x2="{x:.1f}" y2="{y:.1f}" stroke="{color}" stroke-width="2.5" stroke-opacity="0.55"/>'
        )
        branch_nodes.append(
            f'<g>'
            f'<circle cx="{x:.1f}" cy="{y:.1f}" r="54" fill="{color}18" stroke="{color}" stroke-width="2"/>'
            f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="middle" dominant-baseline="middle" class="branch">{escape(label[:12])}</text>'
            f"</g>"
        )

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">\n'
        '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">'
        '<stop offset="0%" stop-color="#f8fbff"/><stop offset="100%" stop-color="#eef2ff"/></linearGradient></defs>\n'
        f'<rect width="{width}" height="{height}" fill="url(#bg)" rx="24"/>\n'
        f'<text x="48" y="52" class="tag">STRUCTURED MINDMAP</text>\n'
        f'<circle cx="{cx}" cy="{cy}" r="72" fill="#0ea5e922" stroke="#0ea5e9" stroke-width="3"/>\n'
        f'<text x="{cx}" y="{cy}" text-anchor="middle" dominant-baseline="middle" class="center">{escape(center[:16])}</text>\n'
        f'{"".join(lines)}\n'
        f'{"".join(branch_nodes)}\n'
        "<style>"
        ".tag{font:600 16px 'Segoe UI','Microsoft YaHei',sans-serif;fill:#0369a1;letter-spacing:0.08em;}"
        ".center{font:700 22px 'Segoe UI','Microsoft YaHei',sans-serif;fill:#0f172a;}"
        ".branch{font:600 15px 'Segoe UI','Microsoft YaHei',sans-serif;fill:#1e293b;}"
        "</style>\n"
        "</svg>\n"
    )


def generate_structured_diagram_for_resource(db: Session, resource: LearningResource) -> dict[str, object]:
    spec = build_mindmap_spec(resource.title, resource.content)
    svg_content = render_mindmap_radial_svg(spec)
    file_name = f"resource_{resource.id}_diagram_structured.svg"
    GENERATED_ASSET_DIR.mkdir(parents=True, exist_ok=True)
    output_path = GENERATED_ASSET_DIR / file_name
    output_path.write_text(svg_content, encoding="utf-8")
    asset_url = f"/assets/generated/{file_name}"

    try:
        meta = json.loads(resource.resource_meta_json or "{}")
    except json.JSONDecodeError:
        meta = {}

    meta.update(
        {
            "asset_type": "svg",
            "asset_url": asset_url,
            "asset_ready": True,
            "asset_kind": "structured_mindmap_diagram",
            "diagram_mode": "structured",
            "diagram_spec": spec,
            "diagram_error": None,
            "diagram_retries": 0,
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
        "asset_kind": "structured_mindmap_diagram",
        "diagram_mode": "structured",
        "provider": "structured_svg",
        "model_used": "radial_mindmap_v1",
        "diagram_engine": "structured",
        "retries_used": 0,
        "error": None,
    }


def generate_qa_structured_diagram(question: str, answer: str) -> dict[str, object]:
    spec = build_mindmap_spec(question[:60], answer)
    svg_content = render_mindmap_radial_svg(spec)
    file_name = f"knowledge_qa_diagram_structured_{sanitize_filename(question)[:24]}.svg"
    GENERATED_ASSET_DIR.mkdir(parents=True, exist_ok=True)
    output_path = GENERATED_ASSET_DIR / file_name
    if output_path.exists():
        file_name = f"knowledge_qa_diagram_structured_{abs(hash(question + answer)) % 10_000_000}.svg"
        output_path = GENERATED_ASSET_DIR / file_name
    output_path.write_text(svg_content, encoding="utf-8")
    return {
        "ok": True,
        "error": None,
        "asset_url": f"/assets/generated/{file_name}",
        "asset_kind": "knowledge_qa_diagram_structured",
        "diagram_mode": "structured",
    }
