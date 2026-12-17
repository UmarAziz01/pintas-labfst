import pathlib
p = pathlib.Path("tests/unit/test_audit_and_outbox.py")
s = p.read_text()
old = '''        if key is not None and hasattr(clause, "operator"):
            found.append((key, clause.right, clause.operator))
'''
new = '''        operator = getattr(clause, "operator", None)
        if key is not None and operator is not None:
            found.append((key, _unwrap(clause.right), _operator_name(operator)))
'''
assert old in s
s = s.replace(old, new)
helper = '''def _unwrap(value):
    """Ambil nilai sebenarnya dari bind parameter SQLAlchemy."""
    if isinstance(value, (list, tuple, set)):
        return [_unwrap(item) for item in value]
    return getattr(value, "value", value)


def _operator_name(operator) -> str:
    """Normalisasi operator SQLAlchemy menjadi nama sederhana."""
    name = getattr(operator, "__name__", "") or str(operator)
    name = name.removesuffix("_op")
    return {"in": "in_", "notin": "not_in", "is": "is_"}.get(name, name)


def _extract_filters(stmt)'''
s = s.replace("def _extract_filters(stmt)", helper, 1)
s = s.replace("from sqlalchemy import Column\n", "")
p.write_text(s)
print("patched")
