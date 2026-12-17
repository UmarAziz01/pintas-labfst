"""Konsistensi matriks izin role sistem.

Katalog role dipakai bersama oleh tiga jalur (seed tenant, onboarding tenant
baru, dan rekonsiliasi grant). Ketiganya harus menghasilkan grant yang sama —
lantai ini yang membuat permission baru (mis. `request:*`) tidak masuk ke
tenant yang sudah ada.
"""

import pytest
from app.modules.iam.role_templates import ROLE_TEMPLATES, resolve_grants
from app.seeds.permissions_seed import PERMISSIONS_CATALOG


class _Permission:
    def __init__(self, code: str, level: str) -> None:
        self.code = code
        self.level = level


PERMISSIONS = [_Permission(code, level) for code, _, _, _, level, _ in PERMISSIONS_CATALOG]
TENANT_LEVEL = {p.code for p in PERMISSIONS if p.level == "tenant"}


def test_every_template_permission_exists_in_catalog() -> None:
    known = {p.code for p in PERMISSIONS}
    missing = {
        code
        for tpl in ROLE_TEMPLATES
        for code, _ in tpl["permissions"]
        if code not in known
    }
    assert missing == set(), f"Kode permission tak dikenal di template role: {missing}"


def test_grants_never_leak_platform_level_permission() -> None:
    platform = {p.code for p in PERMISSIONS if p.level != "tenant"}
    for tpl in ROLE_TEMPLATES:
        granted = {code for code, _ in resolve_grants(tpl, PERMISSIONS)}
        assert not (granted & platform), (
            f"{tpl['code']} mendapat permission platform: {sorted(granted & platform)}"
        )


def test_request_permissions_granted_to_expected_roles() -> None:
    """Role tanpa akses pengajuan tidak boleh melihat menu Pengajuan Layanan."""
    expected: dict[str, set[str]] = {
        "TENANT_ADMIN": {
            "request:list",
            "request:submit",
            "request:review",
            "request:handover",
            "request:revise",
            "request:admin",
        },
        "KALAB": {"request:list", "request:review", "request:handover", "request:revise"},
        "ASLAB": {"request:list", "request:submit", "request:handover", "request:revise"},
        "STAFF_LAB": {"request:list", "request:handover"},
        "DEKAN_KAPRODI": {"request:list", "request:review"},
        "DOSEN": {"request:list", "request:submit", "request:review"},
        "MAHASISWA": {"request:list", "request:submit"},
        "EXTERNAL_GUEST": {"request:submit"},
    }
    by_code = {tpl["code"]: tpl for tpl in ROLE_TEMPLATES}
    assert set(by_code) == set(expected), "Daftar role sistem berubah"
    request_codes = {p.code for p in PERMISSIONS if p.code.startswith("request:")}
    for code, wanted in expected.items():
        granted = {c for c, _ in resolve_grants(by_code[code], PERMISSIONS)}
        assert granted & request_codes == wanted, (
            f"{code}: dapat {sorted(granted & request_codes)}, seharusnya {sorted(wanted)}"
        )


def test_every_role_can_list_requests_except_external_guest() -> None:
    by_code = {tpl["code"]: tpl for tpl in ROLE_TEMPLATES}
    for code, tpl in by_code.items():
        granted = {c for c, _ in resolve_grants(tpl, PERMISSIONS)}
        if code == "EXTERNAL_GUEST":
            assert "request:list" not in granted
        else:
            assert "request:list" in granted, f"{code} tidak bisa melihat daftar pengajuan"


def test_tenant_admin_receives_all_tenant_level_permissions() -> None:
    tpl = next(t for t in ROLE_TEMPLATES if t["code"] == "TENANT_ADMIN")
    granted = {c for c, _ in resolve_grants(tpl, PERMISSIONS)}
    assert granted >= TENANT_LEVEL


@pytest.mark.parametrize("code", [tpl["code"] for tpl in ROLE_TEMPLATES])
def test_grants_are_resolvable(code: str) -> None:
    tpl = next(t for t in ROLE_TEMPLATES if t["code"] == code)
    grants = resolve_grants(tpl, PERMISSIONS)
    assert grants
    assert all(isinstance(cond, dict | type(None)) for _, cond in grants)
