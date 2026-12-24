#!/bin/sh
set -e

log() { echo "[opscraft:entrypoint] $1"; }

log "applying database migrations"
node scripts/migrate.mjs

log "starting OpsCraft on ${HOSTNAME:-0.0.0.0}:${PORT:-3000}"
exec node server.js
