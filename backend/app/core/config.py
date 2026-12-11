from typing import List
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]
DEFAULT_DB_PATH = BASE_DIR / "a3_learning.db"
RAW_DATA_DIR = BASE_DIR.parent / "data" / "raw"
DEFAULT_DATA_STRUCTURES_DIR = RAW_DATA_DIR / "data_structures"


class Settings(BaseSettings):
    app_name: str = "A3 个性化学习 API"
    app_env: str = "development"
    database_url: str = f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"
    cors_origins: List[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    llm_enabled: bool = False
    llm_api_key: str = ""
    llm_base_url: str = ""
    llm_model: str = "spark-x"
    llm_user: str = "a3_learning_user"
    llm_thinking_type: str = "enabled"
    llm_web_search_enabled: bool = False
    llm_web_search_mode: str = "normal"
    # 可选：透传给 LLM 网关的额外请求头（JSON 字符串），例如 {"lora_id":"xxx"}
    llm_extra_headers: str = ""
    llm_embedding_model: str = "text-embedding-3-small"
    # 真实多模态：调用 OpenAI 兼容的 /v1/images/generations（需在 .env 开启并配置密钥与网关）
    image_generation_enabled: bool = False
    image_generation_app_id: str = ""
    image_generation_api_key: str = ""
    image_generation_api_secret: str = ""
    image_generation_base_url: str = "https://spark-api.cn-huabei-1.xf-yun.com/v2.1/tti"
    image_generation_width: int = 1024
    image_generation_height: int = 1024
    image_generation_domain: str = "general"
    image_generation_seed: int = 42
    image_generation_inference_steps: int = 35
    image_generation_guidance_scale: float = 8.0
    image_generation_scheduler: str = "DPM++ 2M Karras"
    image_generation_negative_prompt: str = (
        "模糊, 低质量, 水印, 乱码文字, 照片写实, 3D渲染, 杂乱背景, 扭曲变形, "
        "blurry, low quality, watermark, messy text, photorealistic"
    )
    # None=按网关地址自动判断；True/False 可强制开关高级参数（seed/steps/guidance/negative_prompts）
    image_generation_advanced_params: bool | None = None
    # HiDream 异步文生图（需在控制台开通 HiDream 能力）
    hidream_image_enabled: bool = False
    hidream_create_url: str = "https://cn-huadong-1.xf-yun.com/v1/private/s3fd61810/create"
    hidream_query_url: str = "https://cn-huadong-1.xf-yun.com/v1/private/s3fd61810/query"
    hidream_aspect_ratio: str = "1:1"
    hidream_resolution: str = "2k"
    hidream_poll_interval_seconds: float = 3.0
    hidream_poll_max_attempts: int = 45
    llm_image_model: str = "xfyun-tti"
    llm_timeout_seconds: int = 30
    llm_ssl_verify: bool = True
    # 讯飞智能 PPT 生成 v2（zwapi.xfyun.cn，见 https://www.xfyun.cn/doc/spark/PPTv2.html）
    ppt_generation_enabled: bool = True
    ppt_generation_base_url: str = "https://zwapi.xfyun.cn"
    ppt_generation_app_id: str = ""
    ppt_generation_api_secret: str = ""
    ppt_generation_template_id: str = ""
    ppt_generation_author: str = "智学多体"
    ppt_generation_language: str = "cn"
    ppt_generation_card_note: bool = False
    ppt_generation_search: bool = False
    ppt_generation_figure: bool = False
    ppt_generation_ai_image: str = "normal"
    ppt_generation_poll_interval_seconds: float = 3.5
    ppt_generation_poll_max_attempts: int = 120
    raw_data_dir: str = str(RAW_DATA_DIR)
    data_structures_dir: str = str(DEFAULT_DATA_STRUCTURES_DIR)
    workflow_trace_enabled: bool = True
    langfuse_enabled: bool = False
    langfuse_base_url: str = "https://cloud.langfuse.com"
    langfuse_public_key: str = ""
    langfuse_secret_key: str = ""
    # 单端口演示：由后端托管 frontend/dist，访问 http://host:port 即可
    serve_frontend: bool = False
    frontend_dist_dir: str = str(BASE_DIR.parent / "frontend" / "dist")
    # 演示包模式：跳过启动时的路径/资源归并，避免覆盖打包时带入的历史数据
    skip_startup_maintenance: bool = False

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    @field_validator("frontend_dist_dir", mode="before")
    @classmethod
    def resolve_frontend_dist_dir(cls, value: str):
        path = Path(value)
        if not path.is_absolute():
            path = (BASE_DIR / path).resolve()
        return str(path)

    @field_validator("cors_origins", mode="before")
    @classmethod
    def split_cors_origins(cls, value: str | List[str]):
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @field_validator("llm_thinking_type")
    @classmethod
    def validate_thinking_type(cls, value: str):
        normalized = value.strip().lower()
        if normalized not in {"enabled", "disabled", "auto"}:
            raise ValueError("LLM_THINKING_TYPE must be one of: enabled, disabled, auto")
        return normalized

    @field_validator("llm_web_search_mode")
    @classmethod
    def validate_web_search_mode(cls, value: str):
        normalized = value.strip().lower()
        if normalized not in {"normal", "deep"}:
            raise ValueError("LLM_WEB_SEARCH_MODE must be one of: normal, deep")
        return normalized

    @field_validator("image_generation_width", "image_generation_height")
    @classmethod
    def validate_image_dimension(cls, value: int):
        if value <= 0:
            raise ValueError("Image dimensions must be positive integers")
        return value

    @field_validator("image_generation_advanced_params", mode="before")
    @classmethod
    def normalize_advanced_params_flag(cls, value: str | bool | None):
        if value is None or value == "":
            return None
        if isinstance(value, bool):
            return value
        normalized = str(value).strip().lower()
        if normalized in {"1", "true", "yes", "on"}:
            return True
        if normalized in {"0", "false", "no", "off"}:
            return False
        return None

    @field_validator("image_generation_inference_steps")
    @classmethod
    def validate_inference_steps(cls, value: int):
        if not 0 <= value <= 50:
            raise ValueError("IMAGE_GENERATION_INFERENCE_STEPS must be between 0 and 50")
        return value

    @field_validator("image_generation_guidance_scale")
    @classmethod
    def validate_guidance_scale(cls, value: float):
        if not 0.0 <= value <= 20.0:
            raise ValueError("IMAGE_GENERATION_GUIDANCE_SCALE must be between 0.0 and 20.0")
        return value


settings = Settings()
