import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.public_router import public_router
from app.api.v1.router import router as api_v1_router
from app.common.exceptions import AppException
from app.common.responses import error_response
from app.core.config import settings
from app.core.database import dispose_engine
from app.core.middleware import RequestContextMiddleware
from app.core.redis import close_redis, init_redis
from app.core.storage import storage_client

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    """Manage startup and shutdown lifecycle for Redis, PostgreSQL, and MinIO."""
    try:
        await init_redis()
    except Exception as exc:
        logger.warning("Redis initialization skipped or failed at startup: %s", exc)
    if settings.STORAGE_AUTO_PROVISION_BUCKETS:
        try:
            storage_client.ensure_bucket_exists()
            storage_client.ensure_bucket_exists(
                storage_client.public_bucket_name, is_public=True
            )
        except Exception as exc:
            logger.warning("Bucket provisioning skipped or failed at startup: %s", exc)
    yield
    await close_redis()
    await dispose_engine()


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    application = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        debug=settings.DEBUG,
        lifespan=lifespan,
        docs_url="/docs" if settings.DEBUG else None,
        redoc_url="/redoc" if settings.DEBUG else None,
    )

    # CORS
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Request ID, Tenant hints, and Audit context
    application.add_middleware(RequestContextMiddleware)

    # Global AppException handler
    @application.exception_handler(AppException)
    async def app_exception_handler(_: Request, exc: AppException) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=error_response(
                message=exc.message,
                error_code=exc.error_code,
                details=exc.details,
            ),
        )

    # Mount routers
    application.include_router(public_router, prefix=settings.API_V1_PREFIX)
    application.include_router(api_v1_router, prefix=settings.API_V1_PREFIX)

    return application


app = create_app()
