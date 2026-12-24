# syntax=docker/dockerfile:1

##########################################################################
# 1. dependencies — cached layer with the lockfile only
##########################################################################
FROM node:22-alpine AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

##########################################################################
# 2. builder — compiles the Next.js standalone bundle
##########################################################################
FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_OUTPUT_STANDALONE=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# DATABASE_URL is only needed at runtime; a placeholder keeps the build hermetic.
ENV DATABASE_URL=postgresql://placeholder:placeholder@localhost:5432/placeholder
RUN npm run build

##########################################################################
# 3. runner — minimal, non-root production image
##########################################################################
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN addgroup -g 1001 -S nodejs && adduser -S opscraft -u 1001

# Standalone server bundle (includes a pruned node_modules with `pg`)
COPY --from=builder --chown=opscraft:nodejs /app/.next/standalone ./
COPY --from=builder --chown=opscraft:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=opscraft:nodejs /app/public ./public

# Boot tooling: migrations, healthcheck, entrypoint and the SQL to apply
COPY --chown=opscraft:nodejs docker/migrate.mjs ./scripts/migrate.mjs
COPY --chown=opscraft:nodejs docker/healthcheck.mjs ./scripts/healthcheck.mjs
COPY --chown=opscraft:nodejs scripts/smoke.mjs ./scripts/smoke.mjs
COPY --chown=opscraft:nodejs docker/entrypoint.sh ./entrypoint.sh
COPY --chown=opscraft:nodejs drizzle ./drizzle

# A checkout made on Windows may carry CRLF, and then the kernel cannot find "/bin/sh\r".
RUN sed -i 's/\r$//' ./entrypoint.sh && chmod +x ./entrypoint.sh && mkdir -p /app/.next/cache && chown -R opscraft:nodejs /app/.next

USER opscraft
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node scripts/healthcheck.mjs

ENTRYPOINT ["./entrypoint.sh"]
