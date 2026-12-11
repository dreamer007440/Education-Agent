from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import LearningResource
from app.services.resource_document_service import ensure_resource_export_files, enrich_profile_documents

__all__ = ["enrich_resource_documents", "enrich_profile_resource_documents"]


def enrich_resource_documents(db: Session, resources: list[LearningResource]) -> dict[str, int]:
    docx_ready = 0
    markdown_ready = 0
    for resource in resources:
        result = ensure_resource_export_files(db, resource)
        if result.get("markdown_file_url"):
            markdown_ready += 1
        if result.get("document_file_ready"):
            docx_ready += 1
    db.commit()
    return {
        "processed": len(resources),
        "markdown_ready": markdown_ready,
        "docx_ready": docx_ready,
    }


def enrich_profile_resource_documents(db: Session, profile_id: int) -> dict[str, int | bool]:
    return enrich_profile_documents(db, profile_id)
