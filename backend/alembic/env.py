import asyncio
from logging.config import fileConfig

import app.modules.app_config.models  # noqa: F401
import app.modules.approvals.models  # noqa: F401
import app.modules.assets.models  # noqa: F401
import app.modules.auth.models  # noqa: F401
import app.modules.bookings.models  # noqa: F401
import app.modules.iam.models  # noqa: F401
import app.modules.lettering.models  # noqa: F401
import app.modules.letters.models  # noqa: F401
import app.modules.notifications.models  # noqa: F401
import app.modules.org_units.models  # noqa: F401
import app.modules.practicums.models  # noqa: F401
import app.modules.rooms.models  # noqa: F401
import app.modules.service_requests.models  # noqa: F401
import app.modules.storage.models  # noqa: F401
import app.modules.tenants.models  # noqa: F401
import app.modules.users.models  # noqa: F401
from alembic import context
from app.common.base_model import Base
from app.core.config import settings
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

# Alembic Config object
config = context.config

# Setup logging from alembic.ini
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Target metadata for autogenerate
target_metadata = Base.metadata


def get_url() -> str:
    """Return async database URL from application settings."""
    return settings.DATABASE_URL


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode."""
    context.configure(
        url=get_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
        compare_server_default=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    """Execute migrations against an active synchronous connection."""
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_type=True,
        compare_server_default=True,
    )

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Create async engine and run migrations."""
    configuration = config.get_section(config.config_ini_section, {})
    configuration["sqlalchemy.url"] = get_url()

    connectable = async_engine_from_config(
        configuration,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
