import tempfile
import unittest
from pathlib import Path

from app.db.session import SessionLocal
from app.models import Course
from app.services import knowledge_service as ks


class KnowledgeServiceIntegrationTest(unittest.TestCase):
    def setUp(self) -> None:
        self.db = SessionLocal()
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.original_index_dir = ks.INDEX_DIR
        ks.INDEX_DIR = Path(self.tmp_dir.name) / "faiss_index"

    def tearDown(self) -> None:
        ks.INDEX_DIR = self.original_index_dir
        self.db.close()
        self.tmp_dir.cleanup()

    def test_import_and_search_generates_persisted_index(self) -> None:
        course = self.db.query(Course).filter(Course.name == "Data Structures").first()
        self.assertIsNotNone(course)

        doc_path = Path(self.tmp_dir.name) / "ds_note.txt"
        doc_path.write_text(
            "Binary tree traversal includes preorder inorder postorder and level order strategies.",
            encoding="utf-8",
        )

        result = ks.import_knowledge_directory(self.db, "Data Structures", self.tmp_dir.name)
        self.assertGreaterEqual(result["chunks"], 1)

        search_result = ks.search_knowledge(self.db, "binary tree traversal", course_id=course.id, limit=3)
        self.assertGreaterEqual(len(search_result), 1)

        if ks.FAISS_AVAILABLE:
            index_path, meta_path = ks.get_index_paths(f"course_{course.id}")
            self.assertTrue(index_path.exists())
            self.assertTrue(meta_path.exists())

    def test_answer_question_downgrades_when_key_terms_are_not_covered(self) -> None:
        course = self.db.query(Course).filter(Course.name == "Data Structures").first()
        self.assertIsNotNone(course)

        doc_path = Path(self.tmp_dir.name) / "graph_note.txt"
        doc_path.write_text(
            "Binary tree traversal includes preorder inorder postorder and level order strategies.",
            encoding="utf-8",
        )

        ks.import_knowledge_directory(self.db, "Data Structures", self.tmp_dir.name)
        result = ks.answer_question(
            self.db,
            "Please provide quantum computer hardware selection advice for this course.",
            course_id=course.id,
            limit=3,
        )
        self.assertEqual(result["review_status"], "insufficient_context")
        self.assertFalse(result["grounded"])
        self.assertIn(result["llm_error"], {"insufficient_context", "insufficient_keyword_coverage"})


if __name__ == "__main__":
    unittest.main()
