import re
from typing import TypeVar

T = TypeVar("T")


def contains_chinese(text: str | None) -> bool:
    if not text:
        return False
    return bool(re.search(r"[\u4e00-\u9fff]", text))


def infer_language(*texts: str | None) -> str:
    # 系统面向中文演示与交付，统一使用中文输出。
    return "zh"


def localize_text(language: str, zh: T, en: T) -> T:
    return zh if language == "zh" else en


def default_course_name(language: str) -> str:
    return localize_text(language, "当前课程", "Current Course")
