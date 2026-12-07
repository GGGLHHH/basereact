# Frontend SSR server — TanStack Start + Nitro (node-server preset).
# `vite build` emits a self-contained .output/server/index.mjs that bundles server
# deps, serves .output/public static assets, and listens on $PORT. One `node` command.
#
# NOTE: /api is NOT handled here. The vite `/api → :8137` proxy is dev-only; in
# production route /api → the baserust backend with an external reverse proxy
# (nginx/traefik/ingress) in front of this container.

# --- builder: install deps + build (offline; codegen is dev-only) ---
FROM node:24-slim AS builder
WORKDIR /app
ENV CI=1
# Optional npm registry mirror (passed by baserust-stack scripts/prod/build.sh when
# BUILD_MIRROR=cn). Empty = the public registry; plain `docker build` is unaffected.
ARG NPM_REGISTRY=
ENV COREPACK_NPM_REGISTRY=${NPM_REGISTRY:-https://registry.npmjs.org}
RUN if [ -n "$NPM_REGISTRY" ]; then npm config set registry "$NPM_REGISTRY"; fi
# pnpm version comes from package.json "packageManager" (same as CI and local).
RUN corepack enable

# Lockfile-first so the deps layer caches across source-only changes.
# pnpm-workspace.yaml 也放在这一层:它是 pnpm 的配置(trustPolicy、minimumReleaseAge 豁免、
# onlyBuiltDependencies)。装依赖时没有它,这些策略不生效;等后面 COPY . . 才把它带进来,pnpm 发现
# 配置变了,`pnpm run build` 就要先联网把整份 lockfile 重新校验一遍 —— 每次构建多花几十秒,
# 而且这一步在源码层之后,吃不到层缓存。
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm --version && pnpm install --frozen-lockfile

COPY . .
# 前端版本号,随错误上报带给后端(baserust-stack 的 build.sh 传前端仓库的提交号;不传就不带)
ARG APP_RELEASE=
ENV VITE_APP_RELEASE=$APP_RELEASE
# openapi codegen only runs on `vite dev` (command === 'serve'); `vite build`
# compiles the committed src/generated/* — no backend needed at build time.
RUN pnpm run build

# --- runner: distroless (smallest + hardened) ---
# node runtime only — no shell, no package manager, runs as nonroot (uid 65532).
# Safe here: .output is pure JS with zero native .node addons (Nitro bundles deps
# into the server .mjs). ENTRYPOINT is already `node`, so CMD is just the script.
FROM gcr.io/distroless/nodejs24-debian12:nonroot AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

# .output bundles the server, its node_modules, and the public/ static assets.
COPY --from=builder /app/.output ./.output

EXPOSE 3000
CMD [".output/server/index.mjs"]
