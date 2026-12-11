"""工作流 Trace：任务执行后应产生 trace 事件。"""
import time
import unittest

from fastapi.testclient import TestClient

from app.main import app
from app.services.agent_workflow_service import agent_workflow_manager


class WorkflowTracesTest(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_traces_endpoint_returns_list(self) -> None:
        profiles_resp = self.client.get("/api/profiles")
        self.assertEqual(profiles_resp.status_code, 200, profiles_resp.text)
        profiles = profiles_resp.json()
        self.assertGreater(len(profiles), 0)

        start_resp = self.client.post("/api/agents/tasks/start", json={"profile_id": profiles[-1]["id"]})
        self.assertEqual(start_resp.status_code, 200, start_resp.text)
        task_id = start_resp.json().get("task_id")
        self.assertTrue(task_id)
        time.sleep(0.08)

        task = agent_workflow_manager.get_task(task_id)
        self.assertIsNotNone(task)

        traces_resp = self.client.get("/api/agents/traces", params={"task_id": task_id, "limit": 20})
        self.assertEqual(traces_resp.status_code, 200, traces_resp.text)
        traces = traces_resp.json()
        self.assertIsInstance(traces, list)
        self.assertGreater(len(traces), 0)
        self.assertEqual(traces[0].get("task_id"), task_id)


if __name__ == "__main__":
    unittest.main()
