# Production images for the SHIFTS web app (Next.js + Payload). Used from Phase 7 on;
# local development runs `pnpm dev` through docker-compose.yml instead.
#
# Build from the repo root, so the image can include content/ (survey, results text and the
# feedback prompts, which the app reads at run time):
#   docker build -f web/Dockerfile -t shifts-web .                  # the app server
#   docker build -f web/Dockerfile --target tools -t shifts-tools .  # one-off scripts
FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat && corepack enable
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0

FROM base AS deps
WORKDIR /app
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY web/ .
ENV NEXT_TELEMETRY_DISABLED=1
# Payload needs these at build time only to load its config; real values come at runtime.
RUN DATABASE_URL=postgres://build:build@localhost:5432/build PAYLOAD_SECRET=build-only pnpm build

# Full source and dependencies, for the pnpm scripts the slim app image can't run:
# bucket, seed, seed:survey, seed:results, library:restore, library:retrieval-test, ...
#   docker compose run --rm tools pnpm seed:survey
FROM builder AS tools
COPY content /content
ENV CONTENT_DIR=/content NEXT_TELEMETRY_DISABLED=1
CMD ["pnpm", "run"]

# The app server (default target: keep this stage last).
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 CONTENT_DIR=/content
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --chown=nextjs:nodejs content /content
USER nextjs
EXPOSE 3000
# Pending migrations run automatically on start (prodMigrations in payload.config.ts).
CMD ["node", "server.js"]
