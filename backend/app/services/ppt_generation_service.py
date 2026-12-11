from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import ssl
import time
import uuid
from pathlib import Path
from typing import Any
from urllib import error, request

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import LearningResource
from app.services.generation_service import GENERATED_ASSET_DIR
from app.services.resource_document_service import _load_meta, _save_meta

PPT_OUTLINE_TYPE = "ppt_outline"


def _ppt_app_id() -> str:
    return (settings.ppt_generation_app_id or settings.image_generation_app_id or "").strip()


def _ppt_secret() -> str:
    return (settings.ppt_generation_api_secret or settings.image_generation_api_secret or "").strip()


def is_ppt_generation_available() -> bool:
    if not settings.ppt_generation_enabled:
        return False
    return bool(_ppt_app_id() and _ppt_secret())


def build_ppt_signature(app_id: str, secret: str, timestamp: int) -> str:
    auth = hashlib.md5(f"{app_id}{timestamp}".encode("utf-8")).hexdigest()
    digest = hmac.new(secret.encode("utf-8"), auth.encode("utf-8"), hashlib.sha1).digest()
    return base64.b64encode(digest).decode("ascii")


def _auth_headers() -> dict[str, str]:
    app_id = _ppt_app_id()
    secret = _ppt_secret()
    timestamp = int(time.time())
    signature = build_ppt_signature(app_id, secret, timestamp)
    return {
        "appId": app_id,
        "timestamp": str(timestamp),
        "signature": signature,
    }


def _urlopen(req: request.Request, timeout: int):
    if settings.llm_ssl_verify:
        return request.urlopen(req, timeout=timeout)
    insecure_ctx = ssl._create_unverified_context()
    return request.urlopen(req, timeout=timeout, context=insecure_ctx)


def _request_json(path: str, body: dict[str, Any] | None = None, timeout: int = 90) -> dict[str, Any]:
    base = settings.ppt_generation_base_url.rstrip("/")
    payload = json.dumps(body or {}, ensure_ascii=False).encode("utf-8")
    headers = _auth_headers()
    headers["Content-Type"] = "application/json"
    req = request.Request(f"{base}{path}", data=payload, headers=headers, method="POST")
    try:
        with _urlopen(req, timeout=timeout) as response:
            raw = response.read().decode("utf-8")
    except error.HTTPError as exc:
        body_text = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"ppt_http_{exc.code}:{body_text or 'no_body'}") from exc
    except (error.URLError, TimeoutError, ConnectionResetError) as exc:
        raise RuntimeError(f"ppt_network:{exc}") from exc

    parsed = json.loads(raw)
    if not isinstance(parsed, dict):
        raise RuntimeError("ppt_invalid_response")
    if not parsed.get("flag") or parsed.get("code") not in (0, None):
        raise RuntimeError(f"ppt_api_{parsed.get('code')}:{parsed.get('desc') or 'unknown'}")
    data = parsed.get("data")
    return data if isinstance(data, dict) else {}


def _request_multipart(path: str, fields: dict[str, str], timeout: int = 120) -> dict[str, Any]:
    base = settings.ppt_generation_base_url.rstrip("/")
    boundary = f"----PptBoundary{uuid.uuid4().hex}"
    chunks: list[str] = []
    for key, value in fields.items():
        chunks.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{key}\"\r\n\r\n{value}\r\n")
    body = "".join(chunks) + f"--{boundary}--\r\n"
    headers = _auth_headers()
    headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
    req = request.Request(
        f"{base}{path}",
        data=body.encode("utf-8"),
        headers=headers,
        method="POST",
    )
    try:
        with _urlopen(req, timeout=timeout) as response:
            raw = response.read().decode("utf-8")
    except error.HTTPError as exc:
        body_text = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"ppt_http_{exc.code}:{body_text or 'no_body'}") from exc
    except (error.URLError, TimeoutError, ConnectionResetError) as exc:
        raise RuntimeError(f"ppt_network:{exc}") from exc

    parsed = json.loads(raw)
    if not isinstance(parsed, dict):
        raise RuntimeError("ppt_invalid_response")
    if not parsed.get("flag") or parsed.get("code") not in (0, None):
        raise RuntimeError(f"ppt_api_{parsed.get('code')}:{parsed.get('desc') or 'unknown'}")
    data = parsed.get("data")
    return data if isinstance(data, dict) else {}


def _request_get(path: str, timeout: int = 30) -> dict[str, Any]:
    base = settings.ppt_generation_base_url.rstrip("/")
    headers = _auth_headers()
    req = request.Request(f"{base}{path}", headers=headers, method="GET")
    try:
        with _urlopen(req, timeout=timeout) as response:
            raw = response.read().decode("utf-8")
    except error.HTTPError as exc:
        body_text = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"ppt_http_{exc.code}:{body_text or 'no_body'}") from exc
    except (error.URLError, TimeoutError, ConnectionResetError) as exc:
        raise RuntimeError(f"ppt_network:{exc}") from exc

    parsed = json.loads(raw)
    if not isinstance(parsed, dict):
        raise RuntimeError("ppt_invalid_response")
    if not parsed.get("flag") or parsed.get("code") not in (0, None):
        raise RuntimeError(f"ppt_api_{parsed.get('code')}:{parsed.get('desc') or 'unknown'}")
    data = parsed.get("data")
    return data if isinstance(data, dict) else {}


def parse_markdown_outline(content: str, title: str, summary: str) -> dict[str, Any]:
    outline_title = title.strip() or "个性化学习答辩 PPT"
    outline_subtitle = summary.strip()[:200]
    chapters: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None

    for raw_line in content.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith("# ") and not line.startswith("## "):
            outline_title = line[2:].strip() or outline_title
            continue
        if line.startswith("## "):
            if current:
                chapters.append(current)
            chapter_title = re.sub(r"^\d+[\.\)、]\s*", "", line[3:]).strip() or line[3:].strip()
            current = {"chapterTitle": chapter_title[:120], "chapterContents": []}
            continue
        if current and (line.startswith("- ") or line.startswith("* ")):
            item = line[2:].strip()
            if item:
                current["chapterContents"].append({"chapterTitle": item[:120]})
            continue
        if current and re.match(r"^\d+\.\s+", line):
            item = re.sub(r"^\d+\.\s+", "", line).strip()
            if item:
                current["chapterContents"].append({"chapterTitle": item[:120]})

    if current:
        chapters.append(current)

    for chapter in chapters:
        if not chapter.get("chapterContents"):
            chapter["chapterContents"] = None

    if not chapters:
        bullets = [
            line.strip("- *").strip()
            for line in content.splitlines()
            if line.strip().startswith(("- ", "* "))
        ]
        bullets = [item[:120] for item in bullets if item][:12]
        chapters = [
            {
                "chapterTitle": "核心内容",
                "chapterContents": [{"chapterTitle": item} for item in bullets] or None,
            }
        ]

    return {
        "title": outline_title[:100],
        "subTitle": outline_subtitle[:200],
        "chapters": chapters[:20],
    }


def build_ppt_query(resource: LearningResource) -> str:
    parts = [
        "请基于以下个性化学习答辩 PPT 大纲生成完整演示文稿。",
        f"标题：{resource.title}",
        f"摘要：{resource.summary}",
        resource.content.strip(),
    ]
    query = "\n\n".join(part for part in parts if part.strip())
    return query[:12000]


def _create_ppt_task(resource: LearningResource) -> str:
    query = build_ppt_query(resource)
    outline = parse_markdown_outline(resource.content, resource.title, resource.summary)
    template_id = settings.ppt_generation_template_id.strip()
    payload: dict[str, Any] = {
        "query": query,
        "outline": outline,
        "language": settings.ppt_generation_language,
        "author": settings.ppt_generation_author,
        "isCardNote": settings.ppt_generation_card_note,
        "search": settings.ppt_generation_search,
        "isFigure": settings.ppt_generation_figure,
    }
    if template_id:
        payload["templateId"] = template_id
    if settings.ppt_generation_figure and settings.ppt_generation_ai_image:
        payload["aiImage"] = settings.ppt_generation_ai_image

    try:
        data = _request_json("/api/ppt/v2/createPptByOutline", payload, timeout=120)
        sid = str(data.get("sid") or "").strip()
        if sid:
            return sid
    except RuntimeError:
        pass

    fields = {
        "query": query,
        "language": settings.ppt_generation_language,
        "author": settings.ppt_generation_author,
        "isCardNote": "true" if settings.ppt_generation_card_note else "false",
        "search": "true" if settings.ppt_generation_search else "false",
        "isFigure": "true" if settings.ppt_generation_figure else "false",
    }
    if template_id:
        fields["templateId"] = template_id
    if settings.ppt_generation_figure and settings.ppt_generation_ai_image:
        fields["aiImage"] = settings.ppt_generation_ai_image

    data = _request_multipart("/api/ppt/v2/create", fields, timeout=120)
    sid = str(data.get("sid") or "").strip()
    if not sid:
        raise RuntimeError("ppt_missing_sid")
    return sid


def _poll_ppt_progress(sid: str) -> dict[str, Any]:
    interval = max(settings.ppt_generation_poll_interval_seconds, 3.0)
    for _ in range(max(settings.ppt_generation_poll_max_attempts, 1)):
        data = _request_get(f"/api/ppt/v2/progress?sid={sid}", timeout=30)
        status = str(data.get("pptStatus") or "").lower()
        if status == "done":
            ppt_url = str(data.get("pptUrl") or "").strip()
            if not ppt_url:
                raise RuntimeError("ppt_missing_download_url")
            return data
        if status == "build_failed":
            raise RuntimeError(f"ppt_build_failed:{data.get('errMsg') or 'unknown'}")
        time.sleep(interval)
    raise RuntimeError("ppt_progress_timeout")


def _download_ppt_file(url: str, output_path: Path) -> None:
    req = request.Request(url, method="GET")
    try:
        with _urlopen(req, timeout=max(settings.llm_timeout_seconds, 120)) as response:
            output_path.parent.mkdir(parents=True, exist_ok=True)
            output_path.write_bytes(response.read())
    except error.HTTPError as exc:
        body_text = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"ppt_download_http_{exc.code}:{body_text or 'no_body'}") from exc
    except (error.URLError, TimeoutError, ConnectionResetError) as exc:
        raise RuntimeError(f"ppt_download_network:{exc}") from exc


def _ppt_local_name(resource: LearningResource) -> str:
    return f"resource_{resource.id}_{resource.resource_type}.pptx"


def generate_ppt_for_resource(db: Session, resource: LearningResource) -> dict[str, Any]:
    if resource.resource_type != PPT_OUTLINE_TYPE:
        return {"ok": False, "error": "unsupported_resource_type", "resource_id": resource.id}
    if not is_ppt_generation_available():
        return {"ok": False, "error": "ppt_generation_not_available", "resource_id": resource.id}

    meta = _load_meta(resource)
    meta["ppt_generation_status"] = "generating"
    meta["ppt_generation_error"] = None
    _save_meta(resource, meta)
    db.add(resource)
    db.commit()

    try:
        sid = _create_ppt_task(resource)
        progress = _poll_ppt_progress(sid)
        ppt_url = str(progress.get("pptUrl") or "").strip()
        output_path = GENERATED_ASSET_DIR / _ppt_local_name(resource)
        _download_ppt_file(ppt_url, output_path)

        meta = _load_meta(resource)
        meta["ppt_file_url"] = f"/assets/generated/{output_path.name}"
        meta["ppt_file_ready"] = True
        meta["ppt_generation_status"] = "ready"
        meta["ppt_generation_sid"] = sid
        meta["ppt_generation_error"] = None
        meta["ppt_total_pages"] = progress.get("totalPages")
        meta["ppt_generation_engine"] = "xfyun_ppt_v2"
        _save_meta(resource, meta)
        db.add(resource)
        db.commit()
        db.refresh(resource)
        return {
            "ok": True,
            "resource_id": resource.id,
            "ppt_file_url": meta["ppt_file_url"],
            "ppt_file_ready": True,
            "sid": sid,
            "total_pages": progress.get("totalPages"),
        }
    except Exception as exc:  # pragma: no cover - surfaced to API caller
        meta = _load_meta(resource)
        meta["ppt_file_ready"] = False
        meta["ppt_generation_status"] = "failed"
        meta["ppt_generation_error"] = str(exc)
        _save_meta(resource, meta)
        db.add(resource)
        db.commit()
        return {
            "ok": False,
            "resource_id": resource.id,
            "ppt_file_ready": False,
            "error": str(exc),
        }


def generate_ppt_for_resource_id(db: Session, resource_id: int) -> dict[str, Any]:
    resource = db.query(LearningResource).filter(LearningResource.id == resource_id).first()
    if resource is None:
        return {"ok": False, "error": "resource_not_found", "resource_id": resource_id}
    return generate_ppt_for_resource(db, resource)
