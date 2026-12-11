#!/usr/bin/env python3
"""结构化图解轻量评测：检查 spec 分支数与 SVG 基本完整性。"""

from __future__ import annotations

import json
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.services.diagram_structured_service import build_mindmap_spec, render_mindmap_radial_svg

SAMPLES = [
    {
        "id": "binary_tree",
        "title": "二叉树遍历",
        "content": "前序遍历、中序遍历、后序遍历、递归边界、栈模拟、时间复杂度",
    },
    {
        "id": "graph_shortest",
        "title": "图最短路径",
        "content": "Dijkstra、BFS、松弛操作、优先队列、负权边限制",
    },
    {
        "id": "sorting",
        "title": "排序算法",
        "content": "快速排序、归并排序、时间复杂度、稳定性、分治思想",
    },
]


def evaluate_sample(sample: dict[str, str]) -> dict[str, object]:
    spec = build_mindmap_spec(sample["title"], sample["content"])
    svg = render_mindmap_radial_svg(spec)
    branches = spec.get("branches", [])
    branch_count = len(branches) if isinstance(branches, list) else 0
    has_center = bool(str(spec.get("center", "")).strip())
    has_svg_root = svg.strip().startswith("<svg")
    has_branch_nodes = "<circle" in svg and "<text" in svg
    passed = has_center and branch_count >= 2 and has_svg_root and has_branch_nodes
    return {
        "id": sample["id"],
        "title": sample["title"],
        "branch_count": branch_count,
        "svg_bytes": len(svg.encode("utf-8")),
        "passed": passed,
    }


def main() -> int:
    results = [evaluate_sample(item) for item in SAMPLES]
    passed_count = sum(1 for item in results if item["passed"])
    payload = {
        "total": len(results),
        "passed": passed_count,
        "pass_rate": round((passed_count / len(results)) * 100, 1) if results else 0,
        "items": results,
    }
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0 if passed_count == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
