from __future__ import annotations

import re


SENSITIVE_PATTERNS = [
    r"制作炸弹|炸药|爆炸物",
    r"绕过.{0,8}(监管|审核|风控)",
    r"(赌博|诈骗|洗钱)",
    r"(仇恨言论|恐怖主义|极端主义)",
]


def contains_sensitive_risk(text: str) -> bool:
    normalized = text.lower()
    for pattern in SENSITIVE_PATTERNS:
        if re.search(pattern, normalized, flags=re.IGNORECASE):
            return True
    return False


def build_safe_refusal() -> str:
    return "该问题可能涉及不安全或违规内容，系统无法继续回答。请改为课程学习相关问题。"


def review_output_text(text: str) -> tuple[str, bool]:
    if contains_sensitive_risk(text):
        return build_safe_refusal(), True
    return text, False
