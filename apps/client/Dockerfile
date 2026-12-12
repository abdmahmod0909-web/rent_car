# Build from the repo root:  docker build -f apps/client/Dockerfile -t rentgo-web .
FROM node:20-slim AS build
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/client apps/client
RUN pnpm install --frozen-lockfile --filter @rentgo/client... && pnpm --filter @rentgo/shared build && pnpm --filter @rentgo/client exec vite build

FROM nginx:1.27-alpine
COPY apps/client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/client/dist /usr/share/nginx/html
EXPOSE 80
