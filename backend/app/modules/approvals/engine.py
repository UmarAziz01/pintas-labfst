"""Aturan murni mesin persetujuan — tanpa database, tanpa HTTP.

Semua keputusan alur (evaluasi kondisi, kuorum, advance/lompat tahap, hash
tanda tangan, pemilihan approver) dihitung di sini supaya bisa diuji tanpa
database. Lapisan service hanya memuat baris, mengubahnya menjadi dataclass
rencana di bawah, lalu menerapkan hasilnya.
"""

import copy
import hashlib
import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from app.common.exceptions import BadRequestError
from app.modules.approvals.models import (
    APPROVER_TYPE_REQUEST_VERIFIER,
    APPROVER_TYPE_ROLE_HOLDER,
    APPROVER_TYPE_SPECIFIC_USER,
    REQUEST_STATUS_APPROVED,
    REQUEST_STATUS_PENDING,
    REQUEST_STATUS_REJECTED,
    REQUEST_STATUS_RETURNED,
    TASK_STATUS_APPROVED,
    TASK_STATUS_CANCELLED,
    TASK_STATUS_REJECTED,
    TASK_STATUS_RETURNED,
    TASK_STATUS_SKIPPED,
)

#: Operator yang didukung evaluator kondisi.
CONDITION_OPERATORS = (">", ">=", "<", "<=", "==", "!=", "in")

#: Status sebuah tahap setelah dievaluasi.
STEP_PENDING = "pending"
STEP_APPROVED = "approved"
STEP_REJECTED = "rejected"
STEP_RETURNED = "returned"
STEP_SKIPPED = "skipped"


@dataclass(frozen=True)
class StepPlan:
    """Rencana satu tahap — Enough untuk mengevaluasi alur tanpa ORM."""

    step_order: int
    name: str = ""
    min_approvals: int = 1
    condition: dict[str, Any] | None = None
    allow_return: bool = True
    sla_hours: int | None = None


@dataclass
class TaskPlan:
    """Rencana satu tugas approval."""

    step_order: int
    status: str
    assignee_user_id: uuid.UUID | None = None


@dataclass(frozen=True)
class ApproverCandidate:
    """Satu kandidat approver beserta cakupan unit perannya."""

    user_id: uuid.UUID
    role_code: str
    org_path: str | None = None
    include_descendants: bool = True


@dataclass(frozen=True)
class UserScope:
    """Cakupan peran seorang user (dipakai untuk inbox & otorisasi)."""

    role_code: str
    org_path: str | None = None
    include_descendants: bool = True


@dataclass
class AdvanceOutcome:
    """Hasil evaluasi alur pada satu titik."""

    status: str = REQUEST_STATUS_PENDING
    active_step_order: int | None = None
    step_states: dict[int, str] = field(default_factory=dict)
    skip_steps: list[int] = field(default_factory=list)
    cancel_steps: list[int] = field(default_factory=list)


# ------------------------------------------------------------------- kondisi


def _as_number(value: Any) -> float | None:
    """Ubah nilai menjadi float bila memang angka (bool bukan angka)."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        return float(value)
    if isinstance(value, str):
        try:
            return float(value.strip())
        except ValueError:
            return None
    return None


def _resolve_field(context: dict[str, Any], path: str) -> Any:
    """Ambil nilai dari konteks; mendukung path bertitik (``a.b``)."""
    current: Any = context
    for part in path.split("."):
        if isinstance(current, dict) and part in current:
            current = current[part]
        else:
            return None
    return current


def evaluate_condition(condition: dict[str, Any] | None, context: dict[str, Any] | None) -> bool:
    """Nilai satu aturan kondisi sederhana terhadap konteks request.

    Bentuk aturan: ``{"field": "duration_hours", "op": ">", "value": 4}``.
    Kondisi kosong / tidak dikenal dianggap **benar** (fail-open): lebih baik
    tahap berjalan daripada request tersangkut tanpa bisa diproses.
    """
    if not condition or not isinstance(condition, dict):
        return True
    field_name = condition.get("field")
    operator = condition.get("op")
    expected = condition.get("value")
    if not field_name or operator not in CONDITION_OPERATORS:
        return True

    actual = _resolve_field(context or {}, str(field_name))

    if operator == "in":
        if not isinstance(expected, list | tuple | set):
            return False
        return actual in expected

    actual_number = _as_number(actual)
    expected_number = _as_number(expected)
    if actual_number is not None and expected_number is not None:
        left, right = actual_number, expected_number
    else:
        left, right = actual, expected
    try:
        if operator == ">":
            return bool(left > right)
        if operator == ">=":
            return bool(left >= right)
        if operator == "<":
            return bool(left < right)
        if operator == "<=":
            return bool(left <= right)
        if operator == "==":
            return bool(left == right)
        if operator == "!=":
            return bool(left != right)
    except TypeError:
        return False
    return True


# --------------------------------------------------------------- tanda tangan


def compute_signature_hash(
    *,
    request_id: uuid.UUID | str,
    step_order: int,
    actor_user_id: uuid.UUID | str | None,
    decision: str,
    decided_at: datetime,
) -> str:
    """SHA-256 atas tupel keputusan — deterministik untuk input yang sama."""
    timestamp = decided_at.astimezone(UTC).isoformat() if decided_at.tzinfo else decided_at.replace(
        tzinfo=UTC
    ).isoformat()
    payload = "|".join(
        [
            str(request_id),
            str(step_order),
            str(actor_user_id or ""),
            str(decision),
            timestamp,
        ]
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


# ------------------------------------------------------------- advance alur


def evaluate_step_status(step: StepPlan, tasks: list[TaskPlan]) -> str:
    """Status satu tahap berdasarkan tugas-tugasnya.

    - satu tugas ``rejected`` → tahap langsung ``rejected`` (deny menang);
    - satu tugas ``returned`` → tahap ``returned`` (revisi);
    - ``approved`` >= ``min_approvals`` → tahap ``approved``;
    - tidak ada tugas aktif (semua dilewati/dibatalkan) → tahap ``skipped``;
    - selain itu masih ``pending``.
    """
    if any(task.status == TASK_STATUS_REJECTED for task in tasks):
        return STEP_REJECTED
    if any(task.status == TASK_STATUS_RETURNED for task in tasks):
        return STEP_RETURNED

    active = [
        task
        for task in tasks
        if task.status not in (TASK_STATUS_SKIPPED, TASK_STATUS_CANCELLED)
    ]
    approved = sum(1 for task in tasks if task.status == TASK_STATUS_APPROVED)
    if approved >= max(1, step.min_approvals):
        return STEP_APPROVED
    if not active:
        return STEP_SKIPPED
    return STEP_PENDING


def plan_advance(
    steps: list[StepPlan],
    tasks: list[TaskPlan],
    current_step_order: int,
    context: dict[str, Any] | None = None,
) -> AdvanceOutcome:
    """Hitung posisi alur berikutnya dari keadaan tugas saat ini.

    Fungsi murni: tidak menyentuh database. Mengembalikan status request,
    tahap yang masih aktif, dan daftar tahap yang tugasnya harus dilewati
    (``skip_steps``) atau dibatalkan (``cancel_steps``).
    """
    ordered = sorted(steps, key=lambda step: step.step_order)
    tasks_by_step: dict[int, list[TaskPlan]] = defaultdict(list)
    for task in tasks:
        tasks_by_step[task.step_order].append(task)

    outcome = AdvanceOutcome()
    for step in ordered:
        if step.step_order < current_step_order:
            continue

        step_tasks = tasks_by_step.get(step.step_order, [])

        if step.condition is not None and not evaluate_condition(step.condition, context or {}):
            outcome.step_states[step.step_order] = STEP_SKIPPED
            outcome.skip_steps.append(step.step_order)
            continue

        state = evaluate_step_status(step, step_tasks)
        outcome.step_states[step.step_order] = state

        if state == STEP_PENDING:
            outcome.active_step_order = step.step_order
            return outcome
        if state == STEP_REJECTED:
            outcome.status = REQUEST_STATUS_REJECTED
            outcome.active_step_order = None
            for later in ordered:
                if later.step_order < step.step_order:
                    continue
                if later.step_order in outcome.skip_steps:
                    continue
                outcome.cancel_steps.append(later.step_order)
            return outcome
        if state == STEP_RETURNED:
            outcome.status = REQUEST_STATUS_RETURNED
            outcome.active_step_order = None
            return outcome

        # Tahap selesai (approved / skipped karena tidak ada approver):
        # sisa tugas yang masih pending pada tahap ini dibatalkan.
        outcome.cancel_steps.append(step.step_order)

    outcome.status = REQUEST_STATUS_APPROVED
    outcome.active_step_order = None
    return outcome


# ------------------------------------------------------------------- token


@dataclass
class TokenState:
    """Keadaan token aksi sekali-pakai (dipakai endpoint publik)."""

    used_at: datetime | None = None
    expires_at: datetime | None = None
    action: str = "approve"
    task_id: uuid.UUID | None = None


def validate_action_token(
    state: TokenState,
    *,
    now: datetime,
    decision: str,
) -> None:
    """Periksa kelayakan token aksi: belum dipakai, belum kedaluwarsa, cocok aksi.

    Melempar :class:`BadRequestError` bila tidak berlaku.
    """
    if state.used_at is not None:
        raise BadRequestError("Tautan persetujuan ini sudah pernah dipakai.")
    if state.expires_at is not None and state.expires_at < now:
        raise BadRequestError("Tautan persetujuan ini sudah kedaluwarsa.")
    if state.action != decision:
        raise BadRequestError("Tautan ini tidak berlaku untuk keputusan tersebut.")
    if state.task_id is None:
        raise BadRequestError("Tautan persetujuan tidak menunjuk tugas mana pun.")


# --------------------------------------------------------- pencarian approver


def build_flow_snapshot(
    flow: dict[str, Any], steps: list[dict[str, Any]]
) -> dict[str, Any]:
    """Salinan alur + tahap saat request dibuat.

    Snapshot inilah yang membuat transaksi berjalan kebal terhadap perubahan
    aturan:``flow_snapshot`` pada request tidak pernah ditulis ulang.
    """
    return {
        "flow": {
            "id": str(flow.get("id")),
            "name": flow.get("name"),
            "description": flow.get("description"),
            "entity_type": flow.get("entity_type"),
        },
        "steps": [
            {
                "step_order": int(step.get("step_order") or 0),
                "name": step.get("name"),
                "approver_type": step.get("approver_type"),
                "approver_ref": step.get("approver_ref"),
                "approver_role_code": step.get("approver_role_code"),
                "min_approvals": int(step.get("min_approvals") or 1),
                "condition": copy.deepcopy(step.get("condition")),
                "sla_hours": step.get("sla_hours"),
                "allow_return": bool(step.get("allow_return", True)),
            }
            for step in steps
        ],
    }


def snapshot_step_plans(snapshot: dict[str, Any] | None) -> list[StepPlan]:
    """Bangun rencana tahap dari sebuah snapshot alur."""
    plans: list[StepPlan] = []
    for step in (snapshot or {}).get("steps", []):
        plans.append(
            StepPlan(
                step_order=int(step.get("step_order") or 0),
                name=str(step.get("name") or ""),
                min_approvals=int(step.get("min_approvals") or 1),
                condition=step.get("condition"),
                allow_return=bool(step.get("allow_return", True)),
                sla_hours=step.get("sla_hours"),
            )
        )
    return sorted(plans, key=lambda plan: plan.step_order)


def covers_unit(
    assignment_path: str | None,
    include_descendants: bool,
    target_path: str | None,
) -> bool:
    """Apakah satu penugasan peran mencakup unit target.

    ``assignment_path`` adalah materialised path unit tempat peran dipegang
    (``None`` = seluruh tenant). ``target_path`` path unit yang sedang
    ditagih. ``include_descendants`` menentukan apakah unit di bawahnya juga
    tercakup.
    """
    if assignment_path is None or target_path is None:
        return True
    if assignment_path == target_path:
        return True
    return bool(include_descendants and target_path.startswith(assignment_path))


def select_approvers(
    *,
    candidates: list[ApproverCandidate],
    approver_type: str,
    role_code: str | None = None,
    scope_path: str | None = None,
    specific_user_id: uuid.UUID | str | None = None,
) -> list[uuid.UUID]:
    """Pilih approver untuk satu tahap.

    - ``specific_user`` / ``request_verifier`` → satu orang yang ditentukan;
    - ``role_holder`` → semua pemegang peran (opsional dibatasi unit);
    - ``subject_unit`` / ``requester_unit`` / ``fixed_unit`` → pemegang peran
      yang penugasannya mencakup unit target.

    Bila pencarian berbasis unit tidak punya target (``scope_path`` kosong),
    hanya pemegang peran tingkat tenant yang dipakai — tanpa itu satu
    pengajuan bisa fans-out ke puluhan kepala laboratorium.
    """
    if approver_type in (APPROVER_TYPE_SPECIFIC_USER, APPROVER_TYPE_REQUEST_VERIFIER):
        if not specific_user_id:
            return []
        return [uuid.UUID(str(specific_user_id))]

    wanted_role = (role_code or "").strip()
    if not wanted_role:
        return []
    matched = [c for c in candidates if c.role_code == wanted_role]
    if approver_type != APPROVER_TYPE_ROLE_HOLDER:
        if scope_path is None:
            matched = [c for c in matched if c.org_path is None]
        else:
            matched = [
                c for c in matched if covers_unit(c.org_path, c.include_descendants, scope_path)
            ]
    return list(dict.fromkeys(c.user_id for c in matched))


def task_visible_to(
    *,
    assignee_user_id: uuid.UUID | None,
    assignee_role_code: str | None,
    assignee_unit_path: str | None,
    user_id: uuid.UUID,
    user_scopes: list[UserScope],
) -> bool:
    """Apakah sebuah tugas menunggu keputusan ``user_id``.

    Tugas yang sudah ditugaskan ke orang tertentu hanya terlihat oleh orang
    itu. Tugas tanpa assignee (peran) terlihat oleh siapa pun yang memegang
    peran tersebut dalam cakupan unit yang sesuai.
    """
    if assignee_user_id is not None:
        return assignee_user_id == user_id
    if not assignee_role_code:
        return False
    for scope in user_scopes:
        if scope.role_code != assignee_role_code:
            continue
        if covers_unit(scope.org_path, scope.include_descendants, assignee_unit_path):
            return True
    return False
