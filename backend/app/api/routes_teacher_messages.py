from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import TeacherMessage
from app.schemas.teacher_message import TeacherMessageCreate, TeacherMessageMarkRead, TeacherMessageRead

router = APIRouter()


@router.get("", response_model=list[TeacherMessageRead])
def list_teacher_messages(profile_id: int, unread_only: bool = False, db: Session = Depends(get_db)):
    query = db.query(TeacherMessage).filter(TeacherMessage.profile_id == profile_id)
    if unread_only:
        query = query.filter(TeacherMessage.read.is_(False))
    return query.order_by(TeacherMessage.created_at.desc()).limit(50).all()


@router.post("", response_model=TeacherMessageRead)
def create_teacher_message(payload: TeacherMessageCreate, db: Session = Depends(get_db)):
    message = TeacherMessage(
        profile_id=payload.profile_id,
        resource_id=payload.resource_id,
        message_type=payload.message_type,
        title=payload.title,
        content=payload.content,
        review_status=payload.review_status,
        read=False,
    )
    db.add(message)
    db.commit()
    db.refresh(message)
    return message


@router.post("/mark-read", response_model=dict)
def mark_teacher_messages_read(payload: TeacherMessageMarkRead, db: Session = Depends(get_db)):
    updated = (
        db.query(TeacherMessage)
        .filter(TeacherMessage.profile_id == payload.profile_id, TeacherMessage.read.is_(False))
        .update({TeacherMessage.read: True})
    )
    db.commit()
    return {"ok": True, "updated_count": updated}
