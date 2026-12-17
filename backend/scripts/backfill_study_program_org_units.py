"""Tautkan laboratorium yang sudah ada ke program studi.

Kode laboratorium memakai awalan prodi (``LAB-SI-3`` = lab Sistem Informasi),
sedangkan kode program studi memakai kode prodi (``LAB-SI``). Pemetaan
awalan → kode program studi ditulis eksplisit supaya tidak ada tebakan.

Run dari ``backend/``:

    python scripts/backfill_study_program_org_units.py --dry-run
    python scripts/backfill_study_program_org_units.py

Idempotent: tautan yang sudah ada dilewati.
"""

import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app.modules.users.models  # noqa: E402,F401  — daftarkan FK created_by
from app.core.database import async_session_maker  # noqa: E402
from app.modules.org_units.models import OrgUnit  # noqa: E402
from app.modules.practicums.models import (  # noqa: E402
    ORG_UNIT_LINKABLE_TYPES,
    StudyProgram,
    StudyProgramOrgUnit,
)
from sqlalchemy import select  # noqa: E402

#: Awalan kode laboratorium → kode program studi.
PREFIX_TO_PROGRAM = {
    "ARSI": "LAB-ARS",
    "BIO": "LAB-BIO",
    "FST": "LAB-FST",
    "ILKEL": "LAB-IKL",
    "MTK": "LAB-MAT",
    "SI": "LAB-SI",
    "TEKSIP": "LAB-TS",
    "TL": "LAB-TL",
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Tautkan laboratorium ke program studi berdasarkan awalan kode."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Tampilkan rencana tanpa menulis.",
    )
    return parser.parse_args()


def lab_prefix(code: str) -> str | None:
    """Awalan prodi dari kode ``LAB-<PRODI>-<N>``."""
    parts = code.split("-")
    if len(parts) != 3 or parts[0] != "LAB":
        return None
    return parts[1]


async def main() -> int:
    args = parse_args()

    async with async_session_maker() as session:
        programs = (
            (
                await session.execute(
                    select(StudyProgram).where(StudyProgram.deleted_at.is_(None))
                )
            )
            .scalars()
            .all()
        )
        by_code = {p.code: p for p in programs}

        units = (
            (
                await session.execute(
                    select(OrgUnit).where(
                        OrgUnit.deleted_at.is_(None),
                        OrgUnit.type.in_(ORG_UNIT_LINKABLE_TYPES),
                    )
                )
            )
            .scalars()
            .all()
        )

        existing = set(
            (
                await session.execute(
                    select(
                        StudyProgramOrgUnit.study_program_id,
                        StudyProgramOrgUnit.org_unit_id,
                    )
                )
            )
            .all()
        )

        planned = 0
        skipped = 0
        unmatched: list[str] = []
        for unit in units:
            prefix = lab_prefix(unit.code)
            program_code = PREFIX_TO_PROGRAM.get(prefix) if prefix else None
            program = by_code.get(program_code) if program_code else None
            if program is None:
                unmatched.append(f"{unit.code} ({unit.name})")
                continue
            if (program.id, unit.id) in existing:
                skipped += 1
                continue
            planned += 1
            print(
                f"  [plan] {unit.code:16} {unit.name[:44]:46} -> {program.code} "
                f"{program.name}"
            )
            if not args.dry_run:
                session.add(
                    StudyProgramOrgUnit(
                        tenant_id=unit.tenant_id,
                        study_program_id=program.id,
                        org_unit_id=unit.id,
                    )
                )

        if unmatched:
            print("\n  Tidak bisa dipetakan (perlu ditangani manual):")
            for item in unmatched:
                print(f"    - {item}")

        if args.dry_run:
            print(f"\nDry run: {planned} tautan akan dibuat, {skipped} sudah ada.")
        else:
            await session.commit()
            print(f"\nSelesai: {planned} tautan dibuat, {skipped} sudah ada.")

    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
