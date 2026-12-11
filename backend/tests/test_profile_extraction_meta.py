import json
import unittest
from unittest.mock import patch

from app.services.profile_service import extract_profile_from_conversation_with_meta


class TestProfileExtractionMeta(unittest.TestCase):
    @patch("app.services.profile_service.is_llm_available", return_value=False)
    def test_fallback_when_llm_disabled(self, _mock_llm: object) -> None:
        text = "我是大三软件工程专业学生，每周学习8小时，准备期末考试。"
        prof, conf, mode, note = extract_profile_from_conversation_with_meta(text, None)
        self.assertEqual(mode, "rules_fallback")
        self.assertEqual(conf, {})
        self.assertEqual(note, "llm_not_available")
        self.assertIn("major", prof)
        self.assertIn("weekly_hours", prof)

    @patch("app.services.profile_service.is_llm_available", return_value=True)
    @patch("app.services.profile_service.chat_completion_with_meta")
    def test_llm_success_returns_confidence(self, mock_chat: object, _mock_avail: object) -> None:
        fields = {
            "major": "Software Engineering",
            "grade": "Junior",
            "learning_goal": "final exam",
            "foundation_level": "intermediate",
            "weak_points": "trees",
            "learning_preference": "visual",
            "weekly_hours": 8,
            "common_mistakes": "boundary",
            "coding_ability": "basic",
            "cognitive_style": "structured",
            "attention_span": "30 min",
            "preferred_modality": "text",
            "practice_preference": "progressive",
            "self_regulation_level": "medium",
            "emotion_risk": "low",
            "current_focus": "trees",
        }
        confidence = {k: 0.82 for k in fields}
        body = json.dumps({"fields": fields, "confidence": confidence})
        mock_chat.return_value = {"ok": True, "content": body, "error": None, "fallback": False}

        text = "任意自述文本用于触发 LLM 分支。"
        prof, conf, mode, note = extract_profile_from_conversation_with_meta(text, None)
        self.assertEqual(mode, "llm")
        self.assertIsNone(note)
        self.assertEqual(prof.get("major"), "Software Engineering")
        self.assertGreater(conf.get("major", 0), 0.5)
