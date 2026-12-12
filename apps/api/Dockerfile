# Build from the repo root:  docker build -f apps/api/Dockerfile -t rentgo-api .
FROM node:20-slim AS build
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/* && corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm install --frozen-lockfile --filter @rentgo/api... && pnpm --filter @rentgo/shared build && pnpm --filter @rentgo/api build

FROM node:20-slim
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/* && corepack enable
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app /app
EXPOSE 3000
# Apply migrations, then start. Seed manually: pnpm --filter @rentgo/api prisma db seed
CMD ["sh", "-c", "pnpm --filter @rentgo/api exec prisma migrate deploy && node apps/api/dist/main.js"]
