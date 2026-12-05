#!/usr/bin/env bash
set -euo pipefail

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
    echo "Running Alembic migrations..."
    alembic upgrade head
fi

if [ "${BOOTSTRAP_MINIO:-false}" = "true" ]; then
    echo "Bootstrapping MinIO buckets and folders..."
    python scripts/bootstrap_minio.py || echo "MinIO bootstrap skipped (storage not reachable yet)."
fi

exec uvicorn app.main:app \
    --host "${HOST:-0.0.0.0}" \
    --port "${PORT:-8001}" \
    --workers "${WORKERS:-1}"
