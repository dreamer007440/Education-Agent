import unittest
from datetime import datetime, timedelta

from app.services.recommendation_service import build_recommended_resources


class DummyProfile:
    def __init__(self, weak_points: str, modality: str) -> None:
        self.id = 1
        self.weak_points = weak_points
        self.current_focus = weak_points
        self.common_mistakes = ""
        self.foundation_level = "intermediate"
        self.learning_preference = modality
        self.preferred_modality = modality
        self.practice_preference = modality


class DummyPath:
    current_stage = 1


class DummyResource:
    def __init__(self, resource_id: int, resource_type: str, title: str, summary: str) -> None:
        self.id = resource_id
        self.profile_id = 1
        self.resource_type = resource_type
        self.title = title
        self.summary = summary
        self.content = summary
        self.difficulty_level = "intermediate"
        self.target_stage = 1
        self.review_status = "teacher_approved"
        self.resource_meta_json = "{}"


class DummyBehavior:
    def __init__(self, event_type: str, note: str) -> None:
        self.event_type = event_type
        self.note = note
        self.score = None
        self.created_at = datetime.utcnow() - timedelta(days=1)


class RecommendationServiceTest(unittest.TestCase):
    def test_profile_features_change_recommendation_order(self) -> None:
        resources = [
            DummyResource(1, "mindmap", "二叉树遍历可视化导图", "二叉树遍历 递归 图解"),
            DummyResource(2, "code_case", "图最短路径代码实操", "图最短路径 Dijkstra 代码"),
            DummyResource(3, "quiz", "阶段测验", "二叉树遍历 图最短路径"),
        ]

        tree_profile = DummyProfile("二叉树遍历", "图解 可视化")
        graph_profile = DummyProfile("图最短路径", "代码 实操")

        tree_recommendations = build_recommended_resources(tree_profile, DummyPath(), resources, [], limit=3)
        graph_recommendations = build_recommended_resources(graph_profile, DummyPath(), resources, [], limit=3)

        self.assertNotEqual(tree_recommendations[0].id, graph_recommendations[0].id)
        self.assertIn("recommendation", tree_recommendations[0].resource_meta_json)

    def test_recent_negative_feedback_filters_resource(self) -> None:
        resource = DummyResource(1, "exercise", "二叉树遍历练习", "二叉树遍历")
        profile = DummyProfile("二叉树遍历", "练习")
        behaviors = [DummyBehavior("resource_too_hard", "resource_id=1")]

        recommendations = build_recommended_resources(profile, DummyPath(), [resource], behaviors, limit=3)

        self.assertEqual(recommendations, [])


if __name__ == "__main__":
    unittest.main()
