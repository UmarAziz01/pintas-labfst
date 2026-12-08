import asyncio
import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.api.v1.public_router import public_router
from app.api.v1.router import router as api_v1_router
from app.common.exceptions import AppException
from app.common.responses import error_response
from app.core.app_config import configure_logging, refresh_cors_origins, runtime_config
from app.core.config import settings
from app.core.cors import DynamicCORSMiddleware
from app.core.database import dispose_engine
from app.core.middleware import RequestContextMiddleware
from app.core.redis import close_redis, init_redis
from app.core.storage import storage_client

logger = logging.getLogger(__name__)

#: Interval refresh cache override konfigurasi (detik).
CONFIG_REFRESH_SECONDS = 30.0


async def _refresh_config_loop() -> None:
    """Muat ulang override konfigurasi secara berkala agar runtime ikut berubah."""
    while True:
        await asyncio.sleep(CONFIG_REFRESH_SECONDS)
        with suppress(Exception):
            await runtime_config.platform_overrides(refresh=True)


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

    # Override konfigurasi aplikasi dimuat sebelum server melayani request.
    with suppress(Exception):
        await runtime_config.platform_overrides(refresh=True)
    refresh_cors_origins()
    configure_logging()

    refresh_task = asyncio.create_task(_refresh_config_loop())
    try:
        yield
    finally:
        refresh_task.cancel()
        with suppress(asyncio.CancelledError):
            await refresh_task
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

    # CORS — daftar origin diambil dari runtime config agar override dari UI
    # langsung berlaku tanpa restart.
    application.add_middleware(
        DynamicCORSMiddleware,
        allow_origins=[],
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
