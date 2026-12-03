# syntax=docker/dockerfile:1
# Build context: repository root.  docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS deps
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @eduorbit/api... --filter @eduorbit/shared

FROM deps AS build
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @eduorbit/shared build && pnpm --filter @eduorbit/api build \
 && pnpm --filter @eduorbit/api deploy --prod --legacy /out \
 && cp -r apps/api/drizzle /out/drizzle

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -S eduorbit && adduser -S eduorbit -G eduorbit && mkdir -p /app/storage && chown eduorbit:eduorbit /app/storage
COPY --from=build /out ./
COPY --from=build /repo/apps/api/dist ./dist
USER eduorbit
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://localhost:4000/api/v1/health || exit 1
# Apply pending migrations, then start. The worker runs from the same image with: node dist/worker.js
CMD ["sh", "-c", "node dist/db/migrate.js && node dist/main.js"]
