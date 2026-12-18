from __future__ import annotations

import hashlib
import json
from copy import deepcopy
from dataclasses import replace

import httpx
import pytest
from petir_contracts import SyncBatchEnvelope
from sync_worker.client import (
    DeadlineExceededError,
    FatalBatchError,
    ReceiptLookupFatalError,
    ReceiptNotFoundError,
    ReceiptUnavailableError,
    SyncClient,
)
from sync_worker.config import Config

RUN_ID = "11111111-1111-4111-8111-111111111111"


def _config() -> Config:
    return Config(
        server_url="https://petir2.invalid",
        node_id="rpi-test-01",
        node_token="test-token",
        edge_db_path=":memory:",
        request_timeout_s=1,
        max_retries=0,
        backoff_base_s=0,
        backoff_cap_s=0,
    )


def _envelope() -> dict:
    return {
        "contract_version": "2.1.0",
        "node_id": "rpi-test-01",
        "db_epoch": "22222222-2222-4222-8222-222222222222",
        "run_id": RUN_ID,
        "table": "system_events",
        "cursor": {"strategy": "append", "last_edge_id": 10},
        "rows": [{"edge_id": 11, "created_at_utc": "2026-01-01T00:00:00Z"}],
        "run": {
            "sequence": 1,
            "started_at_utc": "2026-01-01T00:00:00Z",
        },
    }


def _ack() -> dict:
    return {
        "server_contract_version": "2.1.0",
        "run_id": RUN_ID,
        "table": "system_events",
        "status": "accepted",
        "accepted": 1,
        "rejected": [],
        "accepted_cursor": {"strategy": "append", "last_edge_id": 11},
    }


def _client_for(payload: dict) -> SyncClient:
    transport = httpx.MockTransport(
        lambda request: httpx.Response(200, json=payload, request=request)
    )
    return SyncClient(_config(), httpx.Client(transport=transport))


def _server_request_digest(envelope: dict) -> str:
    canonical = SyncBatchEnvelope.model_validate(envelope).model_dump(mode="json")
    return hashlib.sha256(
        json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def test_post_batch_accepts_matching_ack():
    client = _client_for(_ack())
    try:
        response = client.post_batch(_envelope())
    finally:
        client.close()
    assert response.accepted == 1
    assert response.accepted_cursor.last_edge_id == 11


def test_request_timeout_is_capped_by_remaining_run_budget(monkeypatch):
    config = replace(_config(), request_timeout_s=60.0)
    client = SyncClient(
        config,
        httpx.Client(
            transport=httpx.MockTransport(
                lambda request: httpx.Response(200, json=_ack(), request=request)
            )
        ),
    )
    monkeypatch.setattr("sync_worker.client.time.monotonic", lambda: 100.0)
    try:
        assert client._request_timeout(115.0) == 15.0
        assert client._request_timeout(250.0) == 60.0
        with pytest.raises(DeadlineExceededError, match="sync run deadline exhausted"):
            client._request_timeout(100.0)
    finally:
        client.close()


def test_post_batch_passes_remaining_run_budget_to_httpx(monkeypatch):
    seen_timeouts: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_timeouts.append(request.extensions["timeout"]["read"])
        return httpx.Response(200, json=_ack(), request=request)

    config = replace(_config(), request_timeout_s=60.0)
    client = SyncClient(config, httpx.Client(transport=httpx.MockTransport(handler)))
    monkeypatch.setattr("sync_worker.client.time.monotonic", lambda: 100.0)
    try:
        assert client.post_batch(_envelope(), deadline_at=115.0).accepted == 1
    finally:
        client.close()
    assert seen_timeouts == [15.0]


def test_reconcile_ambiguous_batch_retries_read_only_receipt_then_accepts():
    attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return httpx.Response(404, request=request)
        body = _ack()
        body["db_epoch"] = _envelope()["db_epoch"]
        body["request_digest"] = _server_request_digest(_envelope())
        return httpx.Response(200, json=body, request=request)

    config = replace(_config(), max_retries=1, backoff_base_s=0, backoff_cap_s=0)
    client = SyncClient(config, httpx.Client(transport=httpx.MockTransport(handler)))
    try:
        response = client.reconcile_ambiguous_batch(_envelope())
    finally:
        client.close()
    assert attempts == 2
    assert response.accepted == 1


def test_receipt_digest_uses_contract_normalization_not_raw_json():
    envelope = _envelope()
    raw_digest = hashlib.sha256(
        json.dumps(envelope, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()
    canonical_digest = _server_request_digest(envelope)
    assert raw_digest != canonical_digest

    body = _ack()
    body["db_epoch"] = envelope["db_epoch"]
    body["request_digest"] = canonical_digest
    client = _client_for(body)
    try:
        assert client.reconcile_ambiguous_batch(envelope).accepted == 1
    finally:
        client.close()


def test_reconcile_does_not_treat_auth_failure_as_a_retryable_missing_receipt():
    attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(401, request=request)

    client = SyncClient(_config(), httpx.Client(transport=httpx.MockTransport(handler)))
    try:
        with pytest.raises(ReceiptLookupFatalError, match="HTTP 401"):
            client.reconcile_ambiguous_batch(_envelope())
    finally:
        client.close()
    assert attempts == 1


@pytest.mark.parametrize(
    ("status_code", "expected_error"),
    [(404, ReceiptNotFoundError), (503, ReceiptUnavailableError)],
)
def test_reconcile_distinguishes_authoritative_absence_from_outage(
    status_code, expected_error
):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code, request=request)

    client = SyncClient(
        replace(_config(), max_retries=0),
        httpx.Client(transport=httpx.MockTransport(handler)),
    )
    try:
        with pytest.raises(expected_error):
            client.reconcile_ambiguous_batch(_envelope())
    finally:
        client.close()


@pytest.mark.parametrize(
    ("path", "value"),
    [
        (("run_id",), "33333333-3333-4333-8333-333333333333"),
        (("table",), "lightning_events"),
        (("server_contract_version",), "3.0.0"),
        (("accepted_cursor", "strategy"), "summary"),
        (("accepted_cursor", "last_edge_id"), 9),
        (("accepted_cursor", "last_edge_id"), 12),
        (("accepted_cursor", "last_edge_id"), None),
        (("accepted",), 2),
        (("accepted",), 0),
    ],
)
def test_post_batch_rejects_mismatched_ack(path, value):
    payload = deepcopy(_ack())
    target = payload
    for key in path[:-1]:
        target = target[key]
    target[path[-1]] = value

    client = _client_for(payload)
    try:
        with pytest.raises(FatalBatchError, match="invalid ACK"):
            client.post_batch(_envelope())
    finally:
        client.close()


def test_post_batch_rejects_out_of_range_rejection_index():
    payload = _ack()
    payload["accepted"] = 0
    payload["rejected"] = [{"index": 1, "reason": "bad"}]

    client = _client_for(payload)
    try:
        with pytest.raises(FatalBatchError, match="outside batch"):
            client.post_batch(_envelope())
    finally:
        client.close()


def test_post_batch_rejects_summary_cursor_outside_batch():
    envelope = _envelope()
    envelope["table"] = "weather_minute_summary"
    envelope["cursor"] = {"strategy": "summary", "last_change_seq": 20}
    envelope["rows"] = [{"change_seq": 21, "minute_utc": "2026-01-01T00:00:00Z"}]

    payload = _ack()
    payload["table"] = "weather_minute_summary"
    payload["accepted_cursor"] = {
        "strategy": "summary",
        "last_change_seq": 22,
    }

    client = _client_for(payload)
    try:
        with pytest.raises(FatalBatchError, match="cursor does not match batch"):
            client.post_batch(envelope)
    finally:
        client.close()


def test_post_batch_requires_ack_cursor_to_match_maximum_row_not_start_cursor():
    envelope = _envelope()
    envelope["rows"] = [
        {"edge_id": 11, "created_at_utc": "2026-01-01T00:00:00Z"},
        {"edge_id": 14, "created_at_utc": "2026-01-01T00:00:01Z"},
    ]
    payload = _ack()
    payload["accepted"] = 2
    payload["accepted_cursor"]["last_edge_id"] = 11

    client = _client_for(payload)
    try:
        with pytest.raises(FatalBatchError, match="cursor does not match batch"):
            client.post_batch(envelope)
    finally:
        client.close()
