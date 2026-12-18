from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import Mock

from app.ingest.service import _ingest_lock_key, _lock_ingest_identity


def test_ingest_lock_key_is_stable_signed_bigint_and_identity_scoped():
    first = _ingest_lock_key("node-1", "run-1", "system_events")
    assert first == _ingest_lock_key("node-1", "run-1", "system_events")
    assert -(2**63) <= first < 2**63
    assert first != _ingest_lock_key("node-2", "run-1", "system_events")
    assert first != _ingest_lock_key("node-1", "run-2", "system_events")
    assert first != _ingest_lock_key("node-1", "run-1", "power_samples")


def test_postgres_ingest_identity_lock_uses_transaction_advisory_lock():
    session = Mock()
    session.get_bind.return_value = SimpleNamespace(
        dialect=SimpleNamespace(name="postgresql")
    )

    _lock_ingest_identity(session, "node-1", "run-1", "system_events")

    statement, params = session.execute.call_args.args
    assert str(statement) == "SELECT pg_advisory_xact_lock(:lock_key)"
    assert params == {"lock_key": _ingest_lock_key("node-1", "run-1", "system_events")}


def test_non_postgres_test_dialect_skips_postgres_specific_lock():
    session = Mock()
    session.get_bind.return_value = SimpleNamespace(
        dialect=SimpleNamespace(name="sqlite")
    )

    _lock_ingest_identity(session, "node-1", "run-1", "system_events")

    session.execute.assert_not_called()
