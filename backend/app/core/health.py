import asyncio
import smtplib
import time
from typing import Any

from sqlalchemy import text

from app.core.config import settings
from app.core.database import async_session_maker
from app.core.oidc import OIDCClient
from app.core.redis import get_redis
from app.core.storage import storage_client

_CHECK_TIMEOUT_SECONDS = 3.0


async def _check_db() -> dict[str, Any]:
    start = time.perf_counter()
    try:
        async with async_session_maker() as session:
            await asyncio.wait_for(
                session.execute(text("SELECT 1")),
                timeout=_CHECK_TIMEOUT_SECONDS,
            )
        return {
            "status": "healthy",
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
        }
    except Exception as exc:
        return {
            "status": "unhealthy",
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
            "error": str(exc),
        }


async def _check_redis() -> dict[str, Any]:
    start = time.perf_counter()
    try:
        client = get_redis()
        await asyncio.wait_for(client.ping(), timeout=_CHECK_TIMEOUT_SECONDS)
        return {
            "status": "healthy",
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
        }
    except Exception as exc:
        return {
            "status": "unhealthy",
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
            "error": str(exc),
        }


def _sync_check_minio() -> None:
    storage_client._client.head_bucket(Bucket=storage_client.bucket_name)
    storage_client._client.head_bucket(Bucket=storage_client.public_bucket_name)


async def _check_minio() -> dict[str, Any]:
    start = time.perf_counter()
    try:
        await asyncio.wait_for(
            asyncio.to_thread(_sync_check_minio),
            timeout=_CHECK_TIMEOUT_SECONDS,
        )
        return {
            "status": "healthy",
            "bucket": storage_client.bucket_name,
            "public_bucket": storage_client.public_bucket_name,
            "public_base_url": storage_client.public_base_url,
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
        }
    except Exception as exc:
        return {
            "status": "unhealthy",
            "bucket": storage_client.bucket_name,
            "public_bucket": storage_client.public_bucket_name,
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
            "error": str(exc),
        }


def _sync_check_smtp() -> None:
    with smtplib.SMTP(
        settings.SMTP_HOST,
        settings.SMTP_PORT,
        timeout=_CHECK_TIMEOUT_SECONDS,
    ) as server:
        server.ehlo()
        if settings.SMTP_TLS:
            server.starttls()
            server.ehlo()


async def _check_smtp() -> dict[str, Any]:
    if not settings.SMTP_HOST:
        return {"status": "unconfigured"}
    start = time.perf_counter()
    try:
        await asyncio.wait_for(
            asyncio.to_thread(_sync_check_smtp),
            timeout=_CHECK_TIMEOUT_SECONDS + 1.0,
        )
        return {
            "status": "healthy",
            "host": settings.SMTP_HOST,
            "port": settings.SMTP_PORT,
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
        }
    except Exception as exc:
        return {
            "status": "unhealthy",
            "host": settings.SMTP_HOST,
            "port": settings.SMTP_PORT,
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
            "error": str(exc),
        }


async def _check_sso() -> dict[str, Any]:
    if not settings.OIDC_ISSUER_URL:
        return {"status": "unconfigured"}
    start = time.perf_counter()
    try:
        oidc = OIDCClient()
        metadata = await asyncio.wait_for(
            oidc.discover(),
            timeout=_CHECK_TIMEOUT_SECONDS,
        )
        return {
            "status": "healthy",
            "provider": settings.OIDC_PROVIDER_NAME,
            "issuer": metadata.get("issuer", settings.OIDC_ISSUER_URL),
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
        }
    except Exception as exc:
        return {
            "status": "unhealthy",
            "provider": settings.OIDC_PROVIDER_NAME,
            "issuer": settings.OIDC_ISSUER_URL,
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
            "error": str(exc),
        }


async def run_health_checks() -> dict[str, Any]:
    """Run concurrent health checks for backend, DB, Redis, MinIO, SMTP, and SSO."""
    db_res, redis_res, minio_res, smtp_res, sso_res = await asyncio.gather(
        _check_db(),
        _check_redis(),
        _check_minio(),
        _check_smtp(),
        _check_sso(),
    )

    services = {
        "backend": {
            "status": "healthy",
            "app": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "environment": settings.APP_ENV,
        },
        "db": db_res,
        "redis": redis_res,
        "minio": minio_res,
        "smtp": smtp_res,
        "sso": sso_res,
    }

    all_healthy = all(
        svc["status"] in {"healthy", "unconfigured"} for svc in services.values()
    )
    return {
        "status": "healthy" if all_healthy else "degraded",
        "services": services,
    }
