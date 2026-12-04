import json
from typing import Any

from redis.asyncio import Redis

from app.core.config import settings

_redis_client: Redis | None = None


async def init_redis() -> Redis:
    """Initialize global async Redis client."""
    global _redis_client
    if _redis_client is None:
        _redis_client = Redis.from_url(
            settings.REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
        )
    return _redis_client


async def close_redis() -> None:
    """Close global async Redis client."""
    global _redis_client
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None


def get_redis() -> Redis:
    """Return the active Redis client, initializing lazily if needed."""
    global _redis_client
    if _redis_client is None:
        _redis_client = Redis.from_url(
            settings.REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
        )
    return _redis_client


async def check_rate_limit(
    key: str,
    *,
    limit: int,
    window_seconds: int,
) -> tuple[bool, int]:
    """Fixed-window rate limiter returning (allowed, remaining_requests)."""
    client = get_redis()
    namespaced = f"ratelimit:{key}"
    current = await client.incr(namespaced)
    if current == 1:
        await client.expire(namespaced, window_seconds)
    remaining = max(0, limit - current)
    return current <= limit, remaining


async def get_cached_permissions(
    tenant_id: str,
    user_id: str,
    org_unit_id: str | None = None,
) -> list[str] | None:
    """Fetch cached effective permissions for a user in a tenant/org scope."""
    client = get_redis()
    cache_key = f"perms:{tenant_id}:{user_id}:{org_unit_id or 'root'}"
    raw = await client.get(cache_key)
    if raw is None:
        return None
    return json.loads(raw)


async def set_cached_permissions(
    tenant_id: str,
    user_id: str,
    permissions: list[str],
    *,
    org_unit_id: str | None = None,
    ttl_seconds: int = 300,
) -> None:
    """Store effective permissions in Redis cache."""
    client = get_redis()
    cache_key = f"perms:{tenant_id}:{user_id}:{org_unit_id or 'root'}"
    await client.set(cache_key, json.dumps(permissions), ex=ttl_seconds)


async def invalidate_cached_permissions(tenant_id: str, user_id: str) -> None:
    """Invalidate all cached permission scopes for a user within a tenant."""
    client = get_redis()
    pattern = f"perms:{tenant_id}:{user_id}:*"
    keys = [key async for key in client.scan_iter(match=pattern)]
    if keys:
        await client.delete(*keys)


async def set_pc_state(
    tenant_id: str,
    pc_id: str,
    state: dict[str, Any],
    *,
    ttl_seconds: int = 120,
) -> None:
    """Cache real-time PC workstation heartbeat state (Fase 2)."""
    client = get_redis()
    await client.set(f"pc_state:{tenant_id}:{pc_id}", json.dumps(state), ex=ttl_seconds)


async def get_pc_state(tenant_id: str, pc_id: str) -> dict[str, Any] | None:
    """Retrieve cached real-time PC workstation state (Fase 2)."""
    client = get_redis()
    raw = await client.get(f"pc_state:{tenant_id}:{pc_id}")
    return json.loads(raw) if raw is not None else None
