# Image produksi Mastery (Next.js standalone). Lihat DEPLOY.md.
FROM node:24-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml* ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM base AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Hanya untuk build: modul database butuh URL saat diimpor, tapi build tidak menyentuh database
# (semua query dinamis). Nilai sebenarnya diberikan saat container berjalan.
RUN DATABASE_URL=postgres://build:build@localhost:5432/build pnpm build

FROM node:24-slim AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 MIGRATE_ON_START=1
RUN groupadd --system --gid 1001 mastery && useradd --system --uid 1001 --gid mastery mastery
COPY --from=build --chown=mastery:mastery /app/.next/standalone ./
COPY --from=build --chown=mastery:mastery /app/.next/static ./.next/static
COPY --from=build --chown=mastery:mastery /app/drizzle ./drizzle
USER mastery
EXPOSE 3000
STOPSIGNAL SIGTERM
CMD ["node", "server.js"]
