"""流式：知识问答 SSE 包含 progress / result / done 事件序列。"""
import unittest

from fastapi.testclient import TestClient

from app.main import app


class KnowledgeStreamEventsTest(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_ask_stream_contains_event_sequence(self) -> None:
        resp = self.client.post(
            "/api/knowledge/ask/stream",
            json={"question": "数据结构课程里栈和队列有什么区别？", "course_id": None, "limit": 2},
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        text = resp.text
        self.assertIn("event: progress", text)
        self.assertIn("event: retrieval", text)
        self.assertTrue("event: token" in text or "event: result" in text)
        self.assertIn("event: result", text)
        self.assertIn("event: done", text)


if __name__ == "__main__":
    unittest.main()
