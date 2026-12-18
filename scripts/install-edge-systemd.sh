#!/usr/bin/env bash
# Install + enable the PetirDashboard edge sync systemd timer.
# The service unit is GENERATED from this machine's actual layout (user, repo
# path, venv) — no /opt or special-user assumptions. Override via env vars below.
#
# SAFETY: enables ONLY the selected sync timer. It never stops, restarts, disables, or
# modifies the existing weather-ingest / lightning-ingest services.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EDGE_DIR="${REPO_ROOT}/edge"
UNIT_SRC="${EDGE_DIR}/systemd"
SYSTEMD_DIR="/etc/systemd/system"
UNIT_BASENAME="${PETIR_UNIT_BASENAME:-petir-sync}"

# venv location must match bootstrap-edge.sh (defaults to <repo>/edge/.venv).
PREFIX="${PETIR_EDGE_PREFIX:-${EDGE_DIR}}"
VENV_PY="${PREFIX}/.venv/bin/python"
ENV_FILE="${EDGE_DIR}/.env"
CONTRACTS_PYTHON_DIR="${REPO_ROOT}/packages/contracts/python"
SYNC_LATCH_PATH="${PETIR_SYNC_FAILURE_LATCH_PATH:-${REPO_ROOT}/sync/failure.latch}"

# Service user/group: default to the invoking (non-root) user so the unit runs
# as the same account that owns the repo and the live DB (e.g. pi), not root.
SERVICE_USER="${PETIR_SERVICE_USER:-${SUDO_USER:-$(id -un)}}"
SERVICE_GROUP="${PETIR_SERVICE_GROUP:-$(id -gn "${SERVICE_USER}")}"

log() { printf '[install-edge-systemd] %s\n' "$*"; }
die() { printf '[install-edge-systemd] ERROR: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "must run as root (use sudo)"
[ -f "${UNIT_SRC}/petir-sync.service.tmpl" ] || die "missing ${UNIT_SRC}/petir-sync.service.tmpl"
[ -f "${UNIT_SRC}/petir-sync.timer" ] || die "missing ${UNIT_SRC}/petir-sync.timer"
[ -x "${VENV_PY}" ] || die "venv python not found at ${VENV_PY}; run bootstrap-edge.sh first"
[ -f "${ENV_FILE}" ] || die "env file not found at ${ENV_FILE}; copy edge/.env.example to edge/.env"
[ -d "${CONTRACTS_PYTHON_DIR}" ] || die "contracts python source not found at ${CONTRACTS_PYTHON_DIR}"
id "${SERVICE_USER}" >/dev/null 2>&1 || die "service user does not exist: ${SERVICE_USER}"
install -d -o "${SERVICE_USER}" -g "${SERVICE_GROUP}" -m 0700 "$(dirname "${SYNC_LATCH_PATH}")"

log "generating ${UNIT_BASENAME} units with: User=${SERVICE_USER} Group=${SERVICE_GROUP} WorkingDirectory=${EDGE_DIR}"

# Render the template into the systemd dir, substituting this machine's values.
sed \
  -e "s#__SERVICE_USER__#${SERVICE_USER}#g" \
  -e "s#__SERVICE_GROUP__#${SERVICE_GROUP}#g" \
  -e "s#__EDGE_DIR__#${EDGE_DIR}#g" \
  -e "s#__VENV_PYTHON__#${VENV_PY}#g" \
  -e "s#__ENV_FILE__#${ENV_FILE}#g" \
  -e "s#__CONTRACTS_PYTHON_DIR__#${CONTRACTS_PYTHON_DIR}#g" \
  -e "s#__SYNC_LATCH_PATH__#${SYNC_LATCH_PATH}#g" \
  "${UNIT_SRC}/petir-sync.service.tmpl" > "${SYSTEMD_DIR}/${UNIT_BASENAME}.service"
chmod 0644 "${SYSTEMD_DIR}/${UNIT_BASENAME}.service"

install -m 0644 "${UNIT_SRC}/petir-sync.timer" "${SYSTEMD_DIR}/${UNIT_BASENAME}.timer"
log "installed ${UNIT_BASENAME}.service and ${UNIT_BASENAME}.timer"

systemctl daemon-reload

# Enable + start ONLY the timer. Do not touch any other unit.
systemctl enable --now "${UNIT_BASENAME}.timer"
log "${UNIT_BASENAME}.timer enabled and started"

log "current timer status:"
systemctl status "${UNIT_BASENAME}.timer" --no-pager --lines=0 || true

log "done. The existing ingest services were not modified."
log "Verify a run with: systemctl start ${UNIT_BASENAME}.service && journalctl -u ${UNIT_BASENAME}.service -n 50 --no-pager"
