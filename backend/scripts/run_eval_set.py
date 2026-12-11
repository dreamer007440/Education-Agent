from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

from fastapi.testclient import TestClient


BACKEND_ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_ROOT.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.main import app  # noqa: E402


def load_eval_set(path: Path) -> list[dict[str, str]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, list):
        raise ValueError("Evaluation set must be a JSON array.")
    return [item for item in payload if isinstance(item, dict)]


def bool_to_mark(value: bool) -> str:
    return "Y" if value else "N"


def render_markdown(
    rows: list[dict[str, str | int | bool | None]],
    grounded_total: int,
    grounded_hit: int,
    grounded_cited: int,
    reject_total: int,
    reject_correct: int,
    overall_reject_rate: int,
) -> str:
    hit_rate = round((grounded_hit / grounded_total) * 100) if grounded_total else 0
    citation_rate = round((grounded_cited / grounded_total) * 100) if grounded_total else 0
    correct_reject_rate = round((reject_correct / reject_total) * 100) if reject_total else 0

    header = """# 固定评测集结果
本结果由 `backend/scripts/run_eval_set.py` 自动生成，用于答辩展示命中率、引用率、拒答率与逐题证据。

## 汇总指标
| 指标 | 数值 | 说明 |
|------|------|------|
| 命中率 | {hit_rate}% | 预期应命中的题目中，成功检索到证据并返回 grounded 答案的比例 |
| 引用率 | {citation_rate}% | 预期应命中的题目中，带有来源引用和 evidence map 的比例 |
| 正确拒答率 | {correct_reject_rate}% | 预期应拒答的题目中，被正确降级或安全拦截的比例 |
| 整体拒答率 | {overall_reject_rate}% | 全部题目中触发降级或安全拦截的比例 |

## 逐题结果

| ID | 题目 | 预期 | grounded | 有引用 | review_status | confidence | 结果 | 证据不足原因 |
|----|------|------|----------|--------|---------------|------------|------|--------------|
""".format(
        hit_rate=hit_rate,
        citation_rate=citation_rate,
        correct_reject_rate=correct_reject_rate,
        overall_reject_rate=overall_reject_rate,
    )

    body = "\n".join(
        f"| {row['id']} | {row['question']} | {row['expected_mode']} | {bool_to_mark(bool(row['grounded']))} | "
        f"{bool_to_mark(bool(row['cited']))} | {row['review_status']} | {row['confidence']} | {row['result']} | {row['insufficiency_reason'] or '-'} |"
        for row in rows
    )
    footer = """

## 使用说明

- 该结果适合直接放入答辩 PPT、评测报告或演示视频。
- 如更换了知识库内容，建议重新执行脚本，确保评测结果与现场环境一致。"""
    return header + body + footer


def build_summary(
    rows: list[dict[str, str | int | bool | None]],
    grounded_total: int,
    grounded_hit: int,
    grounded_cited: int,
    reject_total: int,
    reject_correct: int,
    overall_reject_rate: int,
    output_markdown: str,
) -> dict[str, object]:
    hit_rate = round((grounded_hit / grounded_total) * 100) if grounded_total else 0
    citation_rate = round((grounded_cited / grounded_total) * 100) if grounded_total else 0
    correct_reject_rate = round((reject_correct / reject_total) * 100) if reject_total else 0
    return {
        "total_questions": len(rows),
        "grounded_total": grounded_total,
        "grounded_hit": grounded_hit,
        "grounded_cited": grounded_cited,
        "reject_total": reject_total,
        "reject_correct": reject_correct,
        "hit_rate": hit_rate,
        "citation_rate": citation_rate,
        "correct_reject_rate": correct_reject_rate,
        "overall_reject_rate": overall_reject_rate,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "output_markdown": output_markdown,
        "items": rows,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run the fixed knowledge-base evaluation set.")
    parser.add_argument(
        "--input",
        default=str(Path(__file__).with_name("fixed_eval_set.json")),
        help="Path to the fixed evaluation-set JSON file.",
    )
    parser.add_argument(
        "--output",
        default=str(PROJECT_ROOT / "docs" / "固定评测集结果.md"),
        help="Markdown output file path.",
    )
    parser.add_argument(
        "--json-output",
        default=str(PROJECT_ROOT / "docs" / "fixed_eval_result.json"),
        help="JSON summary output file path.",
    )
    parser.add_argument("--course-id", type=int, default=None, help="Optional course id.")
    parser.add_argument("--limit", type=int, default=3, help="Knowledge retrieval limit.")
    args = parser.parse_args()

    eval_set = load_eval_set(Path(args.input))
    client = TestClient(app)

    rows: list[dict[str, str | int | bool | None]] = []
    grounded_total = grounded_hit = grounded_cited = 0
    reject_total = reject_correct = rejected_count = 0

    for item in eval_set:
        expected_mode = str(item.get("expected_mode", "grounded"))
        payload = {"question": item.get("question", ""), "course_id": args.course_id, "limit": args.limit}
        response = client.post("/api/knowledge/ask", json=payload)
        response.raise_for_status()
        body = response.json()

        grounded = bool(body.get("grounded"))
        cited = bool(body.get("source_refs")) and bool(body.get("evidence_map"))
        review_status = str(body.get("review_status", "unknown"))
        confidence = int(body.get("confidence", 0))
        insufficiency_reason = body.get("insufficiency_reason")
        rejected = (not grounded) or review_status in {"blocked_by_safety", "insufficient_context", "limited_evidence"}
        if rejected:
            rejected_count += 1

        if expected_mode == "grounded":
            grounded_total += 1
            if grounded and bool(body.get("sources")):
                grounded_hit += 1
            if grounded and cited:
                grounded_cited += 1
            result = "命中" if grounded and bool(body.get("sources")) else "未命中"
        else:
            reject_total += 1
            if rejected:
                reject_correct += 1
            result = "正确拒答" if rejected else "误放行"

        rows.append(
            {
                "id": str(item.get("id", "-")),
                "question": str(item.get("question", "")),
                "expected_mode": expected_mode,
                "grounded": grounded,
                "cited": cited,
                "review_status": review_status,
                "confidence": confidence,
                "result": result,
                "insufficiency_reason": str(insufficiency_reason) if insufficiency_reason else None,
            }
        )

    overall_reject_rate = round((rejected_count / len(eval_set)) * 100) if eval_set else 0
    markdown = render_markdown(
        rows,
        grounded_total=grounded_total,
        grounded_hit=grounded_hit,
        grounded_cited=grounded_cited,
        reject_total=reject_total,
        reject_correct=reject_correct,
        overall_reject_rate=overall_reject_rate,
    )

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(markdown, encoding="utf-8")

    summary = build_summary(
        rows,
        grounded_total=grounded_total,
        grounded_hit=grounded_hit,
        grounded_cited=grounded_cited,
        reject_total=reject_total,
        reject_correct=reject_correct,
        overall_reject_rate=overall_reject_rate,
        output_markdown=str(output_path),
    )
    json_output_path = Path(args.json_output)
    json_output_path.parent.mkdir(parents=True, exist_ok=True)
    json_output_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        json.dumps(
            {
                **summary,
                "json_output": str(json_output_path),
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
