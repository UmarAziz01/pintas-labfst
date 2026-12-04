import uuid
from collections.abc import AsyncGenerator

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import settings

engine: AsyncEngine = create_async_engine(
    settings.DATABASE_URL,
    pool_size=settings.DB_POOL_SIZE,
    max_overflow=settings.DB_MAX_OVERFLOW,
    echo=settings.DB_ECHO,
    pool_pre_ping=True,
)

async_session_maker = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def set_tenant_rls(session: AsyncSession, tenant_id: uuid.UUID | str) -> None:
    """Inject PostgreSQL session-local tenant_id for Row-Level Security (RLS) policies."""
    await session.execute(
        text("SELECT set_config('app.tenant_id', :tenant_id, true)"),
        {"tenant_id": str(tenant_id)},
    )


async def get_db_session(
    tenant_id: uuid.UUID | str | None = None,
) -> AsyncGenerator[AsyncSession, None]:
    """Yield an async database session, optionally binding PostgreSQL RLS tenant context."""
    async with async_session_maker() as session:
        try:
            if tenant_id is not None:
                await set_tenant_rls(session, tenant_id)
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


async def dispose_engine() -> None:
    """Dispose the async SQLAlchemy engine on application shutdown."""
    await engine.dispose()
