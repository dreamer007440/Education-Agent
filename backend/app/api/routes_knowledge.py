import asyncio
import json

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.models import Course, KnowledgeDocument
from app.schemas.knowledge import (
    KnowledgeAnswerResponse,
    KnowledgeAskRequest,
    KnowledgeDeleteResponse,
    KnowledgeDiagramExplainRequest,
    KnowledgeDiagramExplainResponse,
    KnowledgeDocumentDetailRead,
    KnowledgeDocumentRead,
    KnowledgeReindexResponse,
    KnowledgeSearchRequest,
    KnowledgeSearchResult,
    KnowledgeUploadResponse,
)
from app.services.generation_service import generate_qa_diagram_image
from app.services.knowledge_service import (
    answer_question,
    delete_knowledge_document,
    import_knowledge_directory,
    iter_answer_question_events,
    rebuild_knowledge_index,
    save_uploaded_knowledge_file,
    search_knowledge,
)
from app.services.localization_service import default_course_name

router = APIRouter()


def resolve_default_course_name(db: Session) -> str:
    course = db.query(Course).order_by(Course.id.asc()).first()
    return course.name if course else default_course_name("zh")


@router.get("/documents", response_model=list[KnowledgeDocumentRead])
def list_documents(db: Session = Depends(get_db)):
    return db.query(KnowledgeDocument).all()


@router.get("/documents/{document_id}", response_model=KnowledgeDocumentDetailRead)
def get_document(document_id: int, db: Session = Depends(get_db)):
    document = db.query(KnowledgeDocument).filter(KnowledgeDocument.id == document_id).first()
    if document is None:
        raise HTTPException(status_code=404, detail="Knowledge document not found.")
    return document


@router.post("/search", response_model=list[KnowledgeSearchResult])
def search_documents(payload: KnowledgeSearchRequest, db: Session = Depends(get_db)):
    return search_knowledge(db, payload.query, payload.course_id, payload.limit)


@router.post("/ask", response_model=KnowledgeAnswerResponse)
def ask_question(payload: KnowledgeAskRequest, db: Session = Depends(get_db)):
    return answer_question(db, payload.question, payload.course_id, payload.limit)


@router.post("/diagram", response_model=KnowledgeDiagramExplainResponse)
def generate_knowledge_explain_diagram(payload: KnowledgeDiagramExplainRequest):
    result = generate_qa_diagram_image(
        payload.question,
        payload.answer,
        payload.evidence,
        requested_provider=payload.provider,
    )
    return KnowledgeDiagramExplainResponse(
        ok=bool(result.get("ok")),
        asset_url=result.get("asset_url") if isinstance(result.get("asset_url"), str) else None,
        error=result.get("error") if isinstance(result.get("error"), str) else None,
        asset_kind=result.get("asset_kind") if isinstance(result.get("asset_kind"), str) else None,
    )


@router.post("/ask/stream")
async def ask_question_stream(payload: KnowledgeAskRequest, db: Session = Depends(get_db)):
    async def event_generator():
        for event_type, event_data in iter_answer_question_events(
            db, payload.question, payload.course_id, payload.limit
        ):
            yield f"event: {event_type}\ndata: {json.dumps(event_data, ensure_ascii=False)}\n\n"
            await asyncio.sleep(0)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/upload", response_model=KnowledgeUploadResponse)
async def upload_document(
    file: UploadFile = File(...),
    course_name: str | None = Form(default=None),
    db: Session = Depends(get_db),
):
    resolved_course_name = course_name or resolve_default_course_name(db)
    try:
        content = await file.read()
        saved_path = save_uploaded_knowledge_file(
            file.filename or "uploaded_file",
            content,
            settings.data_structures_dir,
        )
        result = import_knowledge_directory(db, resolved_course_name, settings.data_structures_dir)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return KnowledgeUploadResponse(
        filename=file.filename or "uploaded_file",
        saved_path=str(saved_path),
        imported_documents=result["documents"],
        imported_chunks=result["chunks"],
    )


@router.post("/reindex", response_model=KnowledgeReindexResponse)
def reindex_documents(db: Session = Depends(get_db)):
    try:
        return rebuild_knowledge_index(db, resolve_default_course_name(db), settings.data_structures_dir)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/documents/{document_id}", response_model=KnowledgeDeleteResponse)
def delete_document(document_id: int, db: Session = Depends(get_db)):
    document = delete_knowledge_document(db, document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Knowledge document not found.")
    return KnowledgeDeleteResponse(document_id=document.id, title=document.title, deleted=True)
