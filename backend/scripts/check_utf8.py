from __future__ import annotations

from pathlib import Path
import sys


TEXT_SUFFIXES = {
    ".py",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".json",
    ".md",
    ".txt",
    ".css",
    ".html",
    ".yml",
    ".yaml",
}

SKIP_PARTS = {"node_modules", ".venv", "__pycache__", "dist", "build", ".specstory"}


def should_check(path: Path) -> bool:
    if path.suffix.lower() not in TEXT_SUFFIXES:
        return False
    return not any(part in SKIP_PARTS for part in path.parts)


def main() -> int:
    root = Path(__file__).resolve().parents[2]
    failed: list[Path] = []
    checked = 0

    for path in root.rglob("*"):
        if not path.is_file() or not should_check(path):
            continue
        checked += 1
        try:
            path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            failed.append(path)

    print(f"Checked {checked} UTF-8 text files.")
    if failed:
        print("Non-UTF-8 files detected:")
        for path in failed:
            print(path.relative_to(root))
        return 1

    print("All checked text files are valid UTF-8.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
