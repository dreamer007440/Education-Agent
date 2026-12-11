import hashlib
import secrets

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import UserAccount
from app.schemas.auth import AuthLoginRequest, AuthRegisterRequest, AuthResponse, ResetPasswordRequest, UserAccountRead

router = APIRouter()

_sessions: dict[str, int] = {}


def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


def build_token() -> str:
    return secrets.token_urlsafe(24)


def get_current_user(
    authorization: str | None = Header(default=None, alias="Authorization"),
    db: Session = Depends(get_db),
) -> UserAccount:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="未登录或登录已失效")

    token = authorization.replace("Bearer ", "", 1).strip()
    user_id = _sessions.get(token)
    if user_id is None:
        raise HTTPException(status_code=401, detail="登录凭证无效")

    user = db.query(UserAccount).filter(UserAccount.id == user_id).first()
    if user is None:
        raise HTTPException(status_code=401, detail="用户不存在")
    return user


@router.post("/register", response_model=AuthResponse)
def register(payload: AuthRegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(UserAccount).filter(UserAccount.username == payload.username).first()
    if existing is not None:
        raise HTTPException(status_code=400, detail="该账号已存在")

    user = UserAccount(
        username=payload.username.strip(),
        password_hash=hash_password(payload.password),
        display_name=payload.display_name.strip(),
        role=payload.role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = build_token()
    _sessions[token] = user.id
    return AuthResponse(token=token, user=user)


@router.post("/login", response_model=AuthResponse)
def login(payload: AuthLoginRequest, db: Session = Depends(get_db)):
    user = (
        db.query(UserAccount)
        .filter(UserAccount.username == payload.username.strip(), UserAccount.role == payload.role)
        .first()
    )
    if user is None or user.password_hash != hash_password(payload.password):
        raise HTTPException(status_code=401, detail="账号、密码或角色不正确")

    token = build_token()
    _sessions[token] = user.id
    return AuthResponse(token=token, user=user)


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    user = (
        db.query(UserAccount)
        .filter(UserAccount.username == payload.username.strip(), UserAccount.role == payload.role)
        .first()
    )
    if user is None:
        raise HTTPException(status_code=404, detail="未找到该账号，请检查用户名和角色是否正确")

    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"ok": True, "message": "密码重置成功，请使用新密码登录"}


def get_current_user_optional(
    authorization: str | None = Header(default=None, alias="Authorization"),
    db: Session = Depends(get_db),
) -> UserAccount | None:
    if not authorization or not authorization.startswith("Bearer "):
        return None

    token = authorization.replace("Bearer ", "", 1).strip()
    user_id = _sessions.get(token)
    if user_id is None:
        return None

    return db.query(UserAccount).filter(UserAccount.id == user_id).first()


@router.get("/me", response_model=UserAccountRead)
def me(current_user: UserAccount = Depends(get_current_user)):
    return current_user


@router.post("/logout")
def logout(
    authorization: str | None = Header(default=None, alias="Authorization"),
):
    if authorization and authorization.startswith("Bearer "):
        token = authorization.replace("Bearer ", "", 1).strip()
        _sessions.pop(token, None)
    return {"ok": True}
