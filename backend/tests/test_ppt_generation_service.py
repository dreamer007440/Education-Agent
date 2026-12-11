import unittest

from app.services.ppt_generation_service import (
    build_ppt_signature,
    is_ppt_generation_available,
    parse_markdown_outline,
)


class PptGenerationServiceTests(unittest.TestCase):
    def test_build_ppt_signature_is_deterministic(self):
        signature = build_ppt_signature("test-app", "test-secret", 1700000000)
        self.assertIsInstance(signature, str)
        self.assertGreater(len(signature), 8)
        self.assertEqual(signature, build_ppt_signature("test-app", "test-secret", 1700000000))

    def test_parse_markdown_outline_from_sections(self):
        content = """# 数据结构答辩方案

## 1. 封面页
- 课程：数据结构
- 目标：期末备考

## 2. 目录页
- 学生画像
- 学习路径
"""
        outline = parse_markdown_outline(content, "默认标题", "答辩摘要")
        self.assertEqual(outline["title"], "数据结构答辩方案")
        self.assertEqual(outline["subTitle"], "答辩摘要")
        self.assertEqual(len(outline["chapters"]), 2)
        self.assertEqual(outline["chapters"][0]["chapterTitle"], "封面页")
        self.assertEqual(len(outline["chapters"][0]["chapterContents"]), 2)

    def test_is_ppt_generation_available_respects_settings(self):
        from app.core.config import settings

        original_enabled = settings.ppt_generation_enabled
        original_app = settings.ppt_generation_app_id
        original_secret = settings.ppt_generation_api_secret
        try:
            settings.ppt_generation_enabled = False
            self.assertFalse(is_ppt_generation_available())
            settings.ppt_generation_enabled = True
            settings.ppt_generation_app_id = "demo-app"
            settings.ppt_generation_api_secret = "demo-secret"
            self.assertTrue(is_ppt_generation_available())
        finally:
            settings.ppt_generation_enabled = original_enabled
            settings.ppt_generation_app_id = original_app
            settings.ppt_generation_api_secret = original_secret


if __name__ == "__main__":
    unittest.main()
