#!/usr/bin/env bash
# Install only the read-only PETIR warning heartbeat timer.
# It does not touch sync, collector, GPIO, relay, FORT, audio, speaker, horn, or siren units.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EDGE_DIR="${REPO_ROOT}/edge"
UNIT_SRC="${EDGE_DIR}/systemd"
SYSTEMD_DIR="/etc/systemd/system"
PREFIX="${PETIR_EDGE_PREFIX:-${EDGE_DIR}}"
VENV_PY="${PETIR_EDGE_VENV_PY:-${PREFIX}/.venv/bin/python}"
ENV_FILE="${EDGE_DIR}/.env"
SERVICE_USER="${PETIR_SERVICE_USER:-${SUDO_USER:-$(id -un)}}"
SERVICE_GROUP="${PETIR_SERVICE_GROUP:-$(id -gn "${SERVICE_USER}")}"

log() { printf '[install-warning-status-systemd] %s\n' "$*"; }
die() { printf '[install-warning-status-systemd] ERROR: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "must run as root (use sudo)"
[ -f "${UNIT_SRC}/petir-warning-status.service.tmpl" ] || die "missing heartbeat service template"
[ -f "${UNIT_SRC}/petir-warning-status.timer" ] || die "missing heartbeat timer"
[ -x "${VENV_PY}" ] || die "venv python not found at ${VENV_PY}"
[ -f "${ENV_FILE}" ] || die "env file not found at ${ENV_FILE}"
id "${SERVICE_USER}" >/dev/null 2>&1 || die "service user does not exist: ${SERVICE_USER}"
[ "$(stat -c '%U' "${ENV_FILE}")" = "${SERVICE_USER}" ] || die "env file must be owned by ${SERVICE_USER}"
[ "$(stat -c '%a' "${ENV_FILE}")" = "600" ] || die "env file must have mode 0600"

grep -Eq '^EDGE_WARNING_ACTUATION_ENABLED=false[[:space:]]*$' "${ENV_FILE}" \
  || die "EDGE_WARNING_ACTUATION_ENABLED=false is required"
grep -Eq '^WARNING_STATUS_ENABLED=true[[:space:]]*$' "${ENV_FILE}" \
  || die "WARNING_STATUS_ENABLED=true is required before timer installation"

sed \
  -e "s#__SERVICE_USER__#${SERVICE_USER}#g" \
  -e "s#__SERVICE_GROUP__#${SERVICE_GROUP}#g" \
  -e "s#__EDGE_DIR__#${EDGE_DIR}#g" \
  -e "s#__VENV_PYTHON__#${VENV_PY}#g" \
  -e "s#__ENV_FILE__#${ENV_FILE}#g" \
  "${UNIT_SRC}/petir-warning-status.service.tmpl" > "${SYSTEMD_DIR}/petir-warning-status.service"
install -m 0644 "${UNIT_SRC}/petir-warning-status.timer" "${SYSTEMD_DIR}/petir-warning-status.timer"
chmod 0644 "${SYSTEMD_DIR}/petir-warning-status.service"

systemctl daemon-reload
systemctl enable --now petir-warning-status.timer
log "heartbeat timer enabled; existing petir2-sync and collector units were not modified"
