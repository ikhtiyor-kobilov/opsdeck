#!/bin/sh
# OpsDeckBook — automated backup sidecar.
#
# Runs inside the `postgres:17-alpine` image (so pg_dump matches the server
# version exactly) as the `backup` service in docker-compose.prod.yml. Loops
# forever: dump -> gzip -> prune by retention -> optional S3-compatible
# upload -> sleep.
#
# Required:
#   PGHOST, PGUSER, PGPASSWORD, PGDATABASE   (standard pg_dump env vars)
#
# Optional:
#   BACKUP_INTERVAL_HOURS   default 24
#   BACKUP_RETENTION_DAYS   default 14   (local files older than this are deleted)
#   BACKUP_DIR              default /backups
#   BACKUP_S3_BUCKET        e.g. s3://ops-backups/opsdeckbook  (requires `aws` CLI
#                           baked into a custom image, or mount it in; skipped
#                           silently when unset or `aws` is not on PATH)
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
INTERVAL_HOURS="${BACKUP_INTERVAL_HOURS:-24}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

log() { echo "[opsdeckbook:backup] $(date -u +%Y-%m-%dT%H:%M:%SZ) $1"; }

mkdir -p "$BACKUP_DIR"

run_backup() {
  local ts file
  ts="$(date -u +%Y%m%d-%H%M%S)"
  file="${BACKUP_DIR}/opsdeckbook-${ts}.sql.gz"

  log "starting dump -> ${file}"
  if pg_dump --no-owner --no-privileges | gzip -9 > "${file}.partial"; then
    mv "${file}.partial" "${file}"
    log "dump ok ($(du -h "${file}" | cut -f1))"
  else
    log "pg_dump FAILED, removing partial file"
    rm -f "${file}.partial"
    return 1
  fi

  if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
    if command -v aws >/dev/null 2>&1; then
      log "uploading to ${BACKUP_S3_BUCKET}"
      aws s3 cp "${file}" "${BACKUP_S3_BUCKET}/$(basename "${file}")" \
        || log "S3 upload FAILED (dump is still kept locally)"
    else
      log "BACKUP_S3_BUCKET is set but 'aws' CLI is not on PATH — skipping upload. " \
        "Build a custom backup image with awscli installed, or mount a rclone/mc binary."
    fi
  fi

  log "pruning local dumps older than ${RETENTION_DAYS}d"
  find "$BACKUP_DIR" -name 'opsdeckbook-*.sql.gz' -mtime "+${RETENTION_DAYS}" -delete
}

log "backup sidecar up — every ${INTERVAL_HOURS}h, keeping ${RETENTION_DAYS}d locally, dir=${BACKUP_DIR}"

# Run once immediately on boot, then on the interval.
while true; do
  run_backup || log "backup cycle failed, will retry next interval"
  sleep "$((INTERVAL_HOURS * 3600))"
done
