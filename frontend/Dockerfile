# ── Stage 1: Dependencies ─────────────────────────────────────────────────────
FROM node:20-alpine AS deps

WORKDIR /app

# Copy package manifests only — preserves layer cache
COPY package.json package-lock.json ./

# Install ALL deps including devDependencies (ADR-003):
# TypeScript, Tailwind, @types/* are needed by the Next.js compiler in Stage 2.
# The runner stage copies only .next/standalone — no node_modules at runtime.
RUN npm ci

# ── Stage 2: Builder ──────────────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Bring in fully-installed node_modules from deps stage
COPY --from=deps /app/node_modules ./node_modules

# Copy all application source
COPY . .

# NEXT_PUBLIC_* vars are baked into the JS bundle at npm run build time.
# They MUST be passed as --build-arg at docker build invocation (ADR-002).
# They CANNOT be changed at container runtime — they are static in the bundle.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_APP_URL

ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL

# DATABASE_URL is a server-side secret injected at runtime by Kubernetes Secrets.
# It is declared here ONLY as a safety net in case any server component or API
# route still reads it at build time. Pass a real or placeholder value via
# --build-arg DATABASE_URL="..." at docker build invocation.
# It is NOT present in the final runner stage image.
ARG DATABASE_URL
ENV DATABASE_URL=$DATABASE_URL

# Build Next.js app (requires output: 'standalone' in next.config.ts — T002)
RUN npm run build

# ── Stage 3: Runner ───────────────────────────────────────────────────────────
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
# Next.js standalone server reads HOSTNAME to decide which interface to bind.
# Without this it defaults to 127.0.0.1 (loopback only), so kubectl port-forward
# and any external traffic gets "Connection refused".
# 0.0.0.0 = listen on all interfaces inside the container.
ENV HOSTNAME "0.0.0.0"

# Copy standalone server bundle (self-contained — no node_modules needed at runtime)
COPY --from=builder /app/.next/standalone ./

# Copy compiled static assets (CSS, JS chunks, fonts, images)
COPY --from=builder /app/.next/static ./.next/static

# Copy public directory (SVGs, favicons, robots.txt)
COPY --from=builder /app/public ./public

EXPOSE 3000

# Runtime secrets (DATABASE_URL, BETTER_AUTH_SECRET) injected by
# Kubernetes Secrets at pod start — NOT baked into this image.
CMD ["node", "server.js"]
