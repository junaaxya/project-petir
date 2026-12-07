from __future__ import annotations

from petir_contracts import CONTRACT_VERSION
from tests.conftest import NODE_ID, auth_headers, new_db_epoch, new_run_id


def _append_envelope(db_epoch: str, run_id: str) -> dict:
    return {
        "contract_version": CONTRACT_VERSION,
        "node_id": NODE_ID,
        "db_epoch": db_epoch,
        "run_id": run_id,
        "table": "system_events",
        "cursor": {"strategy": "append", "last_edge_id": 0},
        "rows": [
            {
                "edge_id": 7,
                "ts_pi_utc": "2026-12-07T02:31:00Z",
                "level": "info",
                "event_type": "sync_test",
                "message": "receipt test",
                "created_at_utc": "2026-12-07T02:31:00Z",
            }
        ],
    }


def test_node_can_read_only_exact_full_receipt(client):
    epoch = new_db_epoch()
    run_id = new_run_id()
    posted = client.post(
        "/api/ingest/sync-batch",
        json=_append_envelope(epoch, run_id),
        headers=auth_headers(),
    )
    assert posted.status_code == 200, posted.text

    response = client.get(
        f"/api/ingest/sync-receipt/{run_id}/system_events",
        headers=auth_headers(),
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["run_id"] == run_id
    assert body["table"] == "system_events"
    assert body["db_epoch"] == epoch
    assert body["status"] == "accepted"
    assert body["accepted"] == 1
    assert body["rejected"] == []
    assert body["accepted_cursor"] == {
        "strategy": "append",
        "last_edge_id": 7,
        "last_change_seq": None,
    }



def test_identical_retry_is_idempotent_but_changed_payload_conflicts(client, session):
    epoch = new_db_epoch()
    run_id = new_run_id()
    envelope = _append_envelope(epoch, run_id)
    first = client.post("/api/ingest/sync-batch", json=envelope, headers=auth_headers())
    assert first.status_code == 200, first.text

    repeated = client.post(
        "/api/ingest/sync-batch", json=envelope, headers=auth_headers()
    )
    assert repeated.status_code == 200, repeated.text
    assert repeated.json() == first.json()

    from app.models.registry import SyncRun

    run = session.get(SyncRun, run_id)
    assert run.rows_accepted == 1
    assert run.tables_count == 1

    changed = _append_envelope(epoch, run_id)
    changed["rows"][0]["message"] = "changed content"
    conflicting = client.post(
        "/api/ingest/sync-batch", json=changed, headers=auth_headers()
    )
    assert conflicting.status_code == 409
    assert conflicting.json()["error"]["code"] == "RUN_RECEIPT_CONFLICT"



def test_receipt_is_isolated_between_authenticated_nodes(client, session):
    from app.ingest.auth import hash_token
    from app.models.registry import EdgeNode

    epoch = new_db_epoch()
    run_id = new_run_id()
    posted = client.post(
        "/api/ingest/sync-batch",
        json=_append_envelope(epoch, run_id),
        headers=auth_headers(),
    )
    assert posted.status_code == 200, posted.text
    session.add(
        EdgeNode(
            node_id="rpi-test-other",
            name="other test node",
            api_token_hash=hash_token("other-test-token"),
            enabled=True,
        )
    )
    session.commit()

    response = client.get(
        f"/api/ingest/sync-receipt/{run_id}/system_events",
        headers=auth_headers("other-test-token"),
    )
    assert response.status_code == 404


def test_receipt_requires_node_token_and_hides_unknown_run(client):
    run_id = new_run_id()
    unauthenticated = client.get(
        f"/api/ingest/sync-receipt/{run_id}/system_events"
    )
    assert unauthenticated.status_code == 401

    authenticated = client.get(
        f"/api/ingest/sync-receipt/{run_id}/system_events",
        headers=auth_headers(),
    )
    assert authenticated.status_code == 404
