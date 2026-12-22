"""Alur persetujuan bawaan untuk layanan di halaman landing.

Setiap layanan punya jalur persetujuan sendiri sehingga surat yang terbit
sudah ditandatangani orang yang tepat. Komposisi tahap mengikuti matriks
approval pada dokumen kebutuhan layanan:

``Pembimbing``
    Orang yang dipilih pemohon sebagai pembimbing/verifikator. Tahap ini
    dilewati bila pengajuan tidak punya pembimbing.

``Kepala Laboratorium``
    Kepala laboratorium/unit pemilik ruang yang dipakai. Dicari per unit,
    dengan heads-up ke pemegang peran tingkat tenant sebagai cadangan.

``PLP / Laboran``
    Staf operasional laboratorium yang mencatat serah terima dan verifikasi
    alat. Dicari di unit yang sama dengan kepala laboratorium.

``Asisten Laboratorium``
    Pengesah surat pernyataan pengembalian alat.

``Dekan / Kaprodi``
    Persetujuan tingkat fakultas — dipakai sebagai Kabag TU / Wadek.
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
#: Peran dekan / kaprodi — dipakai juga sebagai Kabag TU / Wadek.
ROLE_DEKAN = "DEKAN_KAPRODI"
#: Peran asisten laboratorium.
ROLE_ASLAB = "ASLAB"
#: Peran PLP / laboran (staf operasional laboratorium).
ROLE_STAFF_LAB = "STAFF_LAB"

#: Batas waktu respons tiap tahap (jam).
SLA_HOURS = 48

#: Peran approver → slot tanda tangan pada template surat.
#:
#: Tanda tangan dicocokkan ke slot lewat peran, bukan urutan posisi, supaya
#: tahap yang dilewati (mis. pembimbing tidak ditetapkan) tidak menggeser
#: tanda tangan approver berikutnya ke slot yang salah.
ROLE_TO_SIGNATURE_SLOT: dict[str, str] = {
    ROLE_KALAB: "kalab",
    ROLE_DEKAN: "dekan",
    ROLE_ASLAB: "aslab",
    ROLE_STAFF_LAB: "laboran",
}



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

#: Tahap PLP / laboran — verifikasi pengembalian alat di unit yang sama.
STEP_STAFF_LAB = ApprovalStepSpec(
    name="Persetujuan PLP / Laboran",
    approver_type=APPROVER_TYPE_SUBJECT_UNIT,
    approver_role_code=ROLE_STAFF_LAB,
)

#: Tahap asisten laboratorium — surat pernyataan pengembalian alat.
STEP_ASLAB = ApprovalStepSpec(
    name="Persetujuan Asisten Laboratorium",
    approver_type=APPROVER_TYPE_SUBJECT_UNIT,
    approver_role_code=ROLE_ASLAB,
)

#: Tahap dekan/kaprodi — persetujuan tingkat fakultas (Kabag TU / Wadek).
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
        service_code="PMK",
        name="Persetujuan Penelitian Mahasiswa Kolektif",
        description="Pembimbing lalu kepala laboratorium.",
        steps=(STEP_PEMBIMING, STEP_KALAB),
    ),
    ApprovalFlowSpec(
        service_code="PD",
        name="Persetujuan Penelitian Dosen",
        description="Kepala laboratorium.",
        steps=(STEP_KALAB,),
    ),
    ApprovalFlowSpec(
        service_code="K",
        name="Persetujuan Peminjaman Ruang",
        description="Pembimbing bila ada, lalu kepala laboratorium.",
        steps=(STEP_PEMBIMING, STEP_KALAB),
    ),
    ApprovalFlowSpec(
        service_code="PAL",
        name="Persetujuan Peminjaman Alat ke Lapangan",
        description="Pembimbing, PLP/laboran, lalu kepala laboratorium.",
        steps=(STEP_PEMBIMING, STEP_STAFF_LAB, STEP_KALAB),
    ),
    ApprovalFlowSpec(
        service_code="L",
        name="Persetujuan Izin Lembur",
        description="Pembimbing, kepala laboratorium, lalu Kabag TU/Wadek.",
        steps=(STEP_PEMBIMING, STEP_KALAB, STEP_DEKAN),
    ),
    ApprovalFlowSpec(
        service_code="LK",
        name="Persetujuan Izin Lembur Kolektif",
        description="Kepala laboratorium, lalu Kabag TU/Wadek.",
        steps=(STEP_KALAB, STEP_DEKAN),
    ),
    ApprovalFlowSpec(
        service_code="BL",
        name="Persetujuan Surat Bebas Tanggungan",
        description="Asisten laboratorium, PLP/laboran, lalu kepala laboratorium.",
        steps=(STEP_ASLAB, STEP_STAFF_LAB, STEP_KALAB),
    ),
    ApprovalFlowSpec(
        service_code="Z-P-EKS",
        name="Persetujuan Praktikum Eksternal",
        description="Kepala laboratorium, lalu Wadek.",
        steps=(STEP_KALAB, STEP_DEKAN),
    ),
    ApprovalFlowSpec(
        service_code="Z-L-EKS",
        name="Persetujuan Penelitian Eksternal",
        description="Kepala laboratorium, lalu Wadek.",
        steps=(STEP_KALAB, STEP_DEKAN),
    ),
    ApprovalFlowSpec(
        service_code="Z-UJI",
        name="Persetujuan Pengujian",
        description="Kepala laboratorium, lalu Wadek.",
        steps=(STEP_KALAB, STEP_DEKAN),
    ),
    ApprovalFlowSpec(
        service_code="Z-PAL-EKS",
        name="Persetujuan Peminjaman Alat Eksternal",
        description="Kepala laboratorium, lalu Wadek.",
        steps=(STEP_KALAB, STEP_DEKAN),
    ),
)


#: Kode layanan → alur persetujuan bawaannya.
SERVICE_CODE_TO_FLOW_SPEC: dict[str, ApprovalFlowSpec] = {
    spec.service_code: spec for spec in DEFAULT_APPROVAL_FLOW_SPECS
}


__all__ = [
    "DEFAULT_APPROVAL_FLOW_SPECS",
    "ROLE_ASLAB",
    "ROLE_TO_SIGNATURE_SLOT",
    "ROLE_DEKAN",
    "ROLE_KALAB",
    "ROLE_STAFF_LAB",
    "SERVICE_CODE_TO_FLOW_SPEC",
    "ApprovalFlowSpec",
    "ApprovalStepSpec",
]
