"""任务重试：失败任务可被 retry 并增加重试计数。"""
import time
import unittest

from fastapi.testclient import TestClient

from app.main import app
from app.services.agent_workflow_service import agent_workflow_manager


class AgentTaskRetryTest(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_failed_task_can_retry(self) -> None:
        # 先用真实画像创建任务
        profiles_resp = self.client.get("/api/profiles")
        self.assertEqual(profiles_resp.status_code, 200, profiles_resp.text)
        profiles = profiles_resp.json()
        self.assertGreater(len(profiles), 0)
        start_resp = self.client.post("/api/agents/tasks/start", json={"profile_id": profiles[-1]["id"]})
        self.assertEqual(start_resp.status_code, 200, start_resp.text)
        task_id = start_resp.json().get("task_id")
        self.assertTrue(task_id)
        time.sleep(0.05)

        # 测试注入失败态，然后验证 retry 可生效
        task = agent_workflow_manager.get_task(task_id)
        self.assertIsNotNone(task)
        assert task is not None
        with agent_workflow_manager._lock:  # noqa: SLF001
            task.status = "failed"
            task.error = "unit_test_force_failed"
            task.finished_at_ms = int(time.time() * 1000)
            task.updated_at_ms = task.finished_at_ms

        retry_resp = self.client.post(f"/api/agents/tasks/{task_id}/retry")
        self.assertEqual(retry_resp.status_code, 200, retry_resp.text)
        body = retry_resp.json()
        self.assertGreaterEqual(int(body.get("retry_count", 0)), 1)
        self.assertIn(body.get("status"), {"pending", "running"})


if __name__ == "__main__":
    unittest.main()
