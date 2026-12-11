from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.routes_auth import get_current_user_optional
from app.db.session import get_db
from app.models import UserAccount
from app.schemas.governance import GovernanceDashboardRead, RecommendationStrategyRead, RecommendationStrategyUpdate, RecommendationStrategyVersionRead
from app.services.access_control import require_role
from app.services.governance_service import (
    build_governance_dashboard,
    list_strategy_versions,
    load_strategy_config,
    rollback_strategy_version,
    load_ab_test_config,
    save_ab_test_config,
    save_strategy_config_with_history,
)

router = APIRouter()


@router.get("/dashboard", response_model=GovernanceDashboardRead)
def get_governance_dashboard(
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    require_role(current_user, {"admin", "teacher"})
    return build_governance_dashboard(db)


@router.get("/recommendation-strategy", response_model=RecommendationStrategyRead)
def get_recommendation_strategy(
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    require_role(current_user, {"admin", "teacher"})
    return load_strategy_config()


@router.put("/recommendation-strategy", response_model=RecommendationStrategyRead)
def update_recommendation_strategy(
    payload: RecommendationStrategyUpdate,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    require_role(current_user, {"admin"})
    return save_strategy_config_with_history(payload.model_dump(exclude_none=True), db)


@router.get("/recommendation-strategy/versions", response_model=list[RecommendationStrategyVersionRead])
def get_recommendation_strategy_versions(
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    require_role(current_user, {"admin", "teacher"})
    return list_strategy_versions(db)


@router.post("/recommendation-strategy/versions/{strategy_version}/rollback", response_model=RecommendationStrategyRead)
def rollback_recommendation_strategy(
    strategy_version: str,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    require_role(current_user, {"admin"})
    return rollback_strategy_version(db, strategy_version)


@router.get("/recommendation-ab-test")
def get_recommendation_ab_test(
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    require_role(current_user, {"admin", "teacher"})
    return load_ab_test_config()


@router.put("/recommendation-ab-test")
def update_recommendation_ab_test(
    payload: dict,
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    require_role(current_user, {"admin"})
    return save_ab_test_config(payload)
