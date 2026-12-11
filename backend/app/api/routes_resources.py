import asyncio
import json
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.api.routes_auth import get_current_user_optional
from app.models import LearningBehavior, LearningPath, LearningResource, StudentProfile, UserAccount
from app.schemas.learning_resource import (
    KnowledgeDiagramRequest,
    KnowledgeDiagramResult,
    PptFileResult,
    ResourceRecommendationFeedbackCreate,
    ResourceRecommendationFeedbackRead,
    ResourceDocumentBatchResult,
    ResourceDocumentResult,
    ResourceRead,
    ResourceReviewUpdate,
    VideoDraftResult,
)
from app.services.generation_service import (
    create_learning_path,
    generate_knowledge_diagram_image,
    generate_knowledge_diagram_with_progress,
    generate_video_draft_for_resource,
    regenerate_learning_resources,
)
from app.services.multimodal_service import enrich_profile_resource_documents
from app.services.ppt_generation_service import generate_ppt_for_resource_id, is_ppt_generation_available
from app.services.access_control import ensure_profile_access, require_role
from app.services.recommendation_service import (
    RecommendationFeedback,
    build_recommended_resources,
    record_recommendation_feedback,
)
from app.services.resource_document_service import (
    build_content_disposition,
    ensure_resource_export_files,
    ensure_resource_export_files_by_id,
    resolve_download_file,
)

router = APIRouter()


@router.get("", response_model=list[ResourceRead])
def list_resources(
    profile_id: int | None = None,
    resource_type: str | None = None,
    stage: int | None = None,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    query = db.query(LearningResource)
    if profile_id is not None:
        ensure_profile_access(db, profile_id, current_user)
        query = query.filter(LearningResource.profile_id == profile_id)
    if resource_type:
        query = query.filter(LearningResource.resource_type == resource_type)
    if stage is not None:
        query = query.filter(LearningResource.target_stage == stage)
    if current_user is not None and current_user.role == "student" and profile_id is None:
        visible_profiles = db.query(StudentProfile).filter(
            (StudentProfile.user_id == current_user.id) | (StudentProfile.user_id.is_(None))
        ).all()
        query = query.filter(LearningResource.profile_id.in_([item.id for item in visible_profiles] or [-1]))
    return query.all()


@router.get("/recommended", response_model=list[ResourceRead])
def list_recommended_resources(
    profile_id: int,
    stage: int | None = None,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    ensure_profile_access(db, profile_id, current_user)
    profile = db.query(StudentProfile).filter(StudentProfile.id == profile_id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found.")
    latest_path = (
        db.query(LearningPath).filter(LearningPath.profile_id == profile_id).order_by(LearningPath.id.desc()).first()
    )
    resources = db.query(LearningResource).filter(LearningResource.profile_id == profile_id).all()
    behaviors = (
        db.query(LearningBehavior)
        .filter(LearningBehavior.profile_id == profile_id)
        .order_by(LearningBehavior.created_at.asc())
        .all()
    )
    recommended = build_recommended_resources(profile, latest_path, resources, behaviors, stage=stage, limit=8)
    for resource in recommended:
        db.add(resource)
    db.commit()
    for resource in recommended:
        db.refresh(resource)
    return recommended


@router.post("/{resource_id}/recommendation-feedback", response_model=ResourceRecommendationFeedbackRead)
def create_recommendation_feedback(
    resource_id: int,
    payload: ResourceRecommendationFeedbackCreate,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    resource = db.query(LearningResource).filter(LearningResource.id == resource_id).first()
    if resource is None:
        raise HTTPException(status_code=404, detail="Resource not found.")
    if resource.profile_id != payload.profile_id:
        raise HTTPException(status_code=403, detail="Resource does not belong to this profile.")
    ensure_profile_access(db, payload.profile_id, current_user, allow_teacher=False)

    note_parts = [
        f"resource_id={resource.id}",
        f"resource_type={resource.resource_type}",
        f"strategy_recommendation_id={payload.recommendation_id or ''}",
    ]
    try:
        resource_meta = json.loads(resource.resource_meta_json or "{}")
        recommendation_meta = resource_meta.get("recommendation") if isinstance(resource_meta, dict) else {}
        if isinstance(recommendation_meta, dict):
            note_parts.append(f"strategy_version={recommendation_meta.get('strategy_version', '')}")
            note_parts.append(f"experiment_group={recommendation_meta.get('experiment_group', 'control')}")
    except json.JSONDecodeError:
        note_parts.append("experiment_group=control")
    if payload.note.strip():
        note_parts.append(payload.note.strip())
    behavior = LearningBehavior(
        profile_id=payload.profile_id,
        path_id=None,
        event_type=payload.feedback_type,
        stage=resource.target_stage,
        duration_minutes=resource.estimated_minutes if payload.feedback_type == "resource_complete" else 0,
        score=None,
        engagement_level="low" if payload.feedback_type in {"resource_skip", "resource_format_dislike"} else "medium",
        note="；".join(note_parts),
        trigger_adjustment=payload.feedback_type
        in {"resource_complete", "resource_too_hard", "resource_irrelevant", "resource_format_dislike"},
    )
    latest_path = (
        db.query(LearningPath)
        .filter(LearningPath.profile_id == payload.profile_id)
        .order_by(LearningPath.id.desc())
        .first()
    )
    if latest_path is not None:
        behavior.path_id = latest_path.id
    db.add(behavior)
    db.commit()
    db.refresh(behavior)
    record_recommendation_feedback(
        resource,
        behavior,
        RecommendationFeedback(
            resource_id=resource.id,
            feedback_type=payload.feedback_type,
            recommendation_id=payload.recommendation_id,
            note=payload.note,
        ),
    )
    db.add(resource)
    db.commit()
    return ResourceRecommendationFeedbackRead(
        ok=True,
        behavior_id=behavior.id,
        resource_id=resource.id,
        feedback_type=payload.feedback_type,
    )


@router.post("/generate-stream")
async def generate_resources_stream(payload: dict, db: Session = Depends(get_db)):
    profile_id = int(payload.get("profile_id", 0))
    if profile_id <= 0:
        raise HTTPException(status_code=400, detail="profile_id is required.")
    profile = db.query(StudentProfile).filter(StudentProfile.id == profile_id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found.")

    async def event_generator():
        yield "event: progress\ndata: " + json.dumps(
            {
                "stage": "validating",
                "progress_percent": 15,
                "subtask": "portrait_and_context_check",
                "message": "正在校验学员画像与上下文...",
            },
            ensure_ascii=False,
        ) + "\n\n"
        await asyncio.sleep(0.05)

        existing_path = (
            db.query(LearningPath).filter(LearningPath.profile_id == profile_id).order_by(LearningPath.id.desc()).first()
        )
        if existing_path is None:
            yield "event: progress\ndata: " + json.dumps(
                {
                    "stage": "planning",
                    "progress_percent": 35,
                    "subtask": "stage_path_planning",
                    "message": "未找到学习路径，正在创建阶段规划...",
                },
                ensure_ascii=False,
            ) + "\n\n"
            create_learning_path(db, profile)
            await asyncio.sleep(0.05)

        yield "event: progress\ndata: " + json.dumps(
            {
                "stage": "generating",
                "progress_percent": 70,
                "subtask": "resource_bundle_generation",
                "message": "正在生成讲解-练习-验证资源包...",
            },
            ensure_ascii=False,
        ) + "\n\n"
        resources = regenerate_learning_resources(db, profile, replace_existing=True)
        for index, resource in enumerate(resources, start=1):
            yield "event: resource\ndata: " + json.dumps(
                {
                    "index": index,
                    "total": len(resources),
                    "resource_id": resource.id,
                    "title": resource.title,
                    "resource_type": resource.resource_type,
                    "target_stage": resource.target_stage,
                    "review_status": resource.review_status,
                },
                ensure_ascii=False,
            ) + "\n\n"
            await asyncio.sleep(0)
        await asyncio.sleep(0.05)

        blocked_count = len([item for item in resources if item.review_status == "blocked_by_safety_output"])
        yield "event: progress\ndata: " + json.dumps(
            {
                "stage": "reviewing",
                "progress_percent": 92,
                "subtask": "safety_review_and_packaging",
                "message": "安全审查完成，正在打包输出...",
            },
            ensure_ascii=False,
        ) + "\n\n"
        await asyncio.sleep(0.05)
        yield "event: result\ndata: " + json.dumps(
            {
                "profile_id": profile_id,
                "generated_count": len(resources),
                "safety_blocked_count": blocked_count,
                "progress_percent": 100,
            },
            ensure_ascii=False,
        ) + "\n\n"
        yield "event: done\ndata: " + json.dumps({"ok": True}) + "\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.post("/enrich-documents", response_model=ResourceDocumentBatchResult)
def enrich_documents(
    profile_id: int = Query(..., ge=1),
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    ensure_profile_access(db, profile_id, current_user)
    profile = db.query(StudentProfile).filter(StudentProfile.id == profile_id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found.")
    result = enrich_profile_resource_documents(db, profile_id)
    return ResourceDocumentBatchResult(
        ok=bool(result.get("ok")),
        profile_id=profile_id,
        processed=int(result.get("processed", 0)),
        ready_count=int(result.get("ready_count", 0)),
    )


@router.get("/{resource_id}/download")
def download_resource(
    resource_id: int,
    file_format: str = Query("docx", alias="format"),
    db: Session = Depends(get_db),
):
    resource = db.query(LearningResource).filter(LearningResource.id == resource_id).first()
    if resource is None:
        raise HTTPException(status_code=404, detail="Resource not found.")

    path, filename, media_type = resolve_download_file(resource, file_format)
    if path is None:
        error_code = filename
        recoverable = {
            "document_not_found",
            "document_not_ready",
            "markdown_not_found",
            "markdown_not_ready",
            "ppt_not_found",
            "ppt_not_ready",
        }
        if error_code in recoverable:
            ensure_resource_export_files(db, resource)
            db.commit()
            db.refresh(resource)
            path, filename, media_type = resolve_download_file(resource, file_format)
        if path is None:
            error_code = filename
            status_map = {
                "document_not_ready": "Document file is not generated yet.",
                "document_not_found": "Document file is not generated yet.",
                "markdown_not_ready": "Markdown file is not generated yet.",
                "markdown_not_found": "Markdown file is not generated yet.",
                "ppt_not_ready": "PPT file is not generated yet.",
                "ppt_not_found": "PPT file is not generated yet.",
                "asset_not_ready": "Visual asset is not ready yet.",
                "unsupported_resource_type": "This resource type does not support Word export.",
                "unsupported_format": "Unsupported download format.",
            }
            raise HTTPException(status_code=404, detail=status_map.get(error_code, error_code))

    fallback_stem = f"resource_{resource_id}_{resource.resource_type}"
    return FileResponse(
        path=str(path),
        media_type=media_type,
        headers={"Content-Disposition": build_content_disposition(filename, fallback_stem)},
    )


@router.post("/{resource_id}/document", response_model=ResourceDocumentResult)
def generate_resource_document(resource_id: int, db: Session = Depends(get_db)):
    result = ensure_resource_export_files_by_id(db, resource_id)
    if result.get("error") == "resource_not_found":
        raise HTTPException(status_code=404, detail="Resource not found.")
    return ResourceDocumentResult(
        ok=bool(result.get("ok")),
        resource_id=int(result.get("resource_id", resource_id)),
        markdown_file_url=result.get("markdown_file_url") if isinstance(result.get("markdown_file_url"), str) else None,
        document_file_url=result.get("document_file_url") if isinstance(result.get("document_file_url"), str) else None,
        document_file_ready=bool(result.get("document_file_ready")),
        error=result.get("error") if isinstance(result.get("error"), str) else None,
    )


@router.post("/{resource_id}/ppt-file", response_model=PptFileResult)
def generate_resource_ppt(resource_id: int, db: Session = Depends(get_db)):
    if not is_ppt_generation_available():
        raise HTTPException(status_code=503, detail="PPT generation is not configured.")
    result = generate_ppt_for_resource_id(db, resource_id)
    if result.get("error") == "resource_not_found":
        raise HTTPException(status_code=404, detail="Resource not found.")
    if result.get("error") == "unsupported_resource_type":
        raise HTTPException(status_code=400, detail="Only ppt_outline resources support PPT file generation.")
    return PptFileResult(
        ok=bool(result.get("ok")),
        resource_id=int(result.get("resource_id", resource_id)),
        ppt_file_url=result.get("ppt_file_url") if isinstance(result.get("ppt_file_url"), str) else None,
        ppt_file_ready=bool(result.get("ppt_file_ready")),
        sid=result.get("sid") if isinstance(result.get("sid"), str) else None,
        total_pages=int(result["total_pages"]) if isinstance(result.get("total_pages"), int) else None,
        error=result.get("error") if isinstance(result.get("error"), str) else None,
    )


@router.post("/{resource_id}/review", response_model=ResourceRead)
def review_resource(
    resource_id: int,
    payload: ResourceReviewUpdate,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    require_role(current_user, {"teacher", "admin"})
    resource = db.query(LearningResource).filter(LearningResource.id == resource_id).first()
    if resource is None:
        raise HTTPException(status_code=404, detail="Resource not found.")

    resource.review_status = payload.status
    try:
        meta = json.loads(resource.resource_meta_json or "{}")
        if not isinstance(meta, dict):
            meta = {}
    except json.JSONDecodeError:
        meta = {}
    if payload.note.strip():
        meta["teacher_review_note"] = payload.note.strip()
    meta["teacher_review_at"] = datetime.utcnow().isoformat()
    resource.resource_meta_json = json.dumps(meta, ensure_ascii=False)
    db.add(resource)
    db.commit()
    db.refresh(resource)
    return resource


@router.post("/{resource_id}/video-draft", response_model=VideoDraftResult)
def generate_video_draft(resource_id: int, db: Session = Depends(get_db)):
    result = generate_video_draft_for_resource(db, resource_id, max_retries=3)
    if result.get("error") == "resource_not_found":
        raise HTTPException(status_code=404, detail="Resource not found.")
    if result.get("error") == "only_lesson_note_supported":
        raise HTTPException(status_code=400, detail="Only lesson_note resources support video draft generation.")
    return VideoDraftResult(
        ok=bool(result.get("ok")),
        resource_id=int(result.get("resource_id", resource_id)),
        json_url=result.get("json_url") if isinstance(result.get("json_url"), str) else None,
        markdown_url=result.get("markdown_url") if isinstance(result.get("markdown_url"), str) else None,
        model_used=result.get("model_used") if isinstance(result.get("model_used"), str) else None,
        retries_used=int(result.get("retries_used", 0)),
        error=result.get("error") if isinstance(result.get("error"), str) else None,
    )


@router.post("/{resource_id}/knowledge-diagram", response_model=KnowledgeDiagramResult)
def generate_knowledge_diagram(
    resource_id: int,
    payload: KnowledgeDiagramRequest | None = None,
    db: Session = Depends(get_db),
):
    requested_provider = payload.provider if payload else None
    force_tti = bool(payload.force_tti) if payload else False
    result = generate_knowledge_diagram_image(
        db,
        resource_id,
        max_retries=3,
        requested_provider=requested_provider,
        force_tti=force_tti,
    )
    if result.get("error") == "resource_not_found":
        raise HTTPException(status_code=404, detail="Resource not found.")
    if result.get("error") == "only_mindmap_supported":
        raise HTTPException(status_code=400, detail="Only mindmap resources support knowledge diagram generation.")
    return KnowledgeDiagramResult(
        ok=bool(result.get("ok")),
        resource_id=int(result.get("resource_id", resource_id)),
        asset_url=result.get("asset_url") if isinstance(result.get("asset_url"), str) else None,
        asset_kind=result.get("asset_kind") if isinstance(result.get("asset_kind"), str) else None,
        provider=result.get("provider") if isinstance(result.get("provider"), str) else None,
        model_used=result.get("model_used") if isinstance(result.get("model_used"), str) else None,
        diagram_engine=result.get("diagram_engine") if isinstance(result.get("diagram_engine"), str) else None,
        retries_used=int(result.get("retries_used", 0)),
        error=result.get("error") if isinstance(result.get("error"), str) else None,
    )


@router.post("/{resource_id}/diagram-stream")
async def generate_knowledge_diagram_stream(
    resource_id: int,
    payload: KnowledgeDiagramRequest | None = None,
    db: Session = Depends(get_db),
):
    requested_provider = payload.provider if payload else None
    force_tti = bool(payload.force_tti) if payload else False

    progress_queue: asyncio.Queue[dict | None] = asyncio.Queue()

    def on_progress(data: dict) -> None:
        progress_queue.put_nowait(data)

    class _ResultHolder:
        value: dict | None = None

    holder = _ResultHolder()

    async def event_generator():
        loop = asyncio.get_event_loop()

        def run_generation():
            try:
                result = generate_knowledge_diagram_with_progress(
                    db,
                    resource_id,
                    max_retries=3,
                    requested_provider=requested_provider,
                    force_tti=force_tti,
                    on_progress=on_progress,
                )
                holder.value = result
            except Exception as exc:
                holder.value = {"ok": False, "error": str(exc), "resource_id": resource_id}
            finally:
                progress_queue.put_nowait(None)

        yield "event: progress\ndata: " + json.dumps(
            {
                "stage": "start",
                "progress_percent": 5,
                "attempt": 0,
                "max_retries": 3,
                "engine": requested_provider or "auto",
                "message": "正在准备生成图解...",
            },
            ensure_ascii=False,
        ) + "\n\n"

        loop.run_in_executor(None, run_generation)

        while True:
            item = await progress_queue.get()
            if item is None:
                break
            yield "event: progress\ndata: " + json.dumps(item, ensure_ascii=False) + "\n\n"

        if holder.value is not None:
            result = holder.value
            if result.get("ok"):
                yield "event: result\ndata: " + json.dumps(
                    {
                        "ok": True,
                        "asset_url": result.get("asset_url"),
                        "asset_kind": result.get("asset_kind"),
                        "provider": result.get("provider"),
                        "retries_used": result.get("retries_used", 0),
                    },
                    ensure_ascii=False,
                ) + "\n\n"
            else:
                yield "event: error\ndata: " + json.dumps(
                    {"error": result.get("error", "unknown")},
                    ensure_ascii=False,
                ) + "\n\n"

        yield "event: done\ndata: " + json.dumps({"ok": True}) + "\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")
