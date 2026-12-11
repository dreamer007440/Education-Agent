from __future__ import annotations

import base64
import hashlib
import hmac
import http.client
import json
import random
import re
import ssl
import time
from email.utils import formatdate
from collections.abc import Iterator
from typing import Any
from urllib import error, request
from urllib.parse import urlencode, urlparse

from app.core.config import settings


def _build_auth_headers() -> dict[str, str]:
    headers: dict[str, str] = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {settings.llm_api_key}",
    }
    raw = (settings.llm_extra_headers or "").strip()
    if raw:
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, dict):
                for key, value in parsed.items():
                    if isinstance(key, str) and value is not None:
                        headers[key] = str(value)
        except json.JSONDecodeError:
            pass
    return headers


def is_llm_available() -> bool:
    return bool(
        settings.llm_enabled
        and settings.llm_api_key.strip()
        and settings.llm_base_url.strip()
        and settings.llm_model.strip()
    )


def _with_zh_system_prompt(system_prompt: str) -> str:
    if "简体中文" in system_prompt or "中文输出" in system_prompt:
        return system_prompt
    return f"{system_prompt.rstrip()}\n\n你必须使用简体中文输出，不要输出英文句子（代码标识符与技术名词除外）。"


def chat_completion(system_prompt: str, user_prompt: str, temperature: float = 0.3) -> str | None:
    result = chat_completion_with_meta(system_prompt, user_prompt, temperature)
    return result.get("content")


def chat_completion_with_meta(
    system_prompt: str, user_prompt: str, temperature: float = 0.3
) -> dict[str, Any]:
    if not is_llm_available():
        return {
            "ok": False,
            "fallback": True,
            "content": None,
            "error": "llm_not_available",
            "raw": None,
        }

    endpoint = _build_endpoint("chat/completions")
    payload: dict[str, Any] = {
        "model": settings.llm_model,
        "messages": [
            {"role": "system", "content": _with_zh_system_prompt(system_prompt)},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": temperature,
    }
    if settings.llm_user.strip():
        payload["user"] = settings.llm_user.strip()
    if _is_xfyun_chat_endpoint(endpoint):
        payload["thinking"] = {"type": settings.llm_thinking_type}
        if settings.llm_web_search_enabled:
            payload["tools"] = [
                {
                    "type": "web_search",
                    "web_search": {
                        "enable": True,
                        "search_mode": settings.llm_web_search_mode,
                    },
                }
            ]

    req = request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers=_build_auth_headers(),
        method="POST",
    )

    try:
        with _urlopen(req, timeout=settings.llm_timeout_seconds) as response:
            raw_text = response.read().decode("utf-8", errors="ignore")
            data = json.loads(raw_text)
            if isinstance(data, dict) and int(data.get("code", 0) or 0) != 0:
                return {
                    "ok": False,
                    "fallback": True,
                    "content": None,
                    "error": f"xfyun_code_{data.get('code')}:{data.get('message') or 'unknown_error'}",
                    "raw": data,
                }
    except error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", errors="ignore")[:300]
        except Exception:  # noqa: BLE001
            body = ""
        return {
            "ok": False,
            "fallback": True,
            "content": None,
            "error": f"http_{exc.code}:{body or 'no_body'}",
            "raw": None,
        }
    except (error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        return {
            "ok": False,
            "fallback": True,
            "content": None,
            "error": f"request_failed_or_invalid_json:{type(exc).__name__}:{str(exc)[:240]}",
            "raw": None,
        }

    content = extract_message_content(data)
    if not content:
        return {
            "ok": False,
            "fallback": True,
            "content": None,
            "error": "empty_or_unrecognized_content",
            "raw": data,
        }

    return {
        "ok": True,
        "fallback": False,
        "content": content,
        "reasoning_content": extract_reasoning_content(data),
        "error": None,
        "requested_model": settings.llm_model,
        "response_model": data.get("model") if isinstance(data.get("model"), str) else None,
        "resolved_endpoint": endpoint,
        "raw": data,
    }


def iter_chat_completion_tokens(
    system_prompt: str, user_prompt: str, temperature: float = 0.3
) -> Iterator[str]:
    """按 OpenAI 兼容 SSE 协议逐块产出文本；不可用时返回空迭代器。"""
    if not is_llm_available():
        return

    endpoint = _build_endpoint("chat/completions")
    payload: dict[str, Any] = {
        "model": settings.llm_model,
        "messages": [
            {"role": "system", "content": _with_zh_system_prompt(system_prompt)},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": temperature,
        "stream": True,
    }
    if settings.llm_user.strip():
        payload["user"] = settings.llm_user.strip()
    if _is_xfyun_chat_endpoint(endpoint):
        payload["thinking"] = {"type": settings.llm_thinking_type}

    req = request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers=_build_auth_headers(),
        method="POST",
    )

    try:
        with _urlopen(req, timeout=settings.llm_timeout_seconds) as response:
            buffer = ""
            while True:
                raw_chunk = response.read(2048)
                if not raw_chunk:
                    break
                buffer += raw_chunk.decode("utf-8", errors="ignore")
                while "\n" in buffer:
                    line, buffer = buffer.split("\n", 1)
                    line = line.strip()
                    if not line.startswith("data:"):
                        continue
                    data_text = line[5:].strip()
                    if not data_text or data_text == "[DONE]":
                        continue
                    try:
                        data = json.loads(data_text)
                    except json.JSONDecodeError:
                        continue
                    if isinstance(data, dict) and int(data.get("code", 0) or 0) != 0:
                        return
                    token = _extract_stream_delta(data)
                    if token:
                        yield token
    except (error.HTTPError, error.URLError, TimeoutError, json.JSONDecodeError, OSError):
        return


def _extract_stream_delta(data: dict[str, Any]) -> str | None:
    choices = data.get("choices")
    if not isinstance(choices, list) or not choices:
        return None
    first_choice = choices[0]
    if not isinstance(first_choice, dict):
        return None
    delta = first_choice.get("delta")
    if isinstance(delta, dict):
        content = delta.get("content")
        if isinstance(content, str) and content:
            return content
    message = first_choice.get("message")
    if isinstance(message, dict):
        content = message.get("content")
        if isinstance(content, str) and content:
            return content
    return None


def extract_message_content(data: dict[str, Any]) -> str | None:
    choices = data.get("choices")
    if not choices:
        return None

    first_choice = choices[0]
    message = first_choice.get("message", {})
    content = message.get("content")

    if isinstance(content, str):
        return content.strip()

    if isinstance(content, list):
        text_parts: list[str] = []
        for item in content:
            if isinstance(item, dict) and item.get("type") == "text":
                text_parts.append(str(item.get("text", "")))
        return "\n".join(part for part in text_parts if part).strip() or None

    return None


def extract_reasoning_content(data: dict[str, Any]) -> str | None:
    choices = data.get("choices")
    if not choices:
        return None

    first_choice = choices[0]
    message = first_choice.get("message", {})
    reasoning_content = message.get("reasoning_content")
    if isinstance(reasoning_content, str):
        stripped = reasoning_content.strip()
        return stripped or None
    return None


def parse_json_response(content: str | None) -> dict[str, Any]:
    if not content:
        return {"ok": False, "data": None, "fallback": True, "error": "empty_content"}
    cleaned = _extract_json_payload(content)
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError:
        return {"ok": False, "data": None, "fallback": True, "error": "invalid_json"}
    return {"ok": True, "data": parsed, "fallback": False, "error": None}


def is_spark_tti_image_available() -> bool:
    return bool(
        getattr(settings, "image_generation_enabled", False)
        and settings.image_generation_app_id.strip()
        and settings.image_generation_api_key.strip()
        and settings.image_generation_api_secret.strip()
        and settings.image_generation_base_url.strip()
    )


def is_image_generation_available() -> bool:
    return is_spark_tti_image_available()


def is_hidream_image_available() -> bool:
    return bool(
        getattr(settings, "hidream_image_enabled", False)
        and settings.image_generation_app_id.strip()
        and settings.image_generation_api_key.strip()
        and settings.image_generation_api_secret.strip()
        and settings.hidream_create_url.strip()
        and settings.hidream_query_url.strip()
    )


def create_image_bytes(prompt: str, size: str = "1024x1024") -> dict[str, Any]:
    return create_spark_tti_image_bytes(prompt, size=size)


def create_spark_tti_image_bytes(prompt: str, size: str = "1024x1024") -> dict[str, Any]:
    if not is_spark_tti_image_available():
        return {"ok": False, "bytes": None, "error": "image_generation_not_available"}

    trimmed = prompt.strip()[:1000]
    if not trimmed:
        return {"ok": False, "bytes": None, "error": "empty_prompt"}

    endpoint = settings.image_generation_base_url.strip()
    width, height = _resolve_image_size(size)
    negative_prompt = settings.image_generation_negative_prompt.strip()
    prompt_text = trimmed
    # spark-api 文生图网关不支持 negative_prompts 字段，将约束并入正向提示词。
    if negative_prompt and not _xfyun_image_supports_advanced_params(endpoint):
        prompt_text = f"{trimmed}\n\n请避免：{negative_prompt[:240]}"

    chat_params: dict[str, Any] = {
        "domain": settings.image_generation_domain.strip() or "general",
        "width": width,
        "height": height,
    }
    if _xfyun_image_supports_advanced_params(endpoint):
        # 每次生成使用随机 seed，避免固定种子导致图像结果完全一致。
        generation_seed = random.randint(1, 2_147_483_647)
        chat_params.update(
            {
                "seed": generation_seed,
                "num_inference_steps": settings.image_generation_inference_steps,
                "guidance_scale": settings.image_generation_guidance_scale,
                "scheduler": settings.image_generation_scheduler.strip() or "DPM++ 2M Karras",
            }
        )

    payload: dict[str, Any] = {
        "header": {
            "app_id": settings.image_generation_app_id,
            "uid": settings.llm_user.strip() or "a3_learning_user",
        },
        "parameter": {"chat": chat_params},
        "payload": {
            "message": {
                "text": [
                    {
                        "role": "user",
                        "content": prompt_text[:1024],
                    }
                ]
            },
        },
    }
    if negative_prompt and _xfyun_image_supports_advanced_params(endpoint):
        payload["payload"]["negative_prompts"] = {"text": negative_prompt[:1024]}
    req = request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers=_build_xfyun_image_headers(endpoint),
        method="POST",
    )
    try:
        with _urlopen(req, timeout=max(settings.llm_timeout_seconds, 60)) as response:
            data = json.loads(response.read().decode("utf-8"))
    except error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", errors="ignore")[:240]
        except Exception:  # noqa: BLE001
            body = ""
        return {"ok": False, "bytes": None, "error": f"image_http_{exc.code}:{body or 'no_body'}"}
    except error.URLError as exc:
        return {"ok": False, "bytes": None, "error": f"image_request_failed:url_error:{str(exc)[:240]}"}
    except TimeoutError:
        return {"ok": False, "bytes": None, "error": "image_request_failed:timeout"}
    except json.JSONDecodeError:
        return {"ok": False, "bytes": None, "error": "image_request_failed:invalid_json"}

    header = data.get("header")
    if not isinstance(header, dict):
        return {"ok": False, "bytes": None, "error": "image_response_invalid"}
    raw_code = header.get("code", None)
    code: int | None = None
    try:
        if raw_code is not None:
            code = int(raw_code)
    except (TypeError, ValueError):
        code = None
    header_message = str(header.get("message") or "").strip()
    message_success = header_message.lower() == "success"

    payload_data = data.get("payload")
    choices = payload_data.get("choices") if isinstance(payload_data, dict) else None
    texts = choices.get("text") if isinstance(choices, dict) else None
    if not isinstance(texts, list) or not texts:
        # 无有效图片内容时再按 code/message 报错
        if code is not None and code != 0:
            return {"ok": False, "bytes": None, "error": f"image_code_{code}:{header_message or 'unknown_error'}"}
        return {"ok": False, "bytes": None, "error": f"image_response_invalid:{header_message or 'no_text_payload'}"}

    first = texts[0]
    b64 = first.get("content") if isinstance(first, dict) else None
    if isinstance(b64, str):
        try:
            raw = base64.b64decode(b64)
        except (ValueError, TypeError):
            return {"ok": False, "bytes": None, "error": "image_b64_decode_failed"}
        if raw:
            return {"ok": True, "bytes": raw, "error": None}

    # 部分网关可能不返回 code 字段，但 message=Success 且 text 存在；若没有可解码内容再判失败
    if code is not None and code != 0:
        return {"ok": False, "bytes": None, "error": f"image_code_{code}:{header_message or 'unknown_error'}"}
    if code is None and not message_success:
        return {"ok": False, "bytes": None, "error": f"image_code_unknown:{header_message or 'unknown_error'}"}
    return {"ok": False, "bytes": None, "error": "image_no_payload"}


def create_hidream_image_bytes(prompt: str, negative_prompt: str = "") -> dict[str, Any]:
    if not is_hidream_image_available():
        return {"ok": False, "bytes": None, "error": "hidream_not_available"}

    trimmed = prompt.strip()[:2000]
    if not trimmed:
        return {"ok": False, "bytes": None, "error": "empty_prompt"}

    inner = {
        "image": [],
        "prompt": trimmed,
        "aspect_ratio": settings.hidream_aspect_ratio.strip() or "1:1",
        "negative_prompt": (negative_prompt or settings.image_generation_negative_prompt).strip()[:2000],
        "img_count": 1,
        "resolution": settings.hidream_resolution.strip() or "2k",
    }
    encoded_text = base64.b64encode(json.dumps(inner, ensure_ascii=False).encode("utf-8")).decode("utf-8")
    create_payload = {
        "header": {
            "app_id": settings.image_generation_app_id,
            "status": 3,
            "channel": "default",
            "callback_url": "default",
        },
        "parameter": {
            "oig": {
                "result": {
                    "encoding": "utf8",
                    "compress": "raw",
                    "format": "json",
                }
            }
        },
        "payload": {
            "oig": {
                "encoding": "utf8",
                "compress": "raw",
                "format": "json",
                "status": 3,
                "text": encoded_text,
            }
        },
    }

    create_data, create_error = _post_xfyun_hidream_json(settings.hidream_create_url.strip(), create_payload)
    if create_error:
        return {"ok": False, "bytes": None, "error": create_error}

    create_header = create_data.get("header") if isinstance(create_data.get("header"), dict) else {}
    try:
        create_code = int(create_header.get("code", -1))
    except (TypeError, ValueError):
        create_code = -1
    if create_code != 0:
        return {
            "ok": False,
            "bytes": None,
            "error": f"hidream_code_{create_code}:{create_header.get('message', 'create_failed')}",
        }
    task_id = str(create_header.get("task_id") or "").strip()
    if not task_id:
        return {"ok": False, "bytes": None, "error": "hidream_missing_task_id"}

    query_url = settings.hidream_query_url.strip()
    last_query_error: str | None = None
    for _ in range(max(settings.hidream_poll_max_attempts, 1)):
        query_payload = {
            "header": {
                "app_id": settings.image_generation_app_id,
                "task_id": task_id,
            }
        }
        query_data, query_error = _post_xfyun_hidream_json(query_url, query_payload)
        if query_error:
            last_query_error = query_error
            time.sleep(max(settings.hidream_poll_interval_seconds, 0.5))
            continue

        query_header = query_data.get("header") if isinstance(query_data.get("header"), dict) else {}
        try:
            query_code = int(query_header.get("code", -1))
        except (TypeError, ValueError):
            query_code = -1
        if query_code != 0:
            return {
                "ok": False,
                "bytes": None,
                "error": f"hidream_code_{query_code}:{query_header.get('message', 'query_failed')}",
            }

        task_status = str(query_header.get("task_status") or "").strip()
        if task_status in {"1", "2"}:
            time.sleep(max(settings.hidream_poll_interval_seconds, 0.5))
            continue
        if task_status not in {"3", "4"}:
            time.sleep(max(settings.hidream_poll_interval_seconds, 0.5))
            continue

        result_payload = query_data.get("payload")
        result_block = result_payload.get("result") if isinstance(result_payload, dict) else None
        encoded_result = result_block.get("text") if isinstance(result_block, dict) else None
        if not isinstance(encoded_result, str) or not encoded_result.strip():
            last_query_error = "hidream_empty_result"
            time.sleep(max(settings.hidream_poll_interval_seconds, 0.5))
            continue

        image_bytes, parse_error = _decode_hidream_result_text(encoded_result)
        if image_bytes:
            return {"ok": True, "bytes": image_bytes, "error": None}
        last_query_error = parse_error or "hidream_decode_failed"
        time.sleep(max(settings.hidream_poll_interval_seconds, 0.5))

    return {"ok": False, "bytes": None, "error": last_query_error or "hidream_poll_timeout"}


def create_diagram_image_bytes(prompt: str, provider: str, size: str = "1024x1024") -> dict[str, Any]:
    if provider == "hidream":
        return create_hidream_image_bytes(prompt, settings.image_generation_negative_prompt)
    return create_spark_tti_image_bytes(prompt, size=size)


def _decode_hidream_result_text(encoded_result: str) -> tuple[bytes | None, str | None]:
    try:
        decoded_text = base64.b64decode(encoded_result).decode("utf-8", errors="ignore")
    except (ValueError, TypeError):
        decoded_text = encoded_result

    candidates: list[str] = [decoded_text]
    try:
        parsed = json.loads(decoded_text)
    except json.JSONDecodeError:
        parsed = None

    if isinstance(parsed, list):
        for item in parsed:
            if not isinstance(item, dict):
                continue
            for inner_key in ("image", "image_wm", "image_url", "url"):
                inner_value = item.get(inner_key)
                if isinstance(inner_value, str) and inner_value.strip():
                    candidates.append(inner_value.strip())

    if isinstance(parsed, dict):
        for key in ("image", "image_wm", "images", "data", "result"):
            value = parsed.get(key)
            if isinstance(value, list):
                for item in value:
                    if isinstance(item, str) and item.strip():
                        candidates.append(item.strip())
                    elif isinstance(item, dict):
                        for inner_key in ("url", "image", "image_wm", "image_url", "content", "base64"):
                            inner_value = item.get(inner_key)
                            if isinstance(inner_value, str) and inner_value.strip():
                                candidates.append(inner_value.strip())
            elif isinstance(value, str) and value.strip():
                candidates.append(value.strip())
        for key in ("url", "image_url", "image", "image_wm"):
            value = parsed.get(key)
            if isinstance(value, str) and value.strip():
                candidates.append(value.strip())

    for candidate in candidates:
        if candidate.startswith("http://") or candidate.startswith("https://"):
            try:
                with _urlopen(request.Request(candidate, method="GET"), timeout=max(settings.llm_timeout_seconds, 60)) as response:
                    raw = response.read()
                    if raw:
                        return raw, None
            except Exception as exc:  # noqa: BLE001
                return None, f"hidream_download_failed:{str(exc)[:200]}"
        try:
            raw = base64.b64decode(candidate)
            if raw:
                return raw, None
        except (ValueError, TypeError):
            continue
    return None, "hidream_result_unrecognized"


def create_embedding(text: str) -> dict[str, Any]:
    if not is_llm_available():
        return {"ok": False, "embedding": None, "error": "llm_not_available"}
    if not text.strip():
        return {"ok": False, "embedding": None, "error": "empty_text"}

    payload = {"model": settings.llm_embedding_model, "input": text}
    endpoint = _build_endpoint("embeddings")
    req = request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers=_build_auth_headers(),
        method="POST",
    )
    try:
        with _urlopen(req, timeout=settings.llm_timeout_seconds) as response:
            data = json.loads(response.read().decode("utf-8"))
    except error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", errors="ignore")[:240]
        except Exception:  # noqa: BLE001
            body = ""
        return {"ok": False, "embedding": None, "error": f"embedding_http_{exc.code}:{body or 'no_body'}"}
    except (error.URLError, TimeoutError, json.JSONDecodeError):
        return {"ok": False, "embedding": None, "error": "embedding_request_failed"}

    items = data.get("data")
    if not isinstance(items, list) or not items:
        return {"ok": False, "embedding": None, "error": "embedding_response_invalid"}
    embedding = items[0].get("embedding")
    if not isinstance(embedding, list):
        return {"ok": False, "embedding": None, "error": "embedding_missing"}
    return {"ok": True, "embedding": embedding, "error": None}


def _build_endpoint(path: str, force_v1: bool = False) -> str:
    base = settings.llm_base_url.rstrip("/")
    normalized = base
    if normalized.endswith("/chat/completions"):
        normalized = normalized[: -len("/chat/completions")]
    if force_v1:
        if normalized.endswith("/v2") or normalized.endswith("/x2"):
            normalized = normalized.rsplit("/", 1)[0]
        if not normalized.endswith("/v1"):
            normalized = f"{normalized}/v1"
    return f"{normalized}/{path.lstrip('/')}"


def _build_xfyun_hidream_signed_url(endpoint: str) -> str:
    """HiDream 私有接口鉴权：authorization 需 base64 后置于 URL 查询参数。"""
    parsed = urlparse(endpoint)
    host = parsed.netloc
    path = parsed.path or "/"
    date = formatdate(timeval=None, localtime=False, usegmt=True)
    signature_origin = f"host: {host}\ndate: {date}\nPOST {path} HTTP/1.1"
    digest = hmac.new(
        settings.image_generation_api_secret.encode("utf-8"),
        signature_origin.encode("utf-8"),
        hashlib.sha256,
    ).digest()
    signature = base64.b64encode(digest).decode("utf-8")
    authorization_origin = (
        f'api_key="{settings.image_generation_api_key}", algorithm="hmac-sha256", '
        f'headers="host date request-line", signature="{signature}"'
    )
    authorization = base64.b64encode(authorization_origin.encode("utf-8")).decode("utf-8")
    return f"{endpoint}?{urlencode({'host': host, 'date': date, 'authorization': authorization})}"


def _post_xfyun_hidream_json(endpoint: str, payload: dict[str, Any]) -> tuple[dict[str, Any] | None, str | None]:
    signed_url = _build_xfyun_hidream_signed_url(endpoint)
    req = request.Request(
        signed_url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json;charset=UTF-8"},
        method="POST",
    )
    try:
        with _urlopen(req, timeout=max(settings.llm_timeout_seconds, 90)) as response:
            data = json.loads(response.read().decode("utf-8"))
            return data, None
    except error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", errors="ignore")[:240]
        except Exception:  # noqa: BLE001
            body = ""
        return None, f"hidream_http_{exc.code}:{body or 'no_body'}"
    except (error.URLError, TimeoutError, ConnectionResetError, http.client.RemoteDisconnected) as exc:
        return None, f"hidream_request_failed:{str(exc)[:200]}"
    except json.JSONDecodeError:
        return None, "hidream_request_failed:invalid_json"
    except OSError as exc:
        return None, f"hidream_request_failed:{str(exc)[:200]}"


def _build_xfyun_image_headers(endpoint: str) -> dict[str, str]:
    parsed = urlparse(endpoint)
    host = parsed.netloc
    path = parsed.path or "/"
    date = formatdate(timeval=None, localtime=False, usegmt=True)
    signature_origin = f"host: {host}\ndate: {date}\nPOST {path} HTTP/1.1"
    digest = hmac.new(
        settings.image_generation_api_secret.encode("utf-8"),
        signature_origin.encode("utf-8"),
        hashlib.sha256,
    ).digest()
    signature = base64.b64encode(digest).decode("utf-8")
    authorization_origin = (
        f'api_key="{settings.image_generation_api_key}", algorithm="hmac-sha256", '
        f'headers="host date request-line", signature="{signature}"'
    )
    # 文生图 HTTP 鉴权使用 Authorization 明文签名串；不要再对整串做 base64 包装。
    authorization = authorization_origin
    return {
        "Content-Type": "application/json;charset=UTF-8",
        "Host": host,
        "Date": date,
        "Authorization": authorization,
    }


def default_image_size() -> str:
    return f"{settings.image_generation_width}x{settings.image_generation_height}"


def _xfyun_image_supports_advanced_params(endpoint: str) -> bool:
    """星辰 MaaS / Kolors 网关支持推理步长等参数；spark-api 开放平台网关仅支持基础字段。"""
    if settings.image_generation_advanced_params is not None:
        return bool(settings.image_generation_advanced_params)
    lower = endpoint.lower()
    return "maas-api" in lower or "xingchen-api" in lower


def _resolve_image_size(size: str) -> tuple[int, int]:
    if "x" in size.lower():
        width_part, height_part = size.lower().split("x", 1)
        try:
            return int(width_part), int(height_part)
        except ValueError:
            pass
    return settings.image_generation_width, settings.image_generation_height


def _is_xfyun_chat_endpoint(endpoint: str) -> bool:
    lower = endpoint.lower()
    return "spark-api-open.xf-yun.com" in lower and "/chat/completions" in lower


def _extract_json_payload(content: str) -> str:
    s = content.strip()
    if s.startswith("```"):
        lines = s.splitlines()
        if lines:
            lines = lines[1:]
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        s = "\n".join(lines).strip()
    if (s.startswith("{") and s.endswith("}")) or (s.startswith("[") and s.endswith("]")):
        return s

    obj_match = re.search(r"\{[\s\S]*\}", s)
    arr_match = re.search(r"\[[\s\S]*\]", s)
    candidates = [m.group(0) for m in [obj_match, arr_match] if m]
    if not candidates:
        return s
    return max(candidates, key=len)


def _urlopen(req: request.Request, timeout: int):
    if getattr(settings, "llm_ssl_verify", True):
        return request.urlopen(req, timeout=timeout)
    insecure_ctx = ssl._create_unverified_context()  # noqa: S323
    return request.urlopen(req, timeout=timeout, context=insecure_ctx)
