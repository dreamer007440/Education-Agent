from __future__ import annotations

import json
import os
from pathlib import Path
import sys
from urllib import error, request

ROOT = Path(__file__).resolve().parents[2]
API_BASE = os.getenv("A3_API_BASE_URL", "http://127.0.0.1:8000/api")


def main() -> int:
    print("Running A3 smoke test...")

    checks = [
        ("health", check_health),
        ("courses", check_courses),
        ("profiles", check_profiles),
        ("learning_paths", check_learning_paths),
        ("resources", check_resources),
        ("knowledge_documents", check_knowledge_documents),
        ("knowledge_search", check_knowledge_search),
        ("system_status", check_system_status),
    ]

    failures: list[str] = []

    for name, fn in checks:
        try:
            fn()
            print(f"[PASS] {name}")
        except Exception as exc:  # noqa: BLE001
            failures.append(f"{name}: {exc}")
            print(f"[FAIL] {name} -> {exc}")

    if failures:
        print("\nSmoke test finished with failures:")
        for item in failures:
            print(f"- {item}")
        return 1

    print("\nSmoke test finished successfully.")
    return 0


def check_health() -> None:
    data = get_json("/health")
    assert data["status"] == "ok"


def check_courses() -> None:
    data = get_json("/courses")
    assert isinstance(data, list) and len(data) >= 1


def check_profiles() -> None:
    data = get_json("/profiles")
    assert isinstance(data, list) and len(data) >= 1


def check_learning_paths() -> None:
    data = get_json("/learning-paths")
    assert isinstance(data, list) and len(data) >= 1


def check_resources() -> None:
    data = get_json("/resources")
    assert isinstance(data, list) and len(data) >= 1


def check_knowledge_documents() -> None:
    data = get_json("/knowledge/documents")
    assert isinstance(data, list) and len(data) >= 1


def check_knowledge_search() -> None:
    payload = {"query": "二叉树 遍历 递归", "course_id": 1, "limit": 3}
    data = post_json("/knowledge/search", payload)
    assert isinstance(data, list)


def check_system_status() -> None:
    data = get_json("/system/status")
    assert "knowledge_document_count" in data
    assert "llm_available" in data


def get_json(path: str) -> dict | list:
    req = request.Request(f"{API_BASE}{path}", method="GET")
    with request.urlopen(req, timeout=15) as response:
        return json.loads(response.read().decode("utf-8"))


def post_json(path: str, payload: dict) -> dict | list:
    req = request.Request(
        f"{API_BASE}{path}",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with request.urlopen(req, timeout=15) as response:
            return json.loads(response.read().decode("utf-8"))
    except error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore")
        raise RuntimeError(detail or str(exc)) from exc


if __name__ == "__main__":
    sys.exit(main())
