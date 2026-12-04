import pytest
from app.common.pagination import PaginationMeta, PaginationParams
from app.common.responses import error_response, success_response
from app.common.utils import generate_qr_token, render_template_vars, to_roman_month


def test_to_roman_month_valid() -> None:
    assert to_roman_month(1) == "I"
    assert to_roman_month(4) == "IV"
    assert to_roman_month(9) == "IX"
    assert to_roman_month(12) == "XII"


def test_to_roman_month_invalid() -> None:
    with pytest.raises(ValueError):
        to_roman_month(0)
    with pytest.raises(ValueError):
        to_roman_month(13)


def test_render_template_vars() -> None:
    pattern = "{{SEQ}}/{{DOC_CODE}}/{{UNIT_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}"
    rendered = render_template_vars(
        pattern,
        {
            "SEQ": "001",
            "DOC_CODE": "SK-LAB",
            "UNIT_CODE": "SI",
            "ROMAN_MONTH": "XII",
            "YEAR": 2026,
        },
    )
    assert rendered == "001/SK-LAB/SI/XII/2026"


def test_generate_qr_token_uniqueness() -> None:
    t1 = generate_qr_token()
    t2 = generate_qr_token()
    assert len(t1) >= 24
    assert t1 != t2


def test_pagination_params_and_meta() -> None:
    params = PaginationParams(page=3, per_page=15)
    assert params.offset == 30
    assert params.limit == 15

    meta = PaginationMeta.from_total(page=3, per_page=15, total=47)
    assert meta.total_pages == 4


def test_response_envelopes() -> None:
    ok = success_response(data={"id": 1}, message="Created")
    assert ok["success"] is True
    assert ok["data"] == {"id": 1}

    err = error_response(message="Not found", error_code="NOT_FOUND")
    assert err["success"] is False
    assert err["error_code"] == "NOT_FOUND"
