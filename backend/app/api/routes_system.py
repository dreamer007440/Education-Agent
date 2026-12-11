from urllib import error, request
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.models import KnowledgeChunk, KnowledgeDocument, LearningResource
from app.schemas.diagram_model_config import DiagramModelConfigRead, DiagramModelConfigUpdate
from app.schemas.system_status import FixedEvalSummaryRead, ImageHealthRead, SystemStatusRead
from app.services.diagram_model_config_service import build_diagram_model_config_read, save_diagram_model_config
from app.services.fixed_eval_service import load_fixed_eval_summary
from app.services.llm_service import create_image_bytes, is_llm_available
from app.services.multimodal_asset_stats import compute_multimodal_metrics
from app.services.workflow_trace_service import count_workflow_trace_events, langfuse_is_configured

router = APIRouter()


@router.get("/status", response_model=SystemStatusRead)
def get_system_status(db: Session = Depends(get_db)):
    blocked_resource_count = (
        db.query(LearningResource)
        .filter(LearningResource.review_status.in_(["blocked_by_safety", "blocked_by_safety_output"]))
        .count()
    )
    resources = db.query(LearningResource).all()
    multimodal_asset_total, multimodal_asset_new_7d, ratio = compute_multimodal_metrics(resources)
    return SystemStatusRead(
        app_name=settings.app_name,
        app_env=settings.app_env,
        llm_enabled=settings.llm_enabled,
        llm_available=is_llm_available(),
        knowledge_document_count=db.query(KnowledgeDocument).count(),
        knowledge_chunk_count=db.query(KnowledgeChunk).count(),
        stream_enabled=True,
        workflow_checkpoint_enabled=True,
        workflow_trace_enabled=settings.workflow_trace_enabled,
        workflow_trace_count=count_workflow_trace_events(),
        langfuse_configured=langfuse_is_configured(),
        safety_blocked_resource_count=blocked_resource_count,
        multimodal_asset_total=multimodal_asset_total,
        multimodal_asset_new_7d=multimodal_asset_new_7d,
        multimodal_asset_type_ratio=ratio,
    )


@router.get("/image-health", response_model=ImageHealthRead)
def get_image_health(probe: bool = Query(default=True), _: Session = Depends(get_db)):
    endpoint = settings.image_generation_base_url.strip()
    missing_config: list[str] = []
    if not settings.image_generation_enabled:
        missing_config.append("IMAGE_GENERATION_ENABLED=true")
    if not settings.image_generation_app_id.strip():
        missing_config.append("IMAGE_GENERATION_APP_ID")
    if not settings.image_generation_api_key.strip():
        missing_config.append("IMAGE_GENERATION_API_KEY")
    if not settings.image_generation_api_secret.strip():
        missing_config.append("IMAGE_GENERATION_API_SECRET")
    if not endpoint:
        missing_config.append("IMAGE_GENERATION_BASE_URL")

    config_complete = len(missing_config) == 0

    network_reachable = False
    network_detail = "not_checked"
    tls_handshake_ok = False
    raw_exception: str | None = None
    if endpoint:
        parsed = urlparse(endpoint)
        host_url = f"{parsed.scheme}://{parsed.netloc}"
        req = request.Request(host_url, method="GET")
        try:
            with request.urlopen(req, timeout=8):
                network_reachable = True
                network_detail = "ok"
                tls_handshake_ok = True
        except error.HTTPError as exc:
            # 握手和域名可达，HTTP 状态可忽略
            network_reachable = True
            network_detail = f"http_{exc.code}"
            tls_handshake_ok = True
        except error.URLError as exc:
            reason = str(getattr(exc, "reason", exc))
            raw_exception = reason[:500]
            lower_reason = reason.lower()
            if "name or service not known" in lower_reason or "nodename nor servname provided" in lower_reason:
                network_detail = "dns_error"
            elif "ssl" in lower_reason or "tls" in lower_reason or "handshake" in lower_reason:
                network_detail = "tls_error"
            elif "timed out" in lower_reason:
                network_detail = "network_timeout"
            else:
                network_detail = "network_error"
        except TimeoutError:
            network_detail = "network_timeout"
            raw_exception = "timeout"

    probe_executed = False
    probe_ok = False
    probe_error: str | None = None
    if probe and config_complete:
        probe_executed = True
        probe_result = create_image_bytes("simple blue square icon", size="512x512")
        probe_ok = bool(probe_result.get("ok"))
        probe_error = None if probe_ok else str(probe_result.get("error") or "unknown_error")
        if probe_error and raw_exception is None:
            raw_exception = probe_error

    advice: list[str] = []
    if not config_complete:
        advice.append("请先补全图像服务鉴权配置（APP_ID / API_KEY / API_SECRET）。")
    if not network_reachable:
        advice.append("当前环境无法稳定访问讯飞图像网关，请切换网络或检查代理/证书。")
    if not tls_handshake_ok and network_detail == "tls_error":
        advice.append("TLS 握手失败，优先检查代理拦截、公司网关、证书链或切换网络。")
    if probe_executed and not probe_ok:
        advice.append("签名探测失败，请核对 APIKey/APISecret、服务器时间、以及文生图接口权限。")
    if probe_executed and probe_ok:
        advice.append("图像 API 探测通过，可用于资源中心与知识助理图解。")

    return ImageHealthRead(
        image_generation_enabled=settings.image_generation_enabled,
        config_complete=config_complete,
        missing_config=missing_config,
        endpoint=endpoint,
        network_reachable=network_reachable,
        network_detail=network_detail,
        tls_handshake_ok=tls_handshake_ok,
        raw_exception=raw_exception,
        probe_executed=probe_executed,
        probe_ok=probe_ok,
        probe_error=probe_error,
        advice=advice,
    )


@router.get("/diagram-models", response_model=DiagramModelConfigRead)
def get_diagram_model_config():
    return DiagramModelConfigRead(**build_diagram_model_config_read())


@router.put("/diagram-models", response_model=DiagramModelConfigRead)
def update_diagram_model_config(payload: DiagramModelConfigUpdate):
    saved = save_diagram_model_config(payload.model_dump())
    merged = build_diagram_model_config_read()
    merged.update(saved)
    return DiagramModelConfigRead(**merged)


@router.get("/fixed-eval", response_model=FixedEvalSummaryRead | None)
def get_fixed_eval_summary(db: Session = Depends(get_db)):
    payload = load_fixed_eval_summary()
    if payload is None:
        return None
    document_count = db.query(KnowledgeDocument).count()
    chunk_count = db.query(KnowledgeChunk).count()
    latest_document = db.query(KnowledgeDocument).order_by(desc(KnowledgeDocument.id)).first()
    latest_id = latest_document.id if latest_document else 0
    payload["knowledge_document_count"] = document_count
    payload["knowledge_chunk_count"] = chunk_count
    payload["knowledge_version"] = f"KB-{document_count}-{chunk_count}-{latest_id}"
    payload["import_batch"] = f"IMPORT-{latest_id}" if latest_id else None
    return FixedEvalSummaryRead(**payload)
