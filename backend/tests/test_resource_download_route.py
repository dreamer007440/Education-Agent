import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app


class ResourceDownloadRouteTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_download_docx_with_unicode_title(self):
        fake_dir = Path(__file__).resolve().parents[1] / "data" / "generated_assets"
        docx_candidates = list(fake_dir.glob("resource_*_lesson_note*.docx"))
        if not docx_candidates:
            self.skipTest("No lesson_note docx fixture available.")
        docx_path = docx_candidates[0]
        resource_id = int(docx_path.name.split("_")[1])

        with patch(
            "app.services.resource_document_service._resolve_export_path",
            return_value=docx_path,
        ):
            response = self.client.get(f"/api/resources/{resource_id}/download?format=docx")

        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn("wordprocessingml", response.headers.get("content-type", ""))
        disposition = response.headers.get("content-disposition", "")
        self.assertIn("attachment", disposition)
        disposition.encode("latin-1")
        self.assertGreater(len(response.content), 0)


if __name__ == "__main__":
    unittest.main()
