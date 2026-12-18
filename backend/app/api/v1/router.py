from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.deps import CurrentUser, get_current_user
from app.common.responses import success_response
from app.modules.app_config.router import router as app_config_router
from app.modules.approvals.router import router as approvals_router
from app.modules.assets.router import router as assets_router
from app.modules.audit.router import router as audit_router
from app.modules.auth.router import router as auth_router
from app.modules.bookings.router import router as bookings_router
from app.modules.iam.router import router as iam_router
from app.modules.lettering.router import router as lettering_router
from app.modules.letters.router import router as letters_router
from app.modules.notifications.router import router as notifications_router
from app.modules.people.router import router as people_router
from app.modules.practicums.router import router as practicums_router
from app.modules.rooms.router import router as rooms_router
from app.modules.service_requests.router import router as service_requests_router
from app.modules.signatures.router import router as signatures_router
from app.modules.storage.router import router as storage_router
from app.modules.tenants.router import router as tenants_router
from app.modules.users.router import router as users_router

router = APIRouter()


@router.get("/auth/session-info", tags=["System"])
async def get_session_info(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> dict:
    """Return minimal authenticated principal info from the active JWT."""
    return success_response(
        data={
            "user_id": current_user.user_id,
            "tenant_id": current_user.tenant_id,
            "email": current_user.email,
            "is_platform_admin": current_user.is_platform_admin,
        },
        message="Authenticated session is valid.",
    )


router.include_router(auth_router, prefix="/auth", tags=["Auth"])
router.include_router(tenants_router, tags=["Tenants & Platform"])
router.include_router(iam_router, prefix="/iam", tags=["IAM"])
router.include_router(storage_router, prefix="/storage", tags=["Object Storage"])
router.include_router(rooms_router, tags=["Rooms"])
router.include_router(assets_router, prefix="/assets", tags=["Inventory"])
router.include_router(users_router, tags=["Members"])
router.include_router(lettering_router, prefix="/lettering", tags=["Letter Numbering"])
router.include_router(app_config_router, tags=["App Configuration"])
router.include_router(service_requests_router, tags=["Service Requests"])
router.include_router(notifications_router, prefix="/notifications", tags=["Notifications"])
router.include_router(letters_router, prefix="/letters", tags=["Letters"])
router.include_router(signatures_router, tags=["Signatures"])
router.include_router(people_router, prefix="/people", tags=["People"])
router.include_router(approvals_router, prefix="/approvals", tags=["Approvals"])
router.include_router(practicums_router, prefix="/practicums", tags=["Practicums"])
router.include_router(bookings_router, tags=["Bookings"])
router.include_router(audit_router, prefix="/audit-logs", tags=["Audit"])

# Remaining module routers will be mounted here as domain modules are implemented:
# router.include_router(org_units_router, prefix="/org-units", tags=["Org Units"])
# router.include_router(portal_router, prefix="/portal", tags=["Portal"])
# router.include_router(media_router, prefix="/media", tags=["Media"])  # superseded by /storage
# router.include_router(pc_control_router, prefix="/pc-control", tags=["PC Control"])
