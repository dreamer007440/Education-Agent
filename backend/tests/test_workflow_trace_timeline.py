"""测试 get_task_trace_timeline 聚合函数。"""
import unittest
from unittest.mock import patch, MagicMock

from app.services.workflow_trace_service import get_task_trace_timeline


class TestGetTaskTraceTimeline(unittest.TestCase):
    """测试时间线聚合函数。"""

    @patch("app.services.workflow_trace_service.SessionLocal")
    def test_returns_empty_list_when_no_events(self, mock_session_cls: MagicMock) -> None:
        """没有事件时返回空列表。"""
        mock_session = MagicMock()
        mock_session_cls.return_value = mock_session
        mock_session.query.return_value.order_by.return_value.all.return_value = []

        result = get_task_trace_timeline(limit=10)
        self.assertEqual(result, [])
        mock_session.close.assert_called_once()

    @patch("app.services.workflow_trace_service.SessionLocal")
    def test_groups_events_by_task_id(self, mock_session_cls: MagicMock) -> None:
        """按 task_id 分组并返回正确结构。"""
        mock_session = MagicMock()
        mock_session_cls.return_value = mock_session

        # 创建模拟事件
        event1 = MagicMock()
        event1.task_id = "task-1"
        event1.profile_id = 1
        event1.step_key = "profile"
        event1.event_type = "step_completed"
        event1.status = "completed"
        event1.elapsed_ms = 1200
        event1.message = "画像构建完成"
        event1.created_at_ms = 1000

        event2 = MagicMock()
        event2.task_id = "task-1"
        event2.profile_id = 1
        event2.step_key = "knowledge"
        event2.event_type = "step_completed"
        event2.status = "completed"
        event2.elapsed_ms = 800
        event2.message = "知识检索完成"
        event2.created_at_ms = 2000

        event3 = MagicMock()
        event3.task_id = "task-2"
        event3.profile_id = 2
        event3.step_key = "profile"
        event3.event_type = "step_failed"
        event3.status = "failed"
        event3.elapsed_ms = 500
        event3.message = "画像构建失败"
        event3.created_at_ms = 3000

        mock_session.query.return_value.order_by.return_value.all.return_value = [event3, event2, event1]

        result = get_task_trace_timeline(limit=10)
        self.assertEqual(len(result), 2)

        # 第一个任务应该是 task-2（最新）
        self.assertEqual(result[0]["task_id"], "task-2")
        self.assertEqual(result[0]["profile_id"], 2)
        self.assertEqual(result[0]["status"], "failed")
        self.assertEqual(result[0]["total_elapsed_ms"], 500)
        self.assertEqual(len(result[0]["steps"]), 1)
        self.assertEqual(result[0]["steps"][0]["step_key"], "profile")

        # 第二个任务应该是 task-1
        self.assertEqual(result[1]["task_id"], "task-1")
        self.assertEqual(result[1]["profile_id"], 1)
        self.assertEqual(result[1]["status"], "completed")
        self.assertEqual(result[1]["total_elapsed_ms"], 2000)
        self.assertEqual(len(result[1]["steps"]), 2)

    @patch("app.services.workflow_trace_service.SessionLocal")
    def test_limits_results(self, mock_session_cls: MagicMock) -> None:
        """限制返回数量。"""
        mock_session = MagicMock()
        mock_session_cls.return_value = mock_session

        # 创建 5 个不同 task_id 的事件
        events = []
        for i in range(5):
            event = MagicMock()
            event.task_id = f"task-{i}"
            event.profile_id = i
            event.step_key = "profile"
            event.event_type = "step_completed"
            event.status = "completed"
            event.elapsed_ms = 1000
            event.message = "完成"
            event.created_at_ms = 1000 * i
            events.append(event)

        mock_session.query.return_value.order_by.return_value.all.return_value = events

        result = get_task_trace_timeline(limit=3)
        self.assertEqual(len(result), 3)

    @patch("app.services.workflow_trace_service.SessionLocal")
    def test_calculates_total_elapsed_ms(self, mock_session_cls: MagicMock) -> None:
        """正确计算总耗时。"""
        mock_session = MagicMock()
        mock_session_cls.return_value = mock_session

        event1 = MagicMock()
        event1.task_id = "task-1"
        event1.profile_id = 1
        event1.step_key = "step1"
        event1.event_type = "step_completed"
        event1.status = "completed"
        event1.elapsed_ms = 1000
        event1.message = "步骤1完成"
        event1.created_at_ms = 1000

        event2 = MagicMock()
        event2.task_id = "task-1"
        event2.profile_id = 1
        event2.step_key = "step2"
        event2.event_type = "step_completed"
        event2.status = "completed"
        event2.elapsed_ms = 2000
        event2.message = "步骤2完成"
        event2.created_at_ms = 2000

        mock_session.query.return_value.order_by.return_value.all.return_value = [event2, event1]

        result = get_task_trace_timeline(limit=10)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["total_elapsed_ms"], 3000)

    @patch("app.services.workflow_trace_service.SessionLocal")
    def test_overall_status_reflects_worst_step(self, mock_session_cls: MagicMock) -> None:
        """整体状态反映最差步骤状态。"""
        mock_session = MagicMock()
        mock_session_cls.return_value = mock_session

        # 一个 completed，一个 failed
        event1 = MagicMock()
        event1.task_id = "task-1"
        event1.profile_id = 1
        event1.step_key = "step1"
        event1.event_type = "step_completed"
        event1.status = "completed"
        event1.elapsed_ms = 1000
        event1.message = "步骤1完成"
        event1.created_at_ms = 1000

        event2 = MagicMock()
        event2.task_id = "task-1"
        event2.profile_id = 1
        event2.step_key = "step2"
        event2.event_type = "step_failed"
        event2.status = "failed"
        event2.elapsed_ms = 500
        event2.message = "步骤2失败"
        event2.created_at_ms = 2000

        mock_session.query.return_value.order_by.return_value.all.return_value = [event2, event1]

        result = get_task_trace_timeline(limit=10)
        self.assertEqual(result[0]["status"], "failed")

    @patch("app.services.workflow_trace_service.SessionLocal")
    def test_overall_status_running_when_no_failure(self, mock_session_cls: MagicMock) -> None:
        """没有失败但有运行中步骤时，整体状态为 running。"""
        mock_session = MagicMock()
        mock_session_cls.return_value = mock_session

        event1 = MagicMock()
        event1.task_id = "task-1"
        event1.profile_id = 1
        event1.step_key = "step1"
        event1.event_type = "step_completed"
        event1.status = "completed"
        event1.elapsed_ms = 1000
        event1.message = "步骤1完成"
        event1.created_at_ms = 1000

        event2 = MagicMock()
        event2.task_id = "task-1"
        event2.profile_id = 1
        event2.step_key = "step2"
        event2.event_type = "step_started"
        event2.status = "running"
        event2.elapsed_ms = 0
        event2.message = "步骤2运行中"
        event2.created_at_ms = 2000

        mock_session.query.return_value.order_by.return_value.all.return_value = [event2, event1]

        result = get_task_trace_timeline(limit=10)
        self.assertEqual(result[0]["status"], "running")

    @patch("app.services.workflow_trace_service.SessionLocal")
    def test_uses_event_type_when_step_key_missing(self, mock_session_cls: MagicMock) -> None:
        """当 step_key 为空时使用 event_type 作为键。"""
        mock_session = MagicMock()
        mock_session_cls.return_value = mock_session

        event = MagicMock()
        event.task_id = "task-1"
        event.profile_id = 1
        event.step_key = None
        event.event_type = "task_created"
        event.status = "pending"
        event.elapsed_ms = 0
        event.message = "任务创建"
        event.created_at_ms = 1000

        mock_session.query.return_value.order_by.return_value.all.return_value = [event]

        result = get_task_trace_timeline(limit=10)
        self.assertEqual(len(result), 1)
        self.assertEqual(len(result[0]["steps"]), 1)
        self.assertEqual(result[0]["steps"][0]["step_key"], None)
        self.assertEqual(result[0]["steps"][0]["event_type"], "task_created")

    @patch("app.services.workflow_trace_service.SessionLocal")
    def test_closes_session_in_finally(self, mock_session_cls: MagicMock) -> None:
        """确保数据库会话在 finally 中关闭。"""
        mock_session = MagicMock()
        mock_session_cls.return_value = mock_session
        mock_session.query.return_value.order_by.return_value.all.return_value = []

        get_task_trace_timeline(limit=10)
        mock_session.close.assert_called_once()

    @patch("app.services.workflow_trace_service.SessionLocal")
    def test_closes_session_on_exception(self, mock_session_cls: MagicMock) -> None:
        """异常时确保数据库会话关闭。"""
        mock_session = MagicMock()
        mock_session_cls.return_value = mock_session
        mock_session.query.return_value.order_by.return_value.all.side_effect = Exception("数据库错误")

        with self.assertRaises(Exception):
            get_task_trace_timeline(limit=10)
        mock_session.close.assert_called_once()


if __name__ == "__main__":
    unittest.main()