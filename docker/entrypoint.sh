#!/bin/sh
set -e

log() { echo "[opsdeckbook:entrypoint] $1"; }

log "applying database migrations"
node scripts/migrate.mjs

log "starting OpsDeckBook on ${HOSTNAME:-0.0.0.0}:${PORT:-3000}"
exec node server.js
