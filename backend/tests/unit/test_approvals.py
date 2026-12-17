"""Unit test mesin persetujuan generik (alur berjenjang, kuorum, snapshot, token).

Test ini menguji inti aturan (``app.modules.approvals.engine``) yang dipakai
service — sehingga tidak butuh database yang sudah dimigrasi.
"""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from app.common.exceptions import BadRequestError
from app.modules.approvals.engine import (
    ApproverCandidate,
    StepPlan,
    TaskPlan,
    TokenState,
    UserScope,
    build_flow_snapshot,
    compute_signature_hash,
    evaluate_condition,
    plan_advance,
    select_approvers,
    snapshot_step_plans,
    task_visible_to,
    validate_action_token,
)
from app.modules.approvals.models import (
    REQUEST_STATUS_APPROVED,
    REQUEST_STATUS_PENDING,
    REQUEST_STATUS_REJECTED,
    REQUEST_STATUS_RETURNED,
    TASK_STATUS_APPROVED,
    TASK_STATUS_PENDING,
    TASK_STATUS_REJECTED,
    TASK_STATUS_RETURNED,
)

TENANT_ID = uuid.uuid4()


def _two_step_flow() -> list[StepPlan]:
    return [StepPlan(step_order=1, name="Koordinator"), StepPlan(step_order=2, name="Kepala Lab")]


# ------------------------------------------------------------ advance alur


def test_two_step_flow_advances_only_after_both_steps_approved() -> None:
    """Alur dua tahap baru selesai setelah kedua tahap disetujui."""
    steps = _two_step_flow()
    tasks = [
        TaskPlan(step_order=1, status=TASK_STATUS_PENDING),
        TaskPlan(step_order=2, status=TASK_STATUS_PENDING),
    ]

    first = plan_advance(steps, tasks, 1)
    assert first.status == REQUEST_STATUS_PENDING
    assert first.active_step_order == 1

    tasks[0].status = TASK_STATUS_APPROVED
    second = plan_advance(steps, tasks, 1)
    assert second.status == REQUEST_STATUS_PENDING
    assert second.active_step_order == 2

    tasks[1].status = TASK_STATUS_APPROVED
    third = plan_advance(steps, tasks, 2)
    assert third.status == REQUEST_STATUS_APPROVED
    assert third.active_step_order is None


def test_min_approvals_two_requires_two_approvals() -> None:
    """Kuorum dua berarti satu persetujuan belum cukup."""
    steps = [StepPlan(step_order=1, name="Dosen", min_approvals=2)]
    tasks = [
        TaskPlan(step_order=1, status=TASK_STATUS_PENDING),
        TaskPlan(step_order=1, status=TASK_STATUS_PENDING),
    ]

    tasks[0].status = TASK_STATUS_APPROVED
    outcome = plan_advance(steps, tasks, 1)
    assert outcome.status == REQUEST_STATUS_PENDING
    assert outcome.active_step_order == 1

    tasks[1].status = TASK_STATUS_APPROVED
    outcome = plan_advance(steps, tasks, 1)
    assert outcome.status == REQUEST_STATUS_APPROVED
    assert outcome.active_step_order is None


def test_rejection_stops_flow_immediately() -> None:
    """Penolakan langsung menghentikan alur — deny menang."""
    steps = _two_step_flow()
    tasks = [
        TaskPlan(step_order=1, status=TASK_STATUS_PENDING),
        TaskPlan(step_order=2, status=TASK_STATUS_PENDING),
    ]

    tasks[0].status = TASK_STATUS_REJECTED
    outcome = plan_advance(steps, tasks, 1)

    assert outcome.status == REQUEST_STATUS_REJECTED
    assert outcome.active_step_order is None
    # tahap berikutnya dibatalkan
    assert 2 in outcome.cancel_steps


def test_returned_pauses_flow_for_revision() -> None:
    """Pengembalian untuk revisi menghentikan alur di status returned."""
    steps = _two_step_flow()
    tasks = [
        TaskPlan(step_order=1, status=TASK_STATUS_PENDING),
        TaskPlan(step_order=2, status=TASK_STATUS_PENDING),
    ]

    tasks[0].status = TASK_STATUS_RETURNED
    outcome = plan_advance(steps, tasks, 1)

    assert outcome.status == REQUEST_STATUS_RETURNED
    assert outcome.active_step_order is None


# ------------------------------------------------------------------ kondisi


def test_conditional_step_is_skipped_when_condition_is_false() -> None:
    """Tahap bersyarat dilewati bila kondisinya tidak terpenuhi."""
    steps = [
        StepPlan(
            step_order=1,
            name="Kalab",
            condition={"field": "duration_hours", "op": ">", "value": 4},
        ),
        StepPlan(step_order=2, name="WRU"),
    ]
    tasks = [
        TaskPlan(step_order=1, status=TASK_STATUS_PENDING),
        TaskPlan(step_order=2, status=TASK_STATUS_PENDING),
    ]

    outcome = plan_advance(steps, tasks, 1, {"duration_hours": 2})
    assert outcome.step_states[1] == "skipped"
    assert 1 in outcome.skip_steps
    assert outcome.active_step_order == 2

    # kondisi terpenuhi → tahap berjalan
    outcome = plan_advance(steps, tasks, 1, {"duration_hours": 8})
    assert outcome.active_step_order == 1
    assert 1 not in outcome.skip_steps


@pytest.mark.parametrize(
    ("condition", "context", "expected"),
    [
        ({"field": "duration_hours", "op": ">", "value": 4}, {"duration_hours": 5}, True),
        ({"field": "duration_hours", "op": ">", "value": 4}, {"duration_hours": 4}, False),
        ({"field": "duration_hours", "op": ">=", "value": 4}, {"duration_hours": 4}, True),
        ({"field": "duration_hours", "op": "<", "value": 4}, {"duration_hours": 3}, True),
        ({"field": "duration_hours", "op": "<=", "value": 4}, {"duration_hours": 4}, True),
        ({"field": "category", "op": "==", "value": "P"}, {"category": "P"}, True),
        ({"field": "category", "op": "!=", "value": "P"}, {"category": "PM"}, True),
        ({"field": "category", "op": "in", "value": ["P", "PM"]}, {"category": "PM"}, True),
        ({"field": "category", "op": "in", "value": ["P"]}, {"category": "PM"}, False),
        ({"field": "amount", "op": ">", "value": 100}, {"amount": "250"}, True),
        ({"field": "nested.value", "op": "==", "value": "x"}, {"nested": {"value": "x"}}, True),
    ],
)
def test_condition_evaluator_operators(
    condition: dict, context: dict, expected: bool
) -> None:
    """Evaluator kondisi mendukung seluruh operator yang didokumentasikan."""
    assert evaluate_condition(condition, context) is expected


def test_empty_condition_always_passes() -> None:
    """Tahap tanpa kondisi selalu dijalankan."""
    assert evaluate_condition(None, {}) is True
    assert evaluate_condition({}, {"a": 1}) is True


# ----------------------------------------------------------------- snapshot


def test_flow_snapshot_is_immutable_after_flow_is_edited() -> None:
    """Mengubah alur tidak mengubah snapshot request yang sedang berjalan."""
    steps_source = [
        {
            "step_order": 1,
            "name": "Koordinator",
            "approver_type": "subject_unit",
            "approver_role_code": "KOORDINATOR",
            "min_approvals": 1,
            "condition": {"field": "duration_hours", "op": ">", "value": 4},
            "sla_hours": 24,
            "allow_return": True,
        }
    ]
    flow_source = {"id": str(uuid.uuid4()), "name": "Alur", "entity_type": "service_request"}

    snapshot = build_flow_snapshot(flow_source, steps_source)

    # admin mengubah alur (nama tahap, kuorum, kondisi)
    steps_source[0]["name"] = "Coordinator Baru"
    steps_source[0]["min_approvals"] = 3
    steps_source[0]["condition"]["value"] = 99
    flow_source["name"] = "Alur Baru"

    assert snapshot["flow"]["name"] == "Alur"
    assert snapshot["steps"][0]["name"] == "Koordinator"
    assert snapshot["steps"][0]["min_approvals"] == 1
    assert snapshot["steps"][0]["condition"]["value"] == 4

    plans = snapshot_step_plans(snapshot)
    assert [plan.name for plan in plans] == ["Koordinator"]
    assert plans[0].min_approvals == 1


# ------------------------------------------------------------ tanda tangan


def test_signature_hash_is_deterministic() -> None:
    """Hash tanda tangan stabil untuk input yang sama dan berbeda bila beda."""
    request_id = uuid.uuid4()
    actor = uuid.uuid4()
    decided_at = datetime(2026, 12, 14, 9, 0, tzinfo=UTC)

    first = compute_signature_hash(
        request_id=request_id,
        step_order=1,
        actor_user_id=actor,
        decision="approve",
        decided_at=decided_at,
    )
    second = compute_signature_hash(
        request_id=request_id,
        step_order=1,
        actor_user_id=actor,
        decision="approve",
        decided_at=decided_at,
    )
    assert first == second
    assert len(first) == 64

    other = compute_signature_hash(
        request_id=request_id,
        step_order=1,
        actor_user_id=actor,
        decision="reject",
        decided_at=decided_at,
    )
    assert other != first


def test_signature_hash_normalizes_naive_timestamp_to_utc() -> None:
    """Timestamp tanpa timezone dianggap UTC agar hash tetap deterministik."""
    aware = datetime(2026, 12, 14, 9, 0, tzinfo=UTC)
    naive = datetime(2026, 12, 14, 9, 0)
    request_id = uuid.uuid4()
    actor = uuid.uuid4()
    assert compute_signature_hash(
        request_id=request_id,
        step_order=1,
        actor_user_id=actor,
        decision="approve",
        decided_at=aware,
    ) == compute_signature_hash(
        request_id=request_id,
        step_order=1,
        actor_user_id=actor,
        decision="approve",
        decided_at=naive,
    )


# ------------------------------------------------------------------- token


def test_one_click_token_works_once_then_fails_when_reused() -> None:
    """Token sekali-pakai: dipakai pertama kali sah, pemakaian kedua ditolak."""
    now = datetime(2026, 12, 14, 9, 0, tzinfo=UTC)
    state = TokenState(
        used_at=None,
        expires_at=now + timedelta(hours=72),
        action="approve",
        task_id=uuid.uuid4(),
    )

    validate_action_token(state, now=now, decision="approve")

    state.used_at = now
    with pytest.raises(BadRequestError):
        validate_action_token(state, now=now, decision="approve")


def test_one_click_token_fails_when_expired() -> None:
    """Token kedaluwarsa tidak berlaku."""
    now = datetime(2026, 12, 14, 9, 0, tzinfo=UTC)
    state = TokenState(
        used_at=None,
        expires_at=now - timedelta(minutes=1),
        action="approve",
        task_id=uuid.uuid4(),
    )

    with pytest.raises(BadRequestError):
        validate_action_token(state, now=now, decision="approve")


def test_one_click_token_only_valid_for_its_action() -> None:
    """Token approve tidak bisa dipakai untuk menolak."""
    now = datetime(2026, 12, 14, 9, 0, tzinfo=UTC)
    state = TokenState(
        used_at=None,
        expires_at=now + timedelta(hours=72),
        action="approve",
        task_id=uuid.uuid4(),
    )

    with pytest.raises(BadRequestError):
        validate_action_token(state, now=now, decision="reject")


# ------------------------------------------------------- pencarian approver


def test_resolve_approvers_for_subject_unit() -> None:
    """Approver unit-subjek: pemegang peran di unit target (dan turunannya)."""
    unit_root = uuid.uuid4()
    unit_child = uuid.uuid4()
    other = uuid.uuid4()
    candidates = [
        ApproverCandidate(user_id=unit_root, role_code="KOORDINATOR", org_path=f"/{unit_root}/"),
        ApproverCandidate(
            user_id=unit_child,
            role_code="KOORDINATOR",
            org_path=f"/{unit_root}/{unit_child}/",
            include_descendants=True,
        ),
        ApproverCandidate(user_id=other, role_code="KOORDINATOR", org_path=f"/{other}/"),
    ]

    selected = select_approvers(
        candidates=candidates,
        approver_type="subject_unit",
        role_code="KOORDINATOR",
        scope_path=f"/{unit_root}/{unit_child}/",
    )
    assert selected == [unit_root, unit_child]


def test_resolve_approvers_for_role_holder_returns_every_holder() -> None:
    """Pemegang peran di seluruh tenant."""
    first = uuid.uuid4()
    second = uuid.uuid4()
    candidates = [
        ApproverCandidate(user_id=first, role_code="KALAB", org_path="/x/"),
        ApproverCandidate(user_id=second, role_code="KALAB", org_path=None),
        ApproverCandidate(user_id=uuid.uuid4(), role_code="DOSEN", org_path="/x/"),
    ]

    selected = select_approvers(
        candidates=candidates, approver_type="role_holder", role_code="KALAB"
    )
    assert selected == [first, second]


def test_resolve_approvers_for_specific_user() -> None:
    """Individu tertentu: tepat satu approver."""
    target = uuid.uuid4()
    selected = select_approvers(
        candidates=[],
        approver_type="specific_user",
        specific_user_id=target,
    )
    assert selected == [target]


def test_resolve_approvers_without_role_code_returns_empty() -> None:
    """Tahap tanpa kode peran tidak menghasilkan approver."""
    selected = select_approvers(
        candidates=[ApproverCandidate(user_id=uuid.uuid4(), role_code="KALAB")],
        approver_type="subject_unit",
        role_code=None,
        scope_path="/x/",
    )
    assert selected == []


# ------------------------------------------------------------------- inbox


def test_inbox_only_shows_tasks_for_the_current_user() -> None:
    """Tugas milik orang lain tidak muncul di inbox."""
    mine = uuid.uuid4()
    other = uuid.uuid4()

    assert task_visible_to(
        assignee_user_id=mine,
        assignee_role_code="KOORDINATOR",
        assignee_unit_path="/a/",
        user_id=mine,
        user_scopes=[],
    )
    assert not task_visible_to(
        assignee_user_id=other,
        assignee_role_code="KOORDINATOR",
        assignee_unit_path="/a/",
        user_id=mine,
        user_scopes=[],
    )


def test_inbox_shows_unassigned_role_task_to_role_holder_in_scope() -> None:
    """Tugas tanpa assignee terlihat oleh pemegang peran pada cakupan unit."""
    kalab = uuid.uuid4()
    dosen = uuid.uuid4()

    assert task_visible_to(
        assignee_user_id=None,
        assignee_role_code="KALAB",
        assignee_unit_path="/a/b/",
        user_id=kalab,
        user_scopes=[UserScope(role_code="KALAB", org_path="/a/", include_descendants=True)],
    )
    assert not task_visible_to(
        assignee_user_id=None,
        assignee_role_code="KALAB",
        assignee_unit_path="/a/b/",
        user_id=dosen,
        user_scopes=[UserScope(role_code="DOSEN", org_path="/a/", include_descendants=True)],
    )
