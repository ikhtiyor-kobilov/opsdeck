#!/bin/sh
# OpsDeckBook backup sidecar.
#
# Runs in the postgres:17-alpine image, so pg_dump matches the server, as the
# `backup` service of docker-compose.prod.yml. Each cycle: dump, check that the
# dump is complete, prune old files, optionally copy to S3, sleep.
#
#   PGHOST PGUSER PGPASSWORD PGDATABASE   required, read by pg_dump
#   BACKUP_INTERVAL_HOURS                 default 24
#   BACKUP_RETENTION_DAYS                 default 14
#   BACKUP_DIR                            default /backups
#   BACKUP_S3_BUCKET                      e.g. s3://ops-backups/opsdeckbook
#                                         (needs the aws CLI in the image)
#
#   backup.sh once      a single dump, exits non-zero when it fails
#   backup.sh check     exits non-zero when the newest dump is overdue
set -eu
# Without this a failed pg_dump is hidden behind a successful gzip.
set -o pipefail

BACKUP_DIR="${BACKUP_DIR:-/backups}"
INTERVAL_HOURS="${BACKUP_INTERVAL_HOURS:-24}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

log() { echo "[opsdeckbook:backup] $(date -u +%Y-%m-%dT%H:%M:%SZ) $1"; }

run_backup() {
  file="${BACKUP_DIR}/opsdeckbook-$(date -u +%Y%m%d-%H%M%S).sql.gz"
  partial="${file}.partial"

  # --clean lets the file be restored over an existing database.
  if ! pg_dump --clean --if-exists --no-owner --no-privileges | gzip -9 > "$partial"; then
    log "pg_dump FAILED, nothing was saved"
    rm -f "$partial"
    return 1
  fi
  # pg_dump ends every complete dump with this line; newer versions add an
  # \unrestrict line after it, so look at the last few.
  if ! gunzip -c "$partial" | tail -n 8 | grep -q "PostgreSQL database dump complete"; then
    log "the dump is INCOMPLETE, nothing was saved"
    rm -f "$partial"
    return 1
  fi
  mv "$partial" "$file"
  log "saved ${file} ($(du -h "$file" | cut -f1))"

  if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
    if ! command -v aws >/dev/null 2>&1; then
      log "BACKUP_S3_BUCKET is set but this image has no aws CLI, so the copy was SKIPPED"
    elif aws s3 cp "$file" "${BACKUP_S3_BUCKET}/$(basename "$file")"; then
      log "copied to ${BACKUP_S3_BUCKET}"
    else
      log "S3 copy FAILED, the local file is kept"
    fi
  fi

  # Reached only after a good dump, so a broken database never eats old copies.
  find "$BACKUP_DIR" -name 'opsdeckbook-*.sql.gz' -mtime "+${RETENTION_DAYS}" -delete
}

case "${1:-loop}" in
  once)
    mkdir -p "$BACKUP_DIR"
    run_backup
    ;;
  check)
    # One hour of slack for a slow dump.
    recent="$(find "$BACKUP_DIR" -name 'opsdeckbook-*.sql.gz' -mmin "-$((INTERVAL_HOURS * 60 + 60))" | head -n 1)"
    [ -n "$recent" ]
    ;;
  loop)
    mkdir -p "$BACKUP_DIR"
    log "every ${INTERVAL_HOURS} h into ${BACKUP_DIR}, kept for ${RETENTION_DAYS} days"
    while true; do
      if run_backup; then
        sleep "$((INTERVAL_HOURS * 3600))"
      else
        log "retrying in 10 minutes"
        sleep 600
      fi
    done
    ;;
  *)
    echo "usage: backup.sh [loop|once|check]" >&2
    exit 2
    ;;
esac
