from fastapi import APIRouter

from app.api import (
    routes_auth,
    routes_agents,
    routes_courses,
    routes_evaluation,
    routes_assessments,
    routes_authorizations,
    routes_governance,
    routes_interventions,
    routes_knowledge,
    routes_learning_behaviors,
    routes_learning_paths,
    routes_profile_ai,
    routes_profiles,
    routes_resources,
    routes_system,
    routes_teacher_messages,
)

router = APIRouter()
router.include_router(routes_auth.router, prefix="/api/auth", tags=["auth"])
router.include_router(routes_courses.router, prefix="/api/courses", tags=["courses"])
router.include_router(routes_knowledge.router, prefix="/api/knowledge", tags=["knowledge"])
router.include_router(routes_agents.router, prefix="/api/agents", tags=["agents"])
router.include_router(routes_assessments.router, prefix="/api/assessments", tags=["assessments"])
router.include_router(routes_authorizations.router, prefix="/api/authorizations", tags=["authorizations"])
router.include_router(routes_evaluation.router, prefix="/api/evaluation", tags=["evaluation"])
router.include_router(routes_governance.router, prefix="/api/governance", tags=["governance"])
router.include_router(routes_interventions.router, prefix="/api/interventions", tags=["interventions"])
router.include_router(routes_profile_ai.router, prefix="/api/profile-ai", tags=["profile-ai"])
router.include_router(routes_profiles.router, prefix="/api/profiles", tags=["profiles"])
router.include_router(routes_resources.router, prefix="/api/resources", tags=["resources"])
router.include_router(routes_learning_paths.router, prefix="/api/learning-paths", tags=["learning-paths"])
router.include_router(routes_learning_behaviors.router, prefix="/api/learning-behaviors", tags=["learning-behaviors"])
router.include_router(routes_system.router, prefix="/api/system", tags=["system"])
router.include_router(routes_teacher_messages.router, prefix="/api/teacher-messages", tags=["teacher-messages"])


@router.get("/api/health")
def health_check():
    return {"status": "ok", "service": "a3-personalized-learning-api"}
