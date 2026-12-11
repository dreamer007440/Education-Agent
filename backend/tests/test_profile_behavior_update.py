import unittest

from app.services.profile_service import update_profile_from_behavior


class DummyDB:
    def add(self, _obj) -> None:
        return None

    def commit(self) -> None:
        return None

    def refresh(self, _obj) -> None:
        return None


class DummyProfile:
    def __init__(self) -> None:
        self.course_id = 1
        self.major = "Computer Science"
        self.grade = "Sophomore"
        self.learning_goal = "prepare for the final exam"
        self.foundation_level = "intermediate"
        self.weak_points = "tree traversal"
        self.learning_preference = "visual explanations"
        self.weekly_hours = 8
        self.common_mistakes = "recursion exits"
        self.coding_ability = "basic to intermediate"
        self.cognitive_style = "structured"
        self.attention_span = "30-40 minutes"
        self.preferred_modality = "text + diagram"
        self.practice_preference = "progressive practice"
        self.self_regulation_level = "medium"
        self.emotion_risk = "low"
        self.current_focus = "tree traversal"
        self.profile_version = 1
        self.profile_summary = ""
        self.dynamic_insight = ""
        self.recommended_actions_json = "[]"
        self.risk_alerts_json = "[]"
        self.mastery_snapshot_json = "[]"
        self.behavior_summary_json = "[]"


class ProfileBehaviorUpdateTest(unittest.TestCase):
    def test_low_score_updates_multiple_profile_fields(self) -> None:
        profile = DummyProfile()
        result = update_profile_from_behavior(
            DummyDB(),
            profile,
            event_type="quiz_submit",
            stage=2,
            score=45,
            engagement_level="low",
            note="binary tree recursion still confusing",
        )

        self.assertEqual(result["profile_version_before"], 1)
        self.assertEqual(result["profile_version_after"], 2)
        self.assertIn("current_focus", result["changed_fields"])
        self.assertIn("common_mistakes", result["changed_fields"])
        self.assertIn("self_regulation_level", result["changed_fields"])
        self.assertIn("emotion_risk", result["changed_fields"])


if __name__ == "__main__":
    unittest.main()
