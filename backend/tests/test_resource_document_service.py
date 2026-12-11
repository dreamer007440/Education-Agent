import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services.resource_document_service import (
    build_resource_docx,
    build_resource_markdown,
    ensure_resource_export_files,
    resolve_download_file,
)


class FakeResource:
    def __init__(self, **kwargs):
        self.id = kwargs.get("id", 1)
        self.resource_type = kwargs.get("resource_type", "lesson_note")
        self.title = kwargs.get("title", "二叉树遍历引导讲解讲义")
        self.summary = kwargs.get("summary", "面向二叉树遍历的个性化讲解讲义。")
        self.content = kwargs.get("content", "## 核心概念\n\n- 前序遍历\n- 中序遍历\n\n```python\nprint('demo')\n```")
        self.source_refs = kwargs.get("source_refs", "数据结构教材 (chunk 12)")
        self.target_stage = kwargs.get("target_stage", 1)
        self.estimated_minutes = kwargs.get("estimated_minutes", 25)
        self.difficulty_level = kwargs.get("difficulty_level", "intermediate")
        self.resource_meta_json = kwargs.get("resource_meta_json", "{}")


class ResourceDocumentServiceTests(unittest.TestCase):
    def test_build_resource_markdown_contains_sections(self):
        resource = FakeResource()
        markdown = build_resource_markdown(resource)
        self.assertIn("# 二叉树遍历引导讲解讲义", markdown)
        self.assertIn("## 摘要", markdown)
        self.assertIn("## 正文", markdown)
        self.assertIn("## 来源引用", markdown)

    def test_build_resource_docx_writes_file(self):
        resource = FakeResource()
        with tempfile.TemporaryDirectory() as tmp:
            output_path = Path(tmp) / "sample.docx"
            build_resource_docx(resource, output_path)
            self.assertTrue(output_path.exists())
            self.assertGreater(output_path.stat().st_size, 1000)

    def test_ensure_resource_export_files_updates_meta(self):
        resource = FakeResource()
        fake_dir = Path(tempfile.mkdtemp())

        class FakeSession:
            def add(self, _resource):
                return None

            def commit(self):
                return None

        with patch("app.services.resource_document_service.GENERATED_ASSET_DIR", fake_dir):
            result = ensure_resource_export_files(FakeSession(), resource)

        self.assertTrue(result["document_file_ready"])
        self.assertTrue(result["markdown_file_url"])
        meta = __import__("json").loads(resource.resource_meta_json)
        self.assertTrue(meta["document_file_ready"])
        self.assertTrue(meta["markdown_file_ready"])

    def test_resolve_download_file_docx(self):
        fake_dir = Path(tempfile.mkdtemp())
        docx_path = fake_dir / "resource_1_lesson_note.docx"
        docx_path.write_bytes(b"fake")
        resource = FakeResource(
            resource_meta_json='{"document_file_url":"/assets/generated/resource_1_lesson_note.docx","markdown_file_url":"/assets/generated/resource_1_lesson_note.md"}'
        )

        with patch("app.services.resource_document_service.GENERATED_ASSET_DIR", fake_dir):
            path, filename, media_type = resolve_download_file(resource, "docx")

        self.assertEqual(path, docx_path)
        self.assertTrue(filename.endswith(".docx"))
        self.assertIn("wordprocessingml", media_type)

    def test_build_content_disposition_supports_unicode(self):
        from app.services.resource_document_service import build_content_disposition

        header = build_content_disposition("二叉树讲义.docx", "resource_33_lesson_note")
        self.assertIn("filename=\"resource_33_lesson_note.docx\"", header)
        self.assertIn("filename*=UTF-8", header)
        header.encode("latin-1")


if __name__ == "__main__":
    unittest.main()
