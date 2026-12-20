"""Alur persetujuan bawaan untuk layanan di halaman landing.

Setiap layanan punya jalur persetujuan sendiri sehingga surat yang terbit
sudah ditandatangani orang yang tepat. Komposisi tahap mengikuti sifat
layanan:

``Pembimbing``
    Orang yang dipilih pemohon sebagai pembimbing/verifikator. Tahap ini
    dilewati bila pengajuan tidak punya pembimbing.

``Kepala Laboratorium``
    Kepala laboratorium/unit pemilik ruang yang dipakai. Dicari per unit,
    dengan heads-up ke pemegang peran tingkat tenant sebagai cadangan.

``Dekan / Kaprodi``
    Persetujuan tingkat fakultas. Hanya dipakai layanan dari luar institute.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from app.modules.approvals.models import (
    APPROVER_TYPE_REQUEST_VERIFIER,
    APPROVER_TYPE_ROLE_HOLDER,
    APPROVER_TYPE_SUBJECT_UNIT,
)

#: Peran kepala laboratorium.
ROLE_KALAB = "KALAB"
#: Peran dekan / kaprodi.
ROLE_DEKAN = "DEKAN_KAPRODI"

#: Batas waktu respons tiap tahap (jam).
SLA_HOURS = 48


@dataclass(frozen=True, slots=True)
class ApprovalStepSpec:
    """Satu tahap dalam alur persetujuan bawaan."""

    name: str
    approver_type: str
    approver_role_code: str | None = None
    condition: dict[str, Any] | None = None
    min_approvals: int = 1
    sla_hours: int | None = SLA_HOURS


@dataclass(frozen=True, slots=True)
class ApprovalFlowSpec:
    """Alur persetujuan bawaan untuk satu kode layanan."""

    service_code: str
    name: str
    description: str
    steps: tuple[ApprovalStepSpec, ...] = field(default_factory=tuple)

    def as_payload(self) -> dict[str, Any]:
        """Payload alur yang dipahami ``ApprovalService.create_flow``."""
        return {
            "name": self.name,
            "description": self.description,
            "entity_type": "service_request",
            "is_active": True,
            "steps": [
                {
                    "name": step.name,
                    "approver_type": step.approver_type,
                    "approver_role_code": step.approver_role_code,
                    "condition": step.condition,
                    "min_approvals": step.min_approvals,
                    "sla_hours": step.sla_hours,
                    "allow_return": True,
                }
                for step in self.steps
            ],
        }


#: Tahap pembimbing — dilewati bila pengajuan tidak punya pembimbing.
STEP_PEMBIMING = ApprovalStepSpec(
    name="Persetujuan Pembimbing",
    approver_type=APPROVER_TYPE_REQUEST_VERIFIER,
    condition={"field": "verifier_user_id", "op": "!=", "value": None},
)

#: Tahap kepala laboratorium — pemilik unit ruang yang dipakai.
STEP_KALAB = ApprovalStepSpec(
    name="Persetujuan Kepala Laboratorium",
    approver_type=APPROVER_TYPE_SUBJECT_UNIT,
    approver_role_code=ROLE_KALAB,
)

#: Tahap dekan/kaprodi — persetujuan tingkat fakultas.
STEP_DEKAN = ApprovalStepSpec(
    name="Persetujuan Dekan / Kaprodi",
    approver_type=APPROVER_TYPE_ROLE_HOLDER,
    approver_role_code=ROLE_DEKAN,
)


DEFAULT_APPROVAL_FLOW_SPECS: tuple[ApprovalFlowSpec, ...] = (
    ApprovalFlowSpec(
        service_code="P",
        name="Persetujuan Praktikum",
        description="Pembimbing lalu kepala laboratorium.",
        steps=(STEP_PEMBIMING, STEP_KALAB),
    ),
    ApprovalFlowSpec(
        service_code="PM",
        name="Persetujuan Penelitian Mahasiswa",
        description="Pembimbing lalu kepala laboratorium.",
        steps=(STEP_PEMBIMING, STEP_KALAB),
    ),
    ApprovalFlowSpec(
        service_code="PD",
        name="Persetujuan Penelitian Dosen",
        description="Pembimbing lalu kepala laboratorium.",
        steps=(STEP_PEMBIMING, STEP_KALAB),
    ),
    ApprovalFlowSpec(
        service_code="K",
        name="Persetujuan Peminjaman Ruang",
        description="Kepala laboratorium pemilik ruang.",
        steps=(STEP_KALAB,),
    ),
    ApprovalFlowSpec(
        service_code="PAL",
        name="Persetujuan Peminjaman Alat ke Lapangan",
        description="Pembimbing lalu kepala laboratorium.",
        steps=(STEP_PEMBIMING, STEP_KALAB),
    ),
    ApprovalFlowSpec(
        service_code="L",
        name="Persetujuan Izin Lembur",
        description="Pembimbing lalu kepala laboratorium.",
        steps=(STEP_PEMBIMING, STEP_KALAB),
    ),
    ApprovalFlowSpec(
        service_code="BEBAS",
        name="Persetujuan Surat Bebas Tanggungan",
        description="Kepala laboratorium.",
        steps=(STEP_KALAB,),
    ),
    ApprovalFlowSpec(
        service_code="P-EKS",
        name="Persetujuan Praktikum Eksternal",
        description="Pembimbing, kepala laboratorium, lalu dekan/kaprodi.",
        steps=(STEP_PEMBIMING, STEP_KALAB, STEP_DEKAN),
    ),
    ApprovalFlowSpec(
        service_code="PM-EKS",
        name="Persetujuan Penelitian Eksternal",
        description="Pembimbing, kepala laboratorium, lalu dekan/kaprodi.",
        steps=(STEP_PEMBIMING, STEP_KALAB, STEP_DEKAN),
    ),
    ApprovalFlowSpec(
        service_code="UJI",
        name="Persetujuan Pengujian",
        description="Pembimbing lalu kepala laboratorium.",
        steps=(STEP_PEMBIMING, STEP_KALAB),
    ),
    ApprovalFlowSpec(
        service_code="PAL-EKS",
        name="Persetujuan Peminjaman Alat Eksternal",
        description="Pembimbing, kepala laboratorium, lalu dekan/kaprodi.",
        steps=(STEP_PEMBIMING, STEP_KALAB, STEP_DEKAN),
    ),
)


#: Kode layanan → alur persetujuan bawaannya.
SERVICE_CODE_TO_FLOW_SPEC: dict[str, ApprovalFlowSpec] = {
    spec.service_code: spec for spec in DEFAULT_APPROVAL_FLOW_SPECS
}


__all__ = [
    "DEFAULT_APPROVAL_FLOW_SPECS",
    "ROLE_DEKAN",
    "ROLE_KALAB",
    "SERVICE_CODE_TO_FLOW_SPEC",
    "ApprovalFlowSpec",
    "ApprovalStepSpec",
]
