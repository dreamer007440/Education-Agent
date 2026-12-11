from pathlib import Path
import os
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.append(str(ROOT / "backend"))

from app.db.init_db import init_db  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.services.knowledge_service import import_knowledge_directory  # noqa: E402


def main() -> None:
    init_db()
    db = SessionLocal()
    try:
        knowledge_root = ROOT / "data" / "raw" / "data_structures"
        course_name = os.getenv("COURSE_NAME", "数据结构")
        result = import_knowledge_directory(db, course_name, knowledge_root)
        print(f"Imported documents: {result['documents']}")
        print(f"Imported chunks: {result['chunks']}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
