import unittest

from app.services.learning_cycle_service import build_metric_set


class DummyProfile:
    def __init__(self) -> None:
        self.current_focus = "tree traversal"
        self.weak_points = "tree traversal, graph shortest path"
        self.preferred_modality = "diagram + card"
        self.weekly_hours = 8
        self.emotion_risk = "low"
        self.self_regulation_level = "medium"


class DummyPath:
    def __init__(self) -> None:
        self.total_stages = 3
        self.current_stage = 2
        self.stages_json = "[]"


class DummyResource:
    def __init__(self, resource_type: str, minutes: int = 20) -> None:
        self.resource_type = resource_type
        self.estimated_minutes = minutes
        self.review_status = "grounded"


class DummyBehavior:
    def __init__(self, event_type: str, score: int | None, engagement: str, minutes: int, trigger: bool = False) -> None:
        self.event_type = event_type
        self.score = score
        self.engagement_level = engagement
        self.duration_minutes = minutes
        self.trigger_adjustment = trigger


class LearningCycleMetricTest(unittest.TestCase):
    def test_build_metric_set_returns_five_core_metrics(self) -> None:
        profile = DummyProfile()
        path = DummyPath()
        resources = [
            DummyResource("lesson_note", 25),
            DummyResource("exercise", 30),
            DummyResource("mindmap", 15),
            DummyResource("code_case", 35),
            DummyResource("quiz", 20),
        ]
        behaviors = [
            DummyBehavior("quiz_submit", 55, "medium", 30, True),
            DummyBehavior("practice_complete", 78, "high", 35),
            DummyBehavior("quiz_submit", 88, "high", 25),
        ]

        metrics, behavior_metrics, basis, recommendations = build_metric_set(profile, path, resources, behaviors)

        self.assertEqual(len(metrics), 5)
        self.assertEqual(metrics[0]["key"], "progress")
        self.assertEqual(metrics[1]["key"], "accuracy")
        self.assertEqual(metrics[2]["key"], "weak_point_repair")
        self.assertGreater(float(behavior_metrics["score_avg"]), 0)
        self.assertGreaterEqual(float(behavior_metrics["score_posttest"]), float(behavior_metrics["score_pretest"]))
        self.assertIn("engagement_posttest", behavior_metrics)
        self.assertGreaterEqual(len(basis), 5)
        self.assertGreaterEqual(len(recommendations), 1)


if __name__ == "__main__":
    unittest.main()
