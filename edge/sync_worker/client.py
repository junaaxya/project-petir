from __future__ import annotations

import hashlib
import json
import time
from typing import Any

import httpx
from petir_contracts import CONTRACT_VERSION, SyncBatchEnvelope, SyncBatchResponse

from sync_worker.config import Config


class DeadlineExceededError(Exception):
    """Run budget elapsed before an operation can establish its outcome."""


class RetriableError(Exception):
    pass


class AmbiguousBatchError(RetriableError):
    pass


class ReconciliationError(Exception):
    """A receipt cannot safely prove the outcome of an ambiguous POST."""


class ReceiptUnavailableError(ReconciliationError):
    """Receipt lookup is temporarily unavailable or has no receipt yet."""


class ReceiptNotFoundError(ReceiptUnavailableError):
    """An authenticated receipt lookup authoritatively returned HTTP 404."""


class ReceiptIntegrityError(ReconciliationError):
    """Receipt identity or ACK content conflicts with the immutable envelope."""


class ReceiptLookupFatalError(ReconciliationError):
    """Receipt lookup was authoritatively rejected (for example, bad auth)."""


class FatalBatchError(Exception):
    def __init__(
        self,
        status_code: int,
        body: str,
        *,
        accepted_cursor: int | None = None,
    ) -> None:
        super().__init__(f"fatal batch error {status_code}: {body}")
        self.status_code = status_code
        self.body = body
        self.accepted_cursor = accepted_cursor


class BackpressureError(Exception):
    pass


def _request_digest(envelope: dict[str, Any]) -> str:
    """Hash the same contract-normalized representation used by the server."""
    canonical = SyncBatchEnvelope.model_validate(envelope).model_dump(mode="json")
    encoded = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode(
        "utf-8"
    )
    return hashlib.sha256(encoded).hexdigest()


class SyncClient:
    def __init__(self, config: Config, client: httpx.Client | None = None) -> None:
        self._config = config
        self._client = client or httpx.Client(timeout=config.request_timeout_s)

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._config.node_token}"}

    def _request_timeout(self, deadline_at: float | None) -> float:
        """Return a per-request timeout bounded by this run's remaining budget."""
        if deadline_at is None:
            return self._config.request_timeout_s
        remaining = deadline_at - time.monotonic()
        if remaining <= 0:
            raise DeadlineExceededError("sync run deadline exhausted")
        return min(self._config.request_timeout_s, remaining)

    def post_batch(
        self, envelope: dict[str, Any], *, deadline_at: float | None = None
    ) -> SyncBatchResponse:
        attempt = 0
        while True:
            attempt += 1
            try:
                resp = self._client.post(
                    self._config.sync_batch_url,
                    json=envelope,
                    headers=self._headers(),
                    timeout=self._request_timeout(deadline_at),
                )
            except TimeoutError as exc:
                raise RetriableError("sync run deadline exhausted") from exc
            except httpx.TimeoutException as exc:
                # A timeout can occur after the server commits the envelope but
                # before the ACK reaches us. Never replay that POST blindly.
                raise AmbiguousBatchError("request outcome is ambiguous") from exc
            except httpx.TransportError as exc:
                # httpx groups read/write/protocol failures here; each may occur
                # after the server has committed the envelope. Fail closed rather
                # than replaying a possibly committed POST.
                raise AmbiguousBatchError("request outcome is ambiguous") from exc

            if resp.status_code == 200:
                try:
                    parsed = SyncBatchResponse.model_validate(resp.json())
                except (TypeError, ValueError) as exc:
                    raise FatalBatchError(
                        200, "invalid ACK: malformed response"
                    ) from exc
                self._validate_ack(envelope, parsed)
                return parsed
            if resp.status_code == 429:
                raise BackpressureError("server requested backpressure (429)")
            if 500 <= resp.status_code < 600:
                if attempt > self._config.max_retries:
                    raise RetriableError(f"server {resp.status_code}")
                self._sleep(attempt, deadline_at)
                continue
            raise FatalBatchError(resp.status_code, "HTTP request failed")

    def reconcile_ambiguous_batch(
        self, envelope: dict[str, Any], *, deadline_at: float | None = None
    ) -> SyncBatchResponse:
        """Read an immutable receipt; never replay an ambiguous POST here.

        A lost POST ACK can be followed by a briefly unavailable receipt route.
        Retrying only this GET is safe: it cannot create a duplicate ingest. The
        retries remain bounded by both the configured retry count and deadline.
        """
        run_id = str(envelope.get("run_id", ""))
        table = str(envelope.get("table", ""))
        db_epoch = str(envelope.get("db_epoch", ""))
        if not run_id or not table or not db_epoch:
            raise ReceiptIntegrityError("receipt request lacks batch identity")
        try:
            expected_digest = _request_digest(envelope)
        except (TypeError, ValueError) as exc:
            raise ReceiptIntegrityError("pending envelope violates contract") from exc
        attempt = 0
        while True:
            attempt += 1
            try:
                resp = self._client.get(
                    f"{self._config.sync_receipt_url}/{run_id}/{table}",
                    headers=self._headers(),
                    timeout=self._request_timeout(deadline_at),
                )
            except TimeoutError as exc:
                if attempt > self._config.max_retries:
                    raise ReceiptUnavailableError(
                        "receipt lookup deadline exhausted"
                    ) from exc
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                if attempt > self._config.max_retries:
                    raise ReceiptUnavailableError("receipt lookup unavailable") from exc
            else:
                if resp.status_code == 200:
                    break
                if resp.status_code not in {404, 408, 425, 429} and not (
                    500 <= resp.status_code < 600
                ):
                    raise ReceiptLookupFatalError(
                        f"receipt lookup rejected with HTTP {resp.status_code}"
                    )
                if attempt > self._config.max_retries:
                    if resp.status_code == 404:
                        raise ReceiptNotFoundError("receipt not found")
                    raise ReceiptUnavailableError("receipt temporarily unavailable")
            try:
                self._sleep(attempt, deadline_at)
            except DeadlineExceededError as exc:
                raise ReceiptUnavailableError(
                    "receipt reconciliation deadline exhausted"
                ) from exc
        try:
            body = resp.json()
            if not isinstance(body, dict):
                raise TypeError("receipt must be an object")
            if (
                str(body.get("run_id")) != run_id
                or body.get("table") != table
                or str(body.get("db_epoch")) != db_epoch
                or body.get("request_digest") != expected_digest
            ):
                raise ValueError("receipt identity mismatch")
            response = SyncBatchResponse.model_validate(
                {
                    "run_id": body["run_id"],
                    "table": body["table"],
                    "status": body["status"],
                    "accepted": body["accepted"],
                    "rejected": body["rejected"],
                    "accepted_cursor": body["accepted_cursor"],
                    "server_contract_version": CONTRACT_VERSION,
                }
            )
        except (KeyError, TypeError, ValueError) as exc:
            raise ReceiptIntegrityError("receipt is malformed") from exc
        try:
            self._validate_ack(envelope, response)
        except FatalBatchError as exc:
            raise ReceiptIntegrityError("receipt does not prove full batch") from exc
        return response

    @staticmethod
    def _validate_ack(envelope: dict[str, Any], response: SyncBatchResponse) -> None:
        expected_run_id = str(envelope.get("run_id", ""))
        expected_table = str(envelope.get("table", ""))
        expected_strategy = str(envelope.get("cursor", {}).get("strategy", ""))
        server_major = response.server_contract_version.split(".", 1)[0]
        client_major = CONTRACT_VERSION.split(".", 1)[0]

        if str(response.run_id) != expected_run_id:
            raise FatalBatchError(200, "invalid ACK: run_id mismatch")
        if response.table.value != expected_table:
            raise FatalBatchError(200, "invalid ACK: table mismatch")
        if server_major != client_major:
            raise FatalBatchError(200, "invalid ACK: contract major mismatch")
        if response.accepted_cursor.strategy is None or (
            response.accepted_cursor.strategy.value != expected_strategy
        ):
            raise FatalBatchError(200, "invalid ACK: cursor strategy mismatch")

        cursor_field = (
            "last_edge_id" if expected_strategy == "append" else "last_change_seq"
        )
        sent_cursor = envelope.get("cursor", {}).get(cursor_field)
        accepted_cursor = getattr(response.accepted_cursor, cursor_field)
        if (
            sent_cursor is not None
            and accepted_cursor is not None
            and accepted_cursor < sent_cursor
        ):
            raise FatalBatchError(
                200,
                "invalid ACK: cursor regression",
                accepted_cursor=accepted_cursor,
            )
        row_cursor_field = "edge_id" if expected_strategy == "append" else "change_seq"
        row_cursor_values: list[int] = []
        for row in envelope.get("rows", []):
            if not isinstance(row, dict):
                continue
            value = row.get(row_cursor_field)
            if isinstance(value, int) and not isinstance(value, bool):
                row_cursor_values.append(value)
        if not row_cursor_values:
            raise FatalBatchError(200, "invalid ACK: batch cursor unavailable")
        if accepted_cursor is None:
            raise FatalBatchError(200, "invalid ACK: accepted cursor missing")
        if accepted_cursor != max(row_cursor_values):
            raise FatalBatchError(
                200,
                "invalid ACK: cursor does not match batch",
                accepted_cursor=accepted_cursor,
            )
        row_count = len(envelope.get("rows", []))
        if response.accepted > row_count:
            raise FatalBatchError(200, "invalid ACK: accepted count exceeds batch")
        if any(item.index >= row_count for item in response.rejected):
            raise FatalBatchError(200, "invalid ACK: rejected index outside batch")
        rejected_indexes = {item.index for item in response.rejected}
        if len(rejected_indexes) != len(response.rejected):
            raise FatalBatchError(200, "invalid ACK: duplicate rejected index")
        if response.accepted + len(response.rejected) != row_count:
            raise FatalBatchError(200, "invalid ACK: row counts do not cover batch")

    def _sleep(self, attempt: int, deadline_at: float | None = None) -> None:
        delay = min(
            self._config.backoff_base_s * (2 ** (attempt - 1)),
            self._config.backoff_cap_s,
        )
        if deadline_at is not None and time.monotonic() + delay >= deadline_at:
            raise DeadlineExceededError("sync run deadline exhausted")
        time.sleep(delay)

    def close(self) -> None:
        self._client.close()
