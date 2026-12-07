# Production image for the SHIFTS web app (Next.js + Payload). Used from Phase 7 on;
# local development runs `pnpm dev` through docker-compose.yml instead.
FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat && corepack enable

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Payload needs these at build time only to load its config; real values come at runtime.
RUN DATABASE_URL=postgres://build:build@localhost:5432/build PAYLOAD_SECRET=build-only pnpm build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
# Pending migrations run automatically on start (prodMigrations in payload.config.ts).
CMD ["node", "server.js"]
