# Tasks 014 — Phase IV Advance: Local Kubernetes Deployment

```
Tasks Number:     014
Version:          1.0.0
Status:           READY FOR EXECUTION
Created:          2026-03-12
Plan Ref:         specs/014-phase4-advance-deployment/plan.md v1.0.0
Spec Ref:         specs/014-phase4-advance-deployment/spec.md v1.0.0
Constitution Ref: .specify/memory/constitution.md v2.0.0
Workflow:         Spec-Kit Plus (Spec → Plan → Tasks → Implement)
```

---

## Task Conventions

```
[T-ID]  PHASE · TITLE
Status: [ ] Pending | [~] In Progress | [x] Done | [!] Blocked
File:   exact path to create or modify
Tool:   primary AIOps tool (Gordon / kubectl-ai / Kagent / CLI)
Alt:    fallback tool or command if primary unavailable
Needs:  task IDs that must complete first (hard dependencies)
ADR:    linked Architecture Decision Record (if applicable)
```

**Constitutional locks** — tasks marked `🔒` touch constitutionally frozen files.
They are listed for visibility only; their content must NOT be changed beyond what the plan specifies.

---

## Architecture Decision Records (ADRs)

> ADRs are recorded before tasks begin. They document WHY key decisions were made,
> preventing future agents from reversing them without a documented rationale.

---

### ADR-001 — Both Services Exposed as NodePort (not ClusterIP for Backend)

```
Status:   ACCEPTED
Date:     2026-03-12
Deciders: Claude Code Agent + Human Principal
```

**Context:**
The spec initially described the backend service as ClusterIP (internal-only). However,
`NEXT_PUBLIC_API_URL` is baked into the frontend JS bundle at `docker build` time. This URL
is called directly by the user's **browser** — not from inside the cluster. A ClusterIP address
(`10.x.x.x`) is unreachable from outside the cluster.

**Decision:**
Both `todo-backend-svc` and `todo-frontend-svc` use `type: NodePort`.
- Backend NodePort: **30800** (fixed for predictable URL)
- Frontend NodePort: **30300** (fixed for predictable URL)

**Consequences:**
- Browser can reach both services via `http://<minikube-ip>:<nodeport>`
- Backend NodePort URL must be known BEFORE the frontend image is built (see ADR-002)
- In Phase 5 (cloud), this changes to LoadBalancer or Ingress

**Rejected alternatives:**
- ClusterIP backend + Ingress: Adds Ingress complexity not needed for local K8s
- LoadBalancer: Requires `minikube tunnel` running in background

---

### ADR-002 — Backend Must Deploy Before Frontend Image Is Built

```
Status:   ACCEPTED
Date:     2026-03-12
Deciders: Claude Code Agent + Human Principal
```

**Context:**
`NEXT_PUBLIC_API_URL` is a Next.js public environment variable. Next.js inlines it into the
compiled JavaScript bundle at `npm run build` time. It cannot be changed at container runtime
via K8s env vars or ConfigMaps — it is a static string inside the JS files.

**Decision:**
Enforce strict execution order:
1. Start Minikube (Phase C)
2. Build and deploy **backend** Helm release (Phase E, step E2)
3. Wait for backend to be `Ready` and get its NodePort URL (Phase E, step E3)
4. **THEN** build the frontend Docker image with `--build-arg NEXT_PUBLIC_API_URL=<url>` (Phase E, step E4)
5. Helm upgrade to roll out frontend (Phase E, step E5)

**Consequences:**
- The frontend image must be rebuilt whenever the backend's NodePort changes
- The Kagent workflow encodes this ordering as step dependencies
- Task T034 has a hard dependency on T033 (backend ready)

**Rejected alternatives:**
- Build frontend with `localhost` URL: Works for local dev, breaks in K8s (browser calls would fail)
- Runtime URL injection: Next.js `NEXT_PUBLIC_*` vars cannot be runtime-injected

---

### ADR-003 — Frontend Dockerfile Stage 1 Uses `npm ci` (Not `--only=production`)

```
Status:   ACCEPTED
Date:     2026-03-12
Deciders: Claude Code Agent
```

**Context:**
The spec's Dockerfile sketch showed `npm ci --only=production` in Stage 1 (deps).
This would exclude devDependencies from `node_modules`.

**Problem:**
The builder stage (Stage 2) runs `npm run build`, which invokes the Next.js compiler.
This compiler requires devDependencies:
- `typescript` — TypeScript transpilation
- `tailwindcss` + `@tailwindcss/postcss` — CSS compilation
- `@types/*` — Type checking
- `eslint-config-next` — Lint during build

Without these, `npm run build` exits with `MODULE_NOT_FOUND` errors.

**Decision:**
Stage 1 (deps) uses `npm ci` (installs ALL deps including devDeps).
Stage 3 (runner) copies only `.next/standalone` — no `node_modules` at all.
Final image is lean despite installing devDeps in the build stage.

**Consequences:**
- Build stage is ~800MB (with devDeps) — acceptable as an intermediate stage
- Runner stage is ~200MB (standalone only) — production efficient

---

### ADR-004 — uv Installed via `pip` in Docker Builder Stage

```
Status:   ACCEPTED
Date:     2026-03-12
Deciders: Claude Code Agent
```

**Context:**
`uv` is a Rust-based Python package manager. In a Docker build, it must be installed
before it can manage project dependencies. Two options exist:
1. Install via `pip install uv`
2. Install via the official uv installer script (`curl -LsSf https://astral.sh/uv/install.sh | sh`)

**Decision:**
Use `pip install uv --no-cache-dir` in the builder stage.

**Rationale:**
- Simpler: no `curl` required in the base image
- The `--no-cache-dir` flag keeps the layer small
- `python:3.13-slim` includes pip by default
- The uv binary is only in the builder stage — not copied to runner stage
- Runner stage uses the `.venv` that uv created (uv itself not needed at runtime)

**Consequences:**
- `uv` is a build-time tool only; runner image has zero Python package management overhead
- If uv's pip package is unavailable, fallback: install from GitHub releases binary

---

## Pre-Flight Tasks

---

### T001 · PREFLIGHT · Run Tool Availability Checks

```
Status: [ ]
File:   kagent/aiops-log.md (record results)
Tool:   Shell (deterministic — no AI needed)
Alt:    N/A
Needs:  None
ADR:    None
```

**Purpose:** Determine which AIOps tools are available. This governs which tool is used as
PRIMARY vs FALLBACK for all subsequent tasks. Results must be recorded before T002 begins.

**Commands to execute (run all, record each result):**

```bash
# 1. Gordon (Docker AI Agent)
docker ai ask "hello" 2>/dev/null \
  && echo "[RESULT] Gordon: AVAILABLE" \
  || echo "[RESULT] Gordon: UNAVAILABLE — Claude Code fallback active"

# 2. kubectl-ai
kubectl ai "list namespaces" 2>/dev/null \
  && echo "[RESULT] kubectl-ai: AVAILABLE" \
  || echo "[RESULT] kubectl-ai: UNAVAILABLE — Claude Code fallback active"

# 3. Kagent
kagent version 2>/dev/null \
  && echo "[RESULT] Kagent: AVAILABLE" \
  || echo "[RESULT] Kagent: UNAVAILABLE — manual step execution active"

# 4. Minikube (MANDATORY)
minikube version \
  && echo "[RESULT] Minikube: AVAILABLE" \
  || echo "[RESULT] STOP: Install Minikube — https://minikube.sigs.k8s.io/docs/start/"

# 5. Helm (MANDATORY)
helm version \
  && echo "[RESULT] Helm: AVAILABLE" \
  || echo "[RESULT] STOP: Install Helm — https://helm.sh/docs/intro/install/"

# 6. Docker Desktop (MANDATORY)
docker info 2>/dev/null | grep "Server Version" \
  && echo "[RESULT] Docker Desktop: RUNNING" \
  || echo "[RESULT] STOP: Start Docker Desktop before proceeding"
```

**Acceptance criteria:**
- [ ] All 6 checks executed and results recorded
- [ ] Minikube is AVAILABLE (hard stop if not)
- [ ] Helm is AVAILABLE (hard stop if not)
- [ ] Docker Desktop is RUNNING (hard stop if not)
- [ ] Gordon / kubectl-ai / Kagent status noted (UNAVAILABLE is acceptable — fallbacks exist)
- [ ] Results recorded in `kagent/aiops-log.md` Tool Availability table

---

## Phase A — Prerequisites

> Only app-code changes in this phase. Constitutional locks apply.

---

### T002 · PHASE-A · Update `frontend/next.config.ts` — Add standalone output

```
Status: [ ]
File:   frontend/next.config.ts  [MODIFY]
Tool:   Claude Code (direct edit — no AIOps tool needed)
Alt:    N/A
Needs:  T001
ADR:    None
```

**Why:** Next.js `output: 'standalone'` generates `.next/standalone/server.js` — a
self-contained Node.js server that doesn't need `node_modules` at runtime. Without this,
the Docker runner stage must include the full ~300MB `node_modules` directory.

**Change (minimal — one line added):**

```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  output: "standalone",
};

export default nextConfig;
```

**Verify change is correct:**
```bash
grep 'output.*standalone' frontend/next.config.ts && echo "PASS" || echo "FAIL"
```

**Acceptance criteria:**
- [ ] `frontend/next.config.ts` contains `output: "standalone"`
- [ ] `reactCompiler: true` is preserved (no regression)
- [ ] File is valid TypeScript (no syntax errors introduced)
- [ ] `grep 'output.*standalone' frontend/next.config.ts` exits 0

---

### T003 · PHASE-A · Add `GET /health` endpoint to `backend/main.py`

```
Status: [ ]
File:   backend/main.py  [MODIFY]
Tool:   Claude Code (direct edit — constitutionally minimal change)
Alt:    N/A
Needs:  T001
ADR:    None
🔒     Constitutional lock: FastAPI stays Auth-Agnostic. Only the /health route is added.
```

**Change:** Insert the following block immediately after the CORS middleware block and before the `TodoCreateWithUserId` class:

```python
# ── Health Check ─────────────────────────────────────────────────────────────
@app.get("/health")
def health():
    return {"status": "ok"}
```

**Verify locally (optional):**
```bash
cd backend
uv run uvicorn main:app --port 8000 &
sleep 2
curl http://localhost:8000/health
# Expected: {"status":"ok"}
kill %1
cd ..
```

**Acceptance criteria:**
- [ ] `GET /health` route exists in `backend/main.py`
- [ ] Route returns `{"status": "ok"}` (JSON, HTTP 200)
- [ ] No other route, model, or import has been changed
- [ ] `ALLOWED_ORIGINS` env-var CORS config is untouched
- [ ] `user_id: str` in `TodoCreateWithUserId` is untouched (constitutional lock)

---

### T004 · PHASE-A · Create `frontend/src/app/api/health/route.ts`

```
Status: [ ]
File:   frontend/src/app/api/health/route.ts  [CREATE]
Tool:   Claude Code (direct write)
Alt:    N/A
Needs:  T001
ADR:    None
```

**Full file content:**

```typescript
import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ status: "ok" });
}
```

**Verify locally (optional):**
```bash
cd frontend && npm run dev &
sleep 5
curl http://localhost:3000/api/health
# Expected: {"status":"ok"}
kill %1
cd ..
```

**Acceptance criteria:**
- [ ] File exists at `frontend/src/app/api/health/route.ts`
- [ ] File exports `GET` as an async function
- [ ] Returns `NextResponse.json({ status: "ok" })`
- [ ] No other files in `frontend/src/app/api/` are modified
- [ ] Existing `frontend/src/app/api/auth/[...all]/route.ts` is untouched

---

### T005 · PHASE-A · Update root `.gitignore` with Helm/Kagent secrets

```
Status: [ ]
File:   .gitignore  [CREATE or MODIFY]
Tool:   Claude Code (direct edit)
Alt:    N/A
Needs:  T001
ADR:    None
```

**Add these lines** (create the file if it doesn't exist at root):

```gitignore
# ── Helm secrets — never commit ───────────────────────────────────────────────
helm/todo-app/values.secrets.yaml

# ── Kagent secrets ────────────────────────────────────────────────────────────
kagent/.env
```

**Acceptance criteria:**
- [ ] `helm/todo-app/values.secrets.yaml` is listed in `.gitignore`
- [ ] `kagent/.env` is listed in `.gitignore`
- [ ] Existing `.gitignore` entries are preserved

---

## Phase B — Containerization

> Dockerfiles are authored here. Images are NOT built until Phase C (Minikube must be running first).

---

### T006 · PHASE-B · Create `backend/.dockerignore`

```
Status: [ ]
File:   backend/.dockerignore  [CREATE]
Tool:   Claude Code (direct write — no AIOps tool needed)
Alt:    N/A
Needs:  T002
ADR:    None
```

**Full file content:**

```
# Python artifacts
.venv/
__pycache__/
*.pyc
*.pyo
*.pyd
.Python

# Environment files — NEVER bake secrets into images
.env
.env.*

# Development artifacts
.pytest_cache/
*.egg-info/
dist/
build/
.mypy_cache/
.ruff_cache/

# uv cache
.uv/

# Git
.git/
.gitignore

# Docs
README.md
```

**Why each entry matters:**
- `.venv/` — the local venv; Docker rebuilds it inside the image
- `.env` — contains `DATABASE_URL`; must NEVER enter an image layer
- `__pycache__/` — bytecode from local runs; irrelevant in container

**Acceptance criteria:**
- [ ] File exists at `backend/.dockerignore`
- [ ] `.venv/` is listed
- [ ] `.env` and `.env.*` are listed
- [ ] `__pycache__/` is listed
- [ ] `README.md` is listed

---

### T007 · PHASE-B · Create `backend/Dockerfile`

```
Status: [ ]
File:   backend/Dockerfile  [CREATE]
Tool:   Gordon (primary) → Claude Code (fallback)
Alt:    Use verbatim content below if Gordon unavailable
Needs:  T006
ADR:    ADR-004 (uv via pip)
```

**Gordon invocation (run if Gordon AVAILABLE from T001):**
```bash
docker ai ask "Write a multi-stage Dockerfile for a Python 3.13 FastAPI app that uses uv for package management. Requirements: Stage 1 (builder) uses python:3.13-slim, installs uv via pip install uv --no-cache-dir, copies pyproject.toml and uv.lock, runs uv sync --frozen --no-dev to install dependencies into .venv, then copies main.py models.py database.py. Stage 2 (runner) uses python:3.13-slim, copies the .venv from builder and the 3 Python files, adds /app/.venv/bin to PATH, exposes port 8000, and CMD runs uvicorn main:app --host 0.0.0.0 --port 8000. No .env file. No secrets in the image."
```

**Claude Code fallback (use verbatim if Gordon UNAVAILABLE):**

```dockerfile
# ── Stage 1: Builder ──────────────────────────────────────────────────────────
FROM python:3.13-slim AS builder

WORKDIR /app

# Install uv (see ADR-004)
RUN pip install uv --no-cache-dir

# Copy dependency manifests first — preserves Docker layer cache on dep-only changes
COPY pyproject.toml uv.lock ./

# Install all production dependencies into .venv
RUN uv sync --frozen --no-dev

# Copy application source after deps (cache-friendly ordering)
COPY main.py models.py database.py ./

# ── Stage 2: Runner ───────────────────────────────────────────────────────────
FROM python:3.13-slim AS runner

WORKDIR /app

# Copy virtual environment from builder stage (contains all installed packages)
COPY --from=builder /app/.venv /app/.venv

# Copy only the 3 Python source files needed at runtime
COPY --from=builder /app/main.py ./
COPY --from=builder /app/models.py ./
COPY --from=builder /app/database.py ./

# Add .venv bin to PATH so uvicorn and deps are discovered
ENV PATH="/app/.venv/bin:$PATH"

# All secrets injected via Kubernetes Secrets at runtime — NOT baked here
EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

**Constitutional guard:** Verify `backend/models.py` is ONLY copied, never edited:
```bash
grep 'user_id' backend/models.py | grep 'str' && echo "LOCK OK: user_id is str"
```

**Acceptance criteria:**
- [ ] File exists at `backend/Dockerfile`
- [ ] Two stages: `builder` and `runner`
- [ ] Stage 1 base: `python:3.13-slim`
- [ ] Stage 1 runs `pip install uv --no-cache-dir`
- [ ] Stage 1 runs `uv sync --frozen --no-dev`
- [ ] Stage 2 base: `python:3.13-slim`
- [ ] Stage 2 copies `.venv` from builder
- [ ] Stage 2 copies `main.py`, `models.py`, `database.py` only
- [ ] `ENV PATH="/app/.venv/bin:$PATH"` is present
- [ ] `EXPOSE 8000` is present
- [ ] CMD uses `uvicorn main:app --host 0.0.0.0 --port 8000`
- [ ] No `COPY .env` or `ADD .env` anywhere in the file
- [ ] Gordon invocation outcome recorded in `kagent/aiops-log.md`

---

### T008 · PHASE-B · Create `frontend/.dockerignore`

```
Status: [ ]
File:   frontend/.dockerignore  [CREATE]
Tool:   Claude Code (direct write)
Alt:    N/A
Needs:  T002
ADR:    None
```

**Full file content:**

```
# Node artifacts — rebuilt inside Docker
node_modules/
npm-debug.log*

# Next.js build output — rebuilt inside Docker
.next/
out/

# Environment files — NEVER bake secrets into images
.env
.env.*
.env.local
.env.development.local
.env.test.local
.env.production.local

# Development tools
.eslintcache
.stylelintcache

# Git
.git/
.gitignore

# Docs and debug scripts
README.md
scripts/
check-db.js

# TypeScript build cache
*.tsbuildinfo

# Drizzle migrations (not needed at runtime)
drizzle/
```

**Acceptance criteria:**
- [ ] File exists at `frontend/.dockerignore`
- [ ] `node_modules/` is listed
- [ ] `.next/` is listed
- [ ] `.env.local` is listed
- [ ] `scripts/` is listed (contains debug scripts not needed in image)

---

### T009 · PHASE-B · Create `frontend/Dockerfile`

```
Status: [ ]
File:   frontend/Dockerfile  [CREATE]
Tool:   Gordon (primary) → Claude Code (fallback)
Alt:    Use verbatim content below if Gordon unavailable
Needs:  T002, T004, T008
ADR:    ADR-003 (npm ci not --only=production), ADR-002 (NEXT_PUBLIC bake-time)
```

**Pre-condition check:** Verify `output: 'standalone'` is set (required for Stage 3 to work):
```bash
grep 'standalone' frontend/next.config.ts && echo "PRE-CONDITION OK" || echo "STOP: Run T002 first"
```

**Gordon invocation (run if Gordon AVAILABLE from T001):**
```bash
docker ai ask "Write a 3-stage Dockerfile for Next.js 16 using node:20-alpine. Stage 1 (deps): WORKDIR /app, copy package.json and package-lock.json, run npm ci — install ALL dependencies including devDependencies because TypeScript, Tailwind, and type definitions are needed to compile the app. Stage 2 (builder): WORKDIR /app, copy node_modules from stage 1, copy all source files, declare ARG NEXT_PUBLIC_API_URL and ARG NEXT_PUBLIC_APP_URL, set ENV NEXT_PUBLIC_API_URL and ENV NEXT_PUBLIC_APP_URL from those ARGs so Next.js bakes them into the JS bundle at build time, then run npm run build. Stage 3 (runner): node:20-alpine, WORKDIR /app, ENV NODE_ENV=production, copy .next/standalone from builder, copy .next/static into .next/static, copy public folder, EXPOSE 3000, CMD node server.js."
```

**Claude Code fallback (use verbatim if Gordon UNAVAILABLE):**

```dockerfile
# ── Stage 1: Dependencies ─────────────────────────────────────────────────────
FROM node:20-alpine AS deps

WORKDIR /app

# Copy package manifests only — preserves layer cache
COPY package.json package-lock.json ./

# Install ALL deps (including devDeps) — required for Next.js build
# See ADR-003: --only=production breaks the TypeScript build
RUN npm ci

# ── Stage 2: Builder ──────────────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Bring in fully-installed node_modules from deps stage
COPY --from=deps /app/node_modules ./node_modules

# Copy all application source
COPY . .

# NEXT_PUBLIC_* vars are baked into the JS bundle at npm run build time.
# They MUST be passed as --build-arg at docker build invocation.
# They CANNOT be changed at container runtime. See ADR-002.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_APP_URL

ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL

# Build Next.js (requires output: 'standalone' in next.config.ts — see T002)
RUN npm run build

# ── Stage 3: Runner ───────────────────────────────────────────────────────────
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

# Copy standalone server (self-contained — no node_modules needed at runtime)
COPY --from=builder /app/.next/standalone ./

# Copy compiled static assets (CSS, JS chunks, fonts)
COPY --from=builder /app/.next/static ./.next/static

# Copy public directory (SVGs, favicons, robots.txt)
COPY --from=builder /app/public ./public

EXPOSE 3000

# Runtime secrets (DATABASE_URL, BETTER_AUTH_SECRET) are injected by
# Kubernetes Secrets at pod start — they are NOT baked into this image.
CMD ["node", "server.js"]
```

**Acceptance criteria:**
- [ ] File exists at `frontend/Dockerfile`
- [ ] Three stages: `deps`, `builder`, `runner`
- [ ] Stage 1 (`deps`) base: `node:20-alpine`
- [ ] Stage 1 uses `npm ci` (NOT `npm ci --only=production`)
- [ ] Stage 2 (`builder`) declares `ARG NEXT_PUBLIC_API_URL` and `ARG NEXT_PUBLIC_APP_URL`
- [ ] Stage 2 sets `ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL`
- [ ] Stage 2 runs `npm run build`
- [ ] Stage 3 (`runner`) base: `node:20-alpine`
- [ ] Stage 3 copies `.next/standalone`, `.next/static`, `public`
- [ ] Stage 3 CMD is `["node", "server.js"]`
- [ ] No `.env.local`, `DATABASE_URL`, or `BETTER_AUTH_SECRET` in any `ENV` line
- [ ] `EXPOSE 3000` is present
- [ ] Gordon invocation outcome recorded in `kagent/aiops-log.md`

---

## Phase C — Minikube Cluster Setup

---

### T010 · PHASE-C · Start Minikube Cluster (`todo-phase4` profile)

```
Status: [ ]
File:   N/A (infrastructure command)
Tool:   Minikube CLI (deterministic — no AI needed)
Alt:    N/A
Needs:  T001 (Docker Desktop confirmed running)
ADR:    ADR-001 (NodePort architecture)
```

**Command:**
```bash
minikube start \
  --profile todo-phase4 \
  --driver=docker \
  --cpus=2 \
  --memory=4096

# Verify cluster is Ready
kubectl get nodes --context=todo-phase4
```

**Expected output:**
```
NAME       STATUS   ROLES           AGE   VERSION
minikube   Ready    control-plane   Xs    v1.x.x
```

**Acceptance criteria:**
- [ ] `minikube start` exits with code 0
- [ ] `kubectl get nodes --context=todo-phase4` shows 1 node in `Ready` status
- [ ] `minikube status --profile todo-phase4` shows `host: Running`, `kubelet: Running`, `apiserver: Running`

---

### T011 · PHASE-C · Enable Minikube Addons

```
Status: [ ]
File:   N/A (infrastructure command)
Tool:   Minikube CLI
Alt:    N/A
Needs:  T010
ADR:    None
```

**Commands:**
```bash
minikube addons enable ingress --profile todo-phase4
minikube addons enable metrics-server --profile todo-phase4

# Verify
minikube addons list --profile todo-phase4 | grep -E "ingress|metrics-server"
```

**Expected output (both lines show `enabled`):**
```
ingress                  todo-phase4  enabled    ✅
metrics-server           todo-phase4  enabled    ✅
```

**Acceptance criteria:**
- [ ] `ingress` addon shows `enabled` for profile `todo-phase4`
- [ ] `metrics-server` addon shows `enabled` for profile `todo-phase4`

---

### T012 · PHASE-C · Configure Docker CLI to use Minikube's Docker Daemon

```
Status: [ ]
File:   N/A (shell environment — SESSION SCOPED)
Tool:   Minikube CLI
Alt:    PowerShell variant (see below)
Needs:  T010
ADR:    None
```

> **CRITICAL:** This step is SESSION-SCOPED. If you open a new terminal, you must re-run
> the `eval` command. All subsequent `docker build` commands (T013, T034) must run
> in the SAME terminal session where this was executed.

**Bash / Git Bash (Windows):**
```bash
eval $(minikube docker-env --profile todo-phase4)

# Verify — Minikube's internal images should appear
docker images | grep "k8s.gcr.io\|registry.k8s.io\|pause" | head -3
```

**PowerShell (Windows alternative):**
```powershell
& minikube docker-env --profile todo-phase4 | Invoke-Expression
```

**Acceptance criteria:**
- [ ] `eval $(minikube docker-env --profile todo-phase4)` exits with code 0
- [ ] `docker images` shows Kubernetes system images (confirming Minikube's daemon is active)
- [ ] `docker info | grep "Name"` shows the Minikube Docker context, not the Desktop daemon

---

### T013 · PHASE-C · Build Backend Docker Image in Minikube's Registry

```
Status: [ ]
File:   N/A (docker build command)
Tool:   Docker CLI (T012 must have configured Minikube's daemon)
Alt:    Gordon debug if build fails
Needs:  T007, T012
ADR:    ADR-004 (uv via pip)
```

> **Pre-condition:** Must run in the same terminal session as T012.

**Build command:**
```bash
# Run from repo root
docker build \
  --no-cache \
  -t todo-backend:latest \
  -f backend/Dockerfile \
  backend/

# Verify image is in Minikube's registry
docker images | grep todo-backend
```

**Expected output:**
```
todo-backend    latest    <sha256>    X seconds ago    ~350MB
```

**Optional sanity test (run image locally before K8s deploy):**
```bash
docker run --rm \
  -e DATABASE_URL="$(grep '^DATABASE_URL=' backend/.env | cut -d'=' -f2-)" \
  -p 8000:8000 \
  --name todo-backend-test \
  todo-backend:latest &

sleep 4
curl -sf http://localhost:8000/health && echo "PASS: /health ok"
curl -sf http://localhost:8000/docs -o /dev/null && echo "PASS: /docs ok"

docker stop todo-backend-test
```

**Gordon debug commands (use if build fails):**
```bash
# Failing at uv sync?
docker ai ask "My Docker build fails at 'RUN uv sync --frozen --no-dev' with error: [paste error]. Python 3.13-slim base, uv installed via pip. What is the fix?"

# Failing at uvicorn startup?
docker ai ask "My FastAPI container starts but immediately exits. CMD is uvicorn main:app --host 0.0.0.0 --port 8000. Logs show: [paste logs]. What is wrong?"

# Image too large?
docker ai ask "My python:3.13-slim FastAPI image is [X]MB after a 2-stage build using uv. How can I reduce the size further?"
```

**Acceptance criteria:**
- [ ] `docker build` exits with code 0
- [ ] `docker images | grep todo-backend` shows the image
- [ ] Image tag is `todo-backend:latest`
- [ ] Optional: `curl http://localhost:8000/health` returns `{"status":"ok"}`
- [ ] `docker history todo-backend:latest` contains no `DATABASE_URL` or secret values

---

## Phase D — Helm Chart Creation

---

### T014 · PHASE-D · Create Helm Directory Structure

```
Status: [ ]
File:   helm/todo-app/ and kagent/  [CREATE DIRS]
Tool:   Shell (mkdir)
Alt:    N/A
Needs:  T001
ADR:    None
```

**Commands:**
```bash
mkdir -p helm/todo-app/templates
mkdir -p kagent

# Verify
ls helm/todo-app/
ls helm/todo-app/templates/
```

**Acceptance criteria:**
- [ ] `helm/todo-app/` directory exists
- [ ] `helm/todo-app/templates/` directory exists
- [ ] `kagent/` directory exists

---

### T015 · PHASE-D · Create `helm/todo-app/Chart.yaml`

```
Status: [ ]
File:   helm/todo-app/Chart.yaml  [CREATE]
Tool:   Claude Code (direct write)
Alt:    N/A
Needs:  T014
ADR:    None
```

**Full file content:**
```yaml
apiVersion: v2
name: todo-app
description: Todo Chatbot — Phase 4 Advance Local Kubernetes Deployment
type: application
version: 0.1.0
appVersion: "4.0.0"
keywords:
  - todo
  - fastapi
  - nextjs
  - kubernetes
maintainers:
  - name: Phase4-Agent
```

**Acceptance criteria:**
- [ ] `helm/todo-app/Chart.yaml` exists
- [ ] `apiVersion: v2` is set
- [ ] `name: todo-app` is set
- [ ] `version: 0.1.0` is set
- [ ] `appVersion: "4.0.0"` is set

---

### T016 · PHASE-D · Create `helm/todo-app/.helmignore`

```
Status: [ ]
File:   helm/todo-app/.helmignore  [CREATE]
Tool:   Claude Code (direct write)
Alt:    N/A
Needs:  T014
ADR:    None
```

**Full file content:**
```
.git/
.gitignore
*.md
values.secrets.yaml
.env
.env.*
```

**Acceptance criteria:**
- [ ] `helm/todo-app/.helmignore` exists
- [ ] `values.secrets.yaml` is listed (prevents accidental inclusion of secrets file)

---

### T017 · PHASE-D · Create `helm/todo-app/values.yaml`

```
Status: [ ]
File:   helm/todo-app/values.yaml  [CREATE]
Tool:   Claude Code (direct write)
Alt:    N/A
Needs:  T014
ADR:    ADR-001 (NodePort), ADR-002 (NEXT_PUBLIC bake-time)
```

> **RULE:** No real secrets in this file. All `secrets.*` keys use the string `"PLACEHOLDER"`.
> Real values are passed via `--set-string` at `helm upgrade` time only.

**Full file content:**
```yaml
# ── Global ────────────────────────────────────────────────────────────────────
namespace: todo-app

# ── Backend ───────────────────────────────────────────────────────────────────
backend:
  image:
    repository: todo-backend
    tag: latest
  replicaCount: 1
  port: 8000

  # Non-secret env vars → Kubernetes ConfigMap
  allowedOrigins: "http://localhost:3000"

  # Secret env vars → Kubernetes Secret (stringData)
  # NEVER put real values here. Inject at deploy time via --set-string.
  secrets:
    databaseUrl: "PLACEHOLDER"

  service:
    type: NodePort
    port: 8000
    nodePort: 30800   # http://<minikube-ip>:30800  (see ADR-001)

  probes:
    liveness:
      path: /health
      port: 8000
      initialDelaySeconds: 10
      periodSeconds: 15
    readiness:
      path: /health
      port: 8000
      initialDelaySeconds: 5
      periodSeconds: 10

# ── Frontend ──────────────────────────────────────────────────────────────────
frontend:
  image:
    repository: todo-frontend
    tag: latest
  replicaCount: 1
  port: 3000

  # Non-secret runtime env vars → Kubernetes ConfigMap
  # Note: NEXT_PUBLIC_* vars are baked at image build time, NOT from ConfigMap.
  betterAuthUrl: "http://localhost:3000"

  # Secret env vars → Kubernetes Secret (stringData)
  # NEVER put real values here. Inject at deploy time via --set-string.
  secrets:
    databaseUrl: "PLACEHOLDER"
    betterAuthSecret: "PLACEHOLDER"

  service:
    type: NodePort
    port: 3000
    nodePort: 30300   # http://<minikube-ip>:30300  (see ADR-001)

  probes:
    liveness:
      path: /api/health
      port: 3000
      initialDelaySeconds: 15
      periodSeconds: 20
    readiness:
      path: /api/health
      port: 3000
      initialDelaySeconds: 10
      periodSeconds: 10
```

**Acceptance criteria:**
- [ ] `helm/todo-app/values.yaml` exists
- [ ] `backend.service.type` is `NodePort`
- [ ] `backend.service.nodePort` is `30800`
- [ ] `frontend.service.type` is `NodePort`
- [ ] `frontend.service.nodePort` is `30300`
- [ ] `backend.secrets.databaseUrl` is `"PLACEHOLDER"` (not a real credential)
- [ ] `frontend.secrets.databaseUrl` is `"PLACEHOLDER"`
- [ ] `frontend.secrets.betterAuthSecret` is `"PLACEHOLDER"`
- [ ] `backend.probes.liveness.path` is `/health`
- [ ] `frontend.probes.liveness.path` is `/api/health`

---

### T018 · PHASE-D · Create `helm/todo-app/values.local.yaml`

```
Status: [ ]
File:   helm/todo-app/values.local.yaml  [CREATE]
Tool:   Claude Code (direct write)
Alt:    N/A
Needs:  T017
ADR:    ADR-001, ADR-002
```

> This file is committed to git (no real secrets here). The `allowedOrigins` and
> `betterAuthUrl` values use the fixed NodePort numbers. Actual Minikube IP is
> resolved at deploy time in T030.

**Full file content:**
```yaml
# Minikube local overrides for profile: todo-phase4
# Resolve actual IP at deploy time: minikube ip --profile todo-phase4
# NodePorts are fixed for predictable URLs (see ADR-001):
#   Frontend: http://<MINIKUBE_IP>:30300
#   Backend:  http://<MINIKUBE_IP>:30800

backend:
  allowedOrigins: "RESOLVE_AT_DEPLOY_TIME"   # Replaced by --set in T031
  service:
    nodePort: 30800

frontend:
  betterAuthUrl: "RESOLVE_AT_DEPLOY_TIME"    # Replaced by --set in T031
  service:
    nodePort: 30300
```

**Acceptance criteria:**
- [ ] `helm/todo-app/values.local.yaml` exists
- [ ] `backend.service.nodePort` is `30800`
- [ ] `frontend.service.nodePort` is `30300`
- [ ] No real secrets or DATABASE_URL in this file

---

### T019 · PHASE-D · Create `helm/todo-app/templates/_helpers.tpl`

```
Status: [ ]
File:   helm/todo-app/templates/_helpers.tpl  [CREATE]
Tool:   Claude Code (direct write)
Alt:    N/A
Needs:  T014
ADR:    None
```

**Full file content:**
```
{{/*
Expand the name of the chart.
*/}}
{{- define "todo-app.name" -}}
{{- .Chart.Name | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Create a default fully qualified app name.
*/}}
{{- define "todo-app.fullname" -}}
{{- printf "%s" .Chart.Name | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Common labels applied to all resources.
*/}}
{{- define "todo-app.labels" -}}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Selector labels for backend pods.
*/}}
{{- define "todo-app.backend.selectorLabels" -}}
app: todo-backend
app.kubernetes.io/name: todo-backend
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Selector labels for frontend pods.
*/}}
{{- define "todo-app.frontend.selectorLabels" -}}
app: todo-frontend
app.kubernetes.io/name: todo-frontend
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}
```

**Acceptance criteria:**
- [ ] `_helpers.tpl` exists in `helm/todo-app/templates/`
- [ ] Defines `todo-app.name`, `todo-app.fullname`, `todo-app.labels`
- [ ] Defines `todo-app.backend.selectorLabels`
- [ ] Defines `todo-app.frontend.selectorLabels`

---

### T020 · PHASE-D · Create `helm/todo-app/templates/namespace.yaml`

```
Status: [ ]
File:   helm/todo-app/templates/namespace.yaml  [CREATE]
Tool:   Claude Code (direct write)
Alt:    N/A
Needs:  T019
ADR:    None
```

**Full file content:**
```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: {{ .Values.namespace }}
  labels:
    {{- include "todo-app.labels" . | nindent 4 }}
```

**Acceptance criteria:**
- [ ] File exists at correct path
- [ ] `kind: Namespace` is set
- [ ] Uses `{{ .Values.namespace }}` (resolves to `todo-app`)

---

### T021 · PHASE-D · Create `backend-configmap.yaml`

```
Status: [ ]
File:   helm/todo-app/templates/backend-configmap.yaml  [CREATE]
Tool:   kubectl-ai (primary) → Claude Code (fallback)
Alt:    Use verbatim YAML below if kubectl-ai unavailable
Needs:  T019
ADR:    None
```

**kubectl-ai invocation (run if kubectl-ai AVAILABLE from T001):**
```bash
kubectl ai "create a Kubernetes ConfigMap named todo-backend-config in namespace todo-app with one data key: ALLOWED_ORIGINS. The value should come from a Helm template variable .Values.backend.allowedOrigins wrapped in quotes."
```
*Review output, convert to Helm template syntax, save to file.*

**Claude Code fallback:**
```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: todo-backend-config
  namespace: {{ .Values.namespace }}
  labels:
    {{- include "todo-app.labels" . | nindent 4 }}
data:
  ALLOWED_ORIGINS: {{ .Values.backend.allowedOrigins | quote }}
```

**Acceptance criteria:**
- [ ] File exists at correct path
- [ ] `kind: ConfigMap` is set
- [ ] `name: todo-backend-config`
- [ ] `ALLOWED_ORIGINS` key is present using `{{ .Values.backend.allowedOrigins | quote }}`
- [ ] kubectl-ai invocation outcome recorded in `kagent/aiops-log.md` (K-01)

---

### T022 · PHASE-D · Create `backend-secret.yaml`

```
Status: [ ]
File:   helm/todo-app/templates/backend-secret.yaml  [CREATE]
Tool:   Claude Code (direct write — secrets templates should not be AI-generated in production)
Alt:    N/A
Needs:  T019
ADR:    None
```

**Full file content:**
```yaml
apiVersion: v1
kind: Secret
metadata:
  name: todo-backend-secrets
  namespace: {{ .Values.namespace }}
  labels:
    {{- include "todo-app.labels" . | nindent 4 }}
type: Opaque
stringData:
  DATABASE_URL: {{ .Values.backend.secrets.databaseUrl | quote }}
```

> `stringData` accepts plain strings — Kubernetes handles base64 encoding automatically.

**Acceptance criteria:**
- [ ] File exists at correct path
- [ ] `kind: Secret` and `type: Opaque`
- [ ] `stringData` (not `data`) is used
- [ ] `DATABASE_URL` key uses `{{ .Values.backend.secrets.databaseUrl | quote }}`
- [ ] No other secrets fields in this file

---

### T023 · PHASE-D · Create `backend-deployment.yaml`

```
Status: [ ]
File:   helm/todo-app/templates/backend-deployment.yaml  [CREATE]
Tool:   kubectl-ai (primary) → Claude Code (fallback)
Alt:    Use verbatim YAML below if kubectl-ai unavailable
Needs:  T019, T021, T022
ADR:    ADR-001 (imagePullPolicy: Never)
```

**kubectl-ai invocation (run if kubectl-ai AVAILABLE):**
```bash
kubectl ai "create a Kubernetes Deployment named todo-backend in namespace todo-app. Image: todo-backend:latest with imagePullPolicy Never. ContainerPort 8000. envFrom: configMapRef todo-backend-config, secretRef todo-backend-secrets. livenessProbe httpGet path /health port 8000 initialDelaySeconds 10 periodSeconds 15 failureThreshold 3. readinessProbe httpGet path /health port 8000 initialDelaySeconds 5 periodSeconds 10 failureThreshold 3. resources requests memory 128Mi cpu 100m, limits memory 512Mi cpu 500m."
```
*Review output, convert all hardcoded values to Helm template references, save to file.*

**Claude Code fallback:**
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: todo-backend
  namespace: {{ .Values.namespace }}
  labels:
    {{- include "todo-app.labels" . | nindent 4 }}
    {{- include "todo-app.backend.selectorLabels" . | nindent 4 }}
spec:
  replicas: {{ .Values.backend.replicaCount }}
  selector:
    matchLabels:
      {{- include "todo-app.backend.selectorLabels" . | nindent 6 }}
  template:
    metadata:
      labels:
        {{- include "todo-app.backend.selectorLabels" . | nindent 8 }}
    spec:
      containers:
        - name: todo-backend
          image: "{{ .Values.backend.image.repository }}:{{ .Values.backend.image.tag }}"
          imagePullPolicy: Never
          ports:
            - name: http
              containerPort: {{ .Values.backend.port }}
              protocol: TCP
          envFrom:
            - configMapRef:
                name: todo-backend-config
            - secretRef:
                name: todo-backend-secrets
          livenessProbe:
            httpGet:
              path: {{ .Values.backend.probes.liveness.path }}
              port: {{ .Values.backend.probes.liveness.port }}
            initialDelaySeconds: {{ .Values.backend.probes.liveness.initialDelaySeconds }}
            periodSeconds: {{ .Values.backend.probes.liveness.periodSeconds }}
            failureThreshold: 3
          readinessProbe:
            httpGet:
              path: {{ .Values.backend.probes.readiness.path }}
              port: {{ .Values.backend.probes.readiness.port }}
            initialDelaySeconds: {{ .Values.backend.probes.readiness.initialDelaySeconds }}
            periodSeconds: {{ .Values.backend.probes.readiness.periodSeconds }}
            failureThreshold: 3
          resources:
            requests:
              memory: "128Mi"
              cpu: "100m"
            limits:
              memory: "512Mi"
              cpu: "500m"
```

**Acceptance criteria:**
- [ ] File exists at correct path
- [ ] `imagePullPolicy: Never` is set (required for Minikube local images)
- [ ] `envFrom` includes both `configMapRef: todo-backend-config` and `secretRef: todo-backend-secrets`
- [ ] `livenessProbe` path is `/health` (from values)
- [ ] `readinessProbe` path is `/health` (from values)
- [ ] Both probes have `failureThreshold: 3`
- [ ] `resources.limits` are set (prevents OOM on Minikube)
- [ ] kubectl-ai invocation recorded in `kagent/aiops-log.md` (K-02)

---

### T024 · PHASE-D · Create `backend-service.yaml`

```
Status: [ ]
File:   helm/todo-app/templates/backend-service.yaml  [CREATE]
Tool:   kubectl-ai (primary) → Claude Code (fallback)
Alt:    Use verbatim YAML below if kubectl-ai unavailable
Needs:  T019
ADR:    ADR-001 (NodePort for backend)
```

**kubectl-ai invocation (run if kubectl-ai AVAILABLE):**
```bash
kubectl ai "create a NodePort service named todo-backend-svc in namespace todo-app. Selector: app=todo-backend. Port 8000, targetPort 8000, nodePort 30800. Protocol TCP."
```
*Review output, convert hardcoded values to Helm template references, save.*

**Claude Code fallback:**
```yaml
apiVersion: v1
kind: Service
metadata:
  name: todo-backend-svc
  namespace: {{ .Values.namespace }}
  labels:
    {{- include "todo-app.labels" . | nindent 4 }}
spec:
  type: {{ .Values.backend.service.type }}
  selector:
    {{- include "todo-app.backend.selectorLabels" . | nindent 4 }}
  ports:
    - name: http
      protocol: TCP
      port: {{ .Values.backend.service.port }}
      targetPort: {{ .Values.backend.port }}
      nodePort: {{ .Values.backend.service.nodePort }}
```

**Acceptance criteria:**
- [ ] File exists at correct path
- [ ] `name: todo-backend-svc`
- [ ] `type` uses `{{ .Values.backend.service.type }}` (resolves to `NodePort`)
- [ ] `nodePort` uses `{{ .Values.backend.service.nodePort }}` (resolves to `30800`)
- [ ] Selector uses the `todo-app.backend.selectorLabels` helper
- [ ] kubectl-ai invocation recorded in `kagent/aiops-log.md` (K-03)

---

### T025 · PHASE-D · Create `frontend-configmap.yaml`

```
Status: [ ]
File:   helm/todo-app/templates/frontend-configmap.yaml  [CREATE]
Tool:   Claude Code (direct write)
Alt:    N/A
Needs:  T019
ADR:    ADR-002 (NEXT_PUBLIC_* NOT in ConfigMap)
```

**Full file content:**
```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: todo-frontend-config
  namespace: {{ .Values.namespace }}
  labels:
    {{- include "todo-app.labels" . | nindent 4 }}
data:
  # Server-side runtime vars only.
  # NEXT_PUBLIC_API_URL and NEXT_PUBLIC_APP_URL are NOT here —
  # they are baked into the JS bundle at docker build time. See ADR-002.
  BETTER_AUTH_URL: {{ .Values.frontend.betterAuthUrl | quote }}
```

**Acceptance criteria:**
- [ ] File exists at correct path
- [ ] `BETTER_AUTH_URL` key is present
- [ ] `NEXT_PUBLIC_API_URL` is NOT in this file (it's baked in the image)
- [ ] Comment explaining NEXT_PUBLIC omission is present

---

### T026 · PHASE-D · Create `frontend-secret.yaml`

```
Status: [ ]
File:   helm/todo-app/templates/frontend-secret.yaml  [CREATE]
Tool:   Claude Code (direct write)
Alt:    N/A
Needs:  T019
ADR:    None
```

**Full file content:**
```yaml
apiVersion: v1
kind: Secret
metadata:
  name: todo-frontend-secrets
  namespace: {{ .Values.namespace }}
  labels:
    {{- include "todo-app.labels" . | nindent 4 }}
type: Opaque
stringData:
  DATABASE_URL: {{ .Values.frontend.secrets.databaseUrl | quote }}
  BETTER_AUTH_SECRET: {{ .Values.frontend.secrets.betterAuthSecret | quote }}
```

**Acceptance criteria:**
- [ ] File exists at correct path
- [ ] `stringData` used (not `data`)
- [ ] `DATABASE_URL` and `BETTER_AUTH_SECRET` keys present
- [ ] Values use Helm template references (not hardcoded)

---

### T027 · PHASE-D · Create `frontend-deployment.yaml`

```
Status: [ ]
File:   helm/todo-app/templates/frontend-deployment.yaml  [CREATE]
Tool:   kubectl-ai (primary) → Claude Code (fallback)
Alt:    Use verbatim YAML below if kubectl-ai unavailable
Needs:  T019, T025, T026
ADR:    ADR-001 (imagePullPolicy: Never)
```

**kubectl-ai invocation (run if kubectl-ai AVAILABLE):**
```bash
kubectl ai "create a Kubernetes Deployment named todo-frontend in namespace todo-app. Image: todo-frontend:latest with imagePullPolicy Never. ContainerPort 3000. envFrom: configMapRef todo-frontend-config, secretRef todo-frontend-secrets. livenessProbe httpGet path /api/health port 3000 initialDelaySeconds 15 periodSeconds 20 failureThreshold 3. readinessProbe httpGet path /api/health port 3000 initialDelaySeconds 10 periodSeconds 10 failureThreshold 3. resources requests memory 256Mi cpu 100m, limits memory 512Mi cpu 500m."
```
*Review, convert to Helm template refs, save.*

**Claude Code fallback:**
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: todo-frontend
  namespace: {{ .Values.namespace }}
  labels:
    {{- include "todo-app.labels" . | nindent 4 }}
    {{- include "todo-app.frontend.selectorLabels" . | nindent 4 }}
spec:
  replicas: {{ .Values.frontend.replicaCount }}
  selector:
    matchLabels:
      {{- include "todo-app.frontend.selectorLabels" . | nindent 6 }}
  template:
    metadata:
      labels:
        {{- include "todo-app.frontend.selectorLabels" . | nindent 8 }}
    spec:
      containers:
        - name: todo-frontend
          image: "{{ .Values.frontend.image.repository }}:{{ .Values.frontend.image.tag }}"
          imagePullPolicy: Never
          ports:
            - name: http
              containerPort: {{ .Values.frontend.port }}
              protocol: TCP
          envFrom:
            - configMapRef:
                name: todo-frontend-config
            - secretRef:
                name: todo-frontend-secrets
          livenessProbe:
            httpGet:
              path: {{ .Values.frontend.probes.liveness.path }}
              port: {{ .Values.frontend.probes.liveness.port }}
            initialDelaySeconds: {{ .Values.frontend.probes.liveness.initialDelaySeconds }}
            periodSeconds: {{ .Values.frontend.probes.liveness.periodSeconds }}
            failureThreshold: 3
          readinessProbe:
            httpGet:
              path: {{ .Values.frontend.probes.readiness.path }}
              port: {{ .Values.frontend.probes.readiness.port }}
            initialDelaySeconds: {{ .Values.frontend.probes.readiness.initialDelaySeconds }}
            periodSeconds: {{ .Values.frontend.probes.readiness.periodSeconds }}
            failureThreshold: 3
          resources:
            requests:
              memory: "256Mi"
              cpu: "100m"
            limits:
              memory: "512Mi"
              cpu: "500m"
```

**Acceptance criteria:**
- [ ] File exists at correct path
- [ ] `imagePullPolicy: Never` is set
- [ ] `livenessProbe` path is `/api/health` (from values)
- [ ] `readinessProbe` path is `/api/health` (from values)
- [ ] `envFrom` includes both configmap and secret refs
- [ ] kubectl-ai invocation recorded in `kagent/aiops-log.md` (K-04)

---

### T028 · PHASE-D · Create `frontend-service.yaml`

```
Status: [ ]
File:   helm/todo-app/templates/frontend-service.yaml  [CREATE]
Tool:   kubectl-ai (primary) → Claude Code (fallback)
Alt:    Use verbatim YAML below if kubectl-ai unavailable
Needs:  T019
ADR:    ADR-001 (NodePort)
```

**kubectl-ai invocation (run if kubectl-ai AVAILABLE):**
```bash
kubectl ai "create a NodePort service named todo-frontend-svc in namespace todo-app. Selector: app=todo-frontend. Port 3000, targetPort 3000, nodePort 30300. Protocol TCP."
```

**Claude Code fallback:**
```yaml
apiVersion: v1
kind: Service
metadata:
  name: todo-frontend-svc
  namespace: {{ .Values.namespace }}
  labels:
    {{- include "todo-app.labels" . | nindent 4 }}
spec:
  type: {{ .Values.frontend.service.type }}
  selector:
    {{- include "todo-app.frontend.selectorLabels" . | nindent 4 }}
  ports:
    - name: http
      protocol: TCP
      port: {{ .Values.frontend.service.port }}
      targetPort: {{ .Values.frontend.port }}
      nodePort: {{ .Values.frontend.service.nodePort }}
```

**Acceptance criteria:**
- [ ] File exists at correct path
- [ ] `name: todo-frontend-svc`
- [ ] `type` resolves to `NodePort`
- [ ] `nodePort` resolves to `30300`
- [ ] kubectl-ai invocation recorded in `kagent/aiops-log.md` (K-05)

---

### T029 · PHASE-D · Validate Helm Chart (`helm lint` + `helm template`)

```
Status: [ ]
File:   N/A (validation commands)
Tool:   Helm CLI
Alt:    N/A
Needs:  T015-T028 (all Helm files must exist)
ADR:    None
```

**Commands:**
```bash
# Step 1: Lint — must return 0 errors, 0 warnings
helm lint helm/todo-app/

# Step 2: Render all templates offline (no cluster needed)
helm template todo-app helm/todo-app/ \
  --set backend.secrets.databaseUrl="test-db-url" \
  --set frontend.secrets.databaseUrl="test-db-url" \
  --set frontend.secrets.betterAuthSecret="test-secret" \
  | grep "^kind:" | sort | uniq -c

# Expected resource count output:
#   1 ConfigMap      (backend)
#   1 ConfigMap      (frontend)
#   1 Deployment     (backend)
#   1 Deployment     (frontend)
#   1 Namespace
#   1 Secret         (backend)
#   1 Secret         (frontend)
#   1 Service        (backend)
#   1 Service        (frontend)
# Total: 9 resources
```

**Acceptance criteria:**
- [ ] `helm lint helm/todo-app/` exits with code 0
- [ ] `helm lint` output contains `0 chart(s) failed`
- [ ] `helm template` renders exactly 9 resource kinds (1 Namespace, 2 ConfigMap, 2 Secret, 2 Deployment, 2 Service)
- [ ] No `Error:` lines in template output
- [ ] `imagePullPolicy: Never` appears in both Deployment outputs

---

## Phase E — Deployment Sequence

> Strict ordering per ADR-002: backend deploy → get URL → build frontend → deploy frontend.

---

### T030 · PHASE-E · Resolve Environment Variables and NodePort URLs

```
Status: [ ]
File:   N/A (shell variables — do NOT export to env file)
Tool:   Shell + minikube CLI
Alt:    N/A
Needs:  T010 (Minikube running), T001 (secrets locations known)
ADR:    ADR-002
```

**Commands:**
```bash
# Resolve Minikube IP
MINIKUBE_IP=$(minikube ip --profile todo-phase4)
echo "Minikube IP: ${MINIKUBE_IP}"

# Construct NodePort URLs
BACKEND_URL="http://${MINIKUBE_IP}:30800"
FRONTEND_URL="http://${MINIKUBE_IP}:30300"
echo "Backend URL:  ${BACKEND_URL}"
echo "Frontend URL: ${FRONTEND_URL}"

# Read secrets from .env (do NOT log DATABASE_URL value)
DATABASE_URL=$(grep '^DATABASE_URL=' .env | cut -d'=' -f2- | tr -d "'\"")
BETTER_AUTH_SECRET=$(grep '^BETTER_AUTH_SECRET=' .env | cut -d'=' -f2- | tr -d "'\"")
echo "DATABASE_URL: [REDACTED — length: ${#DATABASE_URL} chars]"
echo "BETTER_AUTH_SECRET: [REDACTED — length: ${#BETTER_AUTH_SECRET} chars]"
```

**Acceptance criteria:**
- [ ] `MINIKUBE_IP` shell variable is set and non-empty
- [ ] `BACKEND_URL` resolves to `http://<ip>:30800`
- [ ] `FRONTEND_URL` resolves to `http://<ip>:30300`
- [ ] `DATABASE_URL` variable is set (length > 0)
- [ ] `BETTER_AUTH_SECRET` variable is set (length > 0)
- [ ] No secret values are logged to console

---

### T031 · PHASE-E · Helm Dry-Run (Review Before Apply)

```
Status: [ ]
File:   N/A (validation command)
Tool:   Helm CLI
Alt:    N/A
Needs:  T029, T030
ADR:    None
```

**Command:**
```bash
helm upgrade --install todo-app helm/todo-app/ \
  --namespace todo-app \
  --create-namespace \
  --set-string backend.secrets.databaseUrl="${DATABASE_URL}" \
  --set-string frontend.secrets.databaseUrl="${DATABASE_URL}" \
  --set-string frontend.secrets.betterAuthSecret="${BETTER_AUTH_SECRET}" \
  --set backend.allowedOrigins="${FRONTEND_URL}" \
  --set frontend.betterAuthUrl="${FRONTEND_URL}" \
  --dry-run --debug 2>&1 | head -100
```

**Review checklist (human approval required before T032):**
- [ ] Output shows `REVISION: 1` (or increment if re-running)
- [ ] `ALLOWED_ORIGINS` in backend ConfigMap matches `$FRONTEND_URL`
- [ ] `BETTER_AUTH_URL` in frontend ConfigMap matches `$FRONTEND_URL`
- [ ] Both Secret objects show `DATABASE_URL` as a key (value will be base64 in cluster)
- [ ] Both Deployments show `imagePullPolicy: Never`
- [ ] Both Services show `type: NodePort`
- [ ] Backend service `nodePort: 30800`, frontend `nodePort: 30300`
- [ ] No `Error:` lines in output

---

### T032 · PHASE-E · Helm Apply — Deploy All Resources

```
Status: [ ]
File:   N/A (kubectl/helm state change)
Tool:   Helm CLI
Alt:    N/A
Needs:  T031 (dry-run reviewed and approved by human)
ADR:    ADR-001, ADR-002
```

> **HUMAN APPROVAL GATE:** Do not run this task until T031 output has been reviewed
> and confirmed correct. This creates live Kubernetes resources.

**Command:**
```bash
helm upgrade --install todo-app helm/todo-app/ \
  --namespace todo-app \
  --create-namespace \
  --set-string backend.secrets.databaseUrl="${DATABASE_URL}" \
  --set-string frontend.secrets.databaseUrl="${DATABASE_URL}" \
  --set-string frontend.secrets.betterAuthSecret="${BETTER_AUTH_SECRET}" \
  --set backend.allowedOrigins="${FRONTEND_URL}" \
  --set frontend.betterAuthUrl="${FRONTEND_URL}"
```

**Expected output:**
```
Release "todo-app" does not exist. Installing it now.
NAME: todo-app
LAST DEPLOYED: ...
NAMESPACE: todo-app
STATUS: deployed
REVISION: 1
```

**Acceptance criteria:**
- [ ] `helm upgrade --install` exits with code 0
- [ ] `STATUS: deployed` in output
- [ ] `kubectl get namespace todo-app` shows the namespace exists
- [ ] `kubectl get all -n todo-app` shows resources being created

---

### T033 · PHASE-E · Wait for Backend Pod Ready + Health Verify

```
Status: [ ]
File:   N/A (kubectl wait command)
Tool:   kubectl + curl
Alt:    Gordon debug if backend pod crashes (see commands)
Needs:  T032
ADR:    ADR-002 (backend must be Ready before frontend image is built)
```

**Commands:**
```bash
# Wait up to 120 seconds for backend pod to reach Ready state
kubectl wait \
  --for=condition=ready pod \
  -l app=todo-backend \
  -n todo-app \
  --timeout=120s

# Verify health endpoint via NodePort
curl -sf "${BACKEND_URL}/health"
# Expected: {"status":"ok"}

# Also verify the API is functional
curl -sf "${BACKEND_URL}/docs" -o /dev/null && echo "Backend docs: OK"
```

**If pod does NOT become Ready (debug flow):**
```bash
# Check pod status
kubectl get pods -n todo-app -l app=todo-backend

# Get crash logs
BACKEND_POD=$(kubectl get pod -n todo-app -l app=todo-backend -o jsonpath='{.items[0].metadata.name}')
kubectl logs $BACKEND_POD -n todo-app --tail=50

# Describe pod for event-level errors (ImagePullBackOff, OOMKilled, etc.)
kubectl describe pod $BACKEND_POD -n todo-app

# Gordon debug (paste actual log output)
docker ai ask "My FastAPI pod in Kubernetes is not becoming Ready. Events: [paste kubectl describe output]. Logs: [paste kubectl logs output]. What is the issue and fix?"
```

**Acceptance criteria:**
- [ ] `kubectl wait` exits with code 0 (pod reached Ready within 120s)
- [ ] `curl "${BACKEND_URL}/health"` returns `{"status":"ok"}`
- [ ] `curl "${BACKEND_URL}/docs"` returns HTTP 200
- [ ] Pod `RESTARTS` count is 0 (no crash loops)
- [ ] `kubectl get pods -n todo-app -l app=todo-backend` shows `1/1 Running`

---

### T034 · PHASE-E · Build Frontend Image (Backend URL Now Known)

```
Status: [ ]
File:   N/A (docker build command)
Tool:   Docker CLI + Minikube Docker env (from T012)
Alt:    Gordon debug if build fails
Needs:  T009, T012, T033  ← T033 is a HARD DEPENDENCY (backend must be Ready)
ADR:    ADR-002, ADR-003
```

> **HARD DEPENDENCY ON T033:** The backend's NodePort URL (`$BACKEND_URL`) must be
> confirmed working BEFORE this build runs. The URL is baked permanently into the frontend
> bundle and cannot be changed at runtime.

> **Session check:** Ensure you're still in the Minikube Docker env (from T012).
> If you opened a new terminal: `eval $(minikube docker-env --profile todo-phase4)`

**Command:**
```bash
# Confirm still in Minikube Docker env
docker info | grep "Name"

# Build frontend with baked backend URL
docker build \
  --no-cache \
  --build-arg NEXT_PUBLIC_API_URL="${BACKEND_URL}" \
  --build-arg NEXT_PUBLIC_APP_URL="${FRONTEND_URL}" \
  -t todo-frontend:latest \
  -f frontend/Dockerfile \
  frontend/

# Verify image is in Minikube's registry
docker images | grep todo-frontend
```

**Gordon debug (if build fails):**
```bash
# Next.js build error (most common: missing standalone config)
docker ai ask "My Next.js 16 Docker build fails in the builder stage during npm run build. Error: [paste error]. The next.config.ts has output: standalone. The Dockerfile has 3 stages. What is wrong?"

# Module not found errors
docker ai ask "My Next.js build fails with MODULE_NOT_FOUND for [module name]. The Dockerfile Stage 1 runs npm ci (all deps). Stage 2 copies node_modules. What could cause this?"

# ARG not being passed
docker ai ask "NEXT_PUBLIC_API_URL appears as an empty string in my Next.js bundle even though I passed --build-arg NEXT_PUBLIC_API_URL=... to docker build. How do I debug this?"
```

**Acceptance criteria:**
- [ ] `docker build` exits with code 0
- [ ] `docker images | grep todo-frontend` shows `todo-frontend:latest`
- [ ] `$BACKEND_URL` was confirmed working (T033 passed) before this task
- [ ] `docker history todo-frontend:latest` does NOT contain `DATABASE_URL` or `BETTER_AUTH_SECRET`
- [ ] Gordon invocation outcome (if used) recorded in `kagent/aiops-log.md`

---

### T035 · PHASE-E · Helm Upgrade — Trigger Frontend Rollout

```
Status: [ ]
File:   N/A (helm state update)
Tool:   Helm CLI
Alt:    N/A
Needs:  T034
ADR:    None
```

> The frontend Deployment was created in T032 but its pod was in `ImagePullBackOff`
> because the `todo-frontend:latest` image didn't exist yet. Now that T034 has built
> the image, this upgrade restarts the Deployment rollout.

**Command:**
```bash
helm upgrade todo-app helm/todo-app/ \
  --namespace todo-app \
  --set-string backend.secrets.databaseUrl="${DATABASE_URL}" \
  --set-string frontend.secrets.databaseUrl="${DATABASE_URL}" \
  --set-string frontend.secrets.betterAuthSecret="${BETTER_AUTH_SECRET}" \
  --set backend.allowedOrigins="${FRONTEND_URL}" \
  --set frontend.betterAuthUrl="${FRONTEND_URL}"

# Wait for frontend pod
kubectl wait \
  --for=condition=ready pod \
  -l app=todo-frontend \
  -n todo-app \
  --timeout=180s
```

**Acceptance criteria:**
- [ ] `helm upgrade` exits with code 0
- [ ] `kubectl wait` exits with code 0 (frontend pod Ready within 180s)
- [ ] `kubectl get pods -n todo-app -l app=todo-frontend` shows `1/1 Running`

---

### T036 · PHASE-E · Verify Full Deployment State

```
Status: [ ]
File:   N/A (verification commands)
Tool:   kubectl
Alt:    N/A
Needs:  T033, T035
ADR:    None
```

**Commands:**
```bash
# All pods must show 1/1 Running, 0 Restarts
kubectl get pods -n todo-app

# All services must show NodePort with correct port mappings
kubectl get services -n todo-app

# Helm release status
helm status todo-app -n todo-app

# Print the final access URLs
echo "=================================="
echo "Frontend: http://${MINIKUBE_IP}:30300"
echo "Backend:  http://${MINIKUBE_IP}:30800"
echo "API Docs: http://${MINIKUBE_IP}:30800/docs"
echo "=================================="
```

**Expected `kubectl get pods` output:**
```
NAME                             READY   STATUS    RESTARTS   AGE
todo-backend-<hash>-<hash>       1/1     Running   0          Xm
todo-frontend-<hash>-<hash>      1/1     Running   0          Xm
```

**Expected `kubectl get services` output:**
```
NAME               TYPE       CLUSTER-IP   EXTERNAL-IP   PORT(S)          AGE
todo-backend-svc   NodePort   10.x.x.x     <none>        8000:30800/TCP   Xm
todo-frontend-svc  NodePort   10.x.x.x     <none>        3000:30300/TCP   Xm
```

**Acceptance criteria:**
- [ ] Both pods show `1/1 Running`
- [ ] Both pods show `RESTARTS: 0`
- [ ] `todo-backend-svc` shows `8000:30800/TCP`
- [ ] `todo-frontend-svc` shows `3000:30300/TCP`
- [ ] `helm status todo-app` shows `STATUS: deployed`

---

## Phase F — AIOps Documentation & Kagent Workflow

---

### T037 · PHASE-F · Create `kagent/deploy-todo-app.yaml`

```
Status: [ ]
File:   kagent/deploy-todo-app.yaml  [CREATE]
Tool:   Claude Code (write workflow YAML)
Alt:    N/A — if Kagent unavailable, file still created for documentation
Needs:  T014
ADR:    ADR-002 (deployment ordering reflected in step dependencies)
```

> Even if Kagent is UNAVAILABLE (recorded in T001), create this file.
> It serves as a reproducible runbook — each step maps 1:1 to a task above.
> When Kagent becomes available, run: `kagent run kagent/deploy-todo-app.yaml --env-file kagent/.env`

**Full file content: see `plan.md` Phase F1** (copy the YAML block verbatim from plan.md).

**Acceptance criteria:**
- [ ] `kagent/deploy-todo-app.yaml` exists
- [ ] File contains steps: `check-cluster`, `configure-docker-env`, `resolve-urls`, `build-backend`, `build-frontend`, `helm-lint`, `helm-dry-run`, `helm-apply`, `wait-backend`, `wait-frontend`, `smoke-backend-health`, `smoke-frontend-health`, `print-urls`
- [ ] `helm-apply` step has `requires_human_approval: true`
- [ ] `rollback` block is defined
- [ ] YAML passes `python3 -c "import yaml; yaml.safe_load(open('kagent/deploy-todo-app.yaml'))"` with no error

---

### T038 · PHASE-F · Complete `kagent/aiops-log.md`

```
Status: [ ]
File:   kagent/aiops-log.md  [CREATE + FILL IN]
Tool:   Human (fill in actual results from T001 checks and invocations)
Alt:    N/A
Needs:  T001, T007, T009, T021-T028
ADR:    None
```

**Fill in these fields from actual execution results:**
- Tool availability table (from T001)
- Gordon G-01 (T007): prompt used, outcome (USED / SKIPPED)
- Gordon G-02 (T009): prompt used, outcome
- kubectl-ai K-01 through K-05: prompt used, outcome for each Helm template task
- Kagent workflow execution status
- Any issues encountered

**Acceptance criteria:**
- [ ] `kagent/aiops-log.md` exists
- [ ] Tool availability table completed
- [ ] All G-0x Gordon entries filled in
- [ ] All K-0x kubectl-ai entries filled in
- [ ] Final Status checkboxes at the bottom are marked

---

## Phase G — Smoke Tests

---

### T039 · PHASE-G · Run Automated Smoke Tests

```
Status: [ ]
File:   N/A (test commands)
Tool:   curl
Alt:    N/A
Needs:  T036
ADR:    None
```

**Commands:**
```bash
MINIKUBE_IP=$(minikube ip --profile todo-phase4)
BACKEND_URL="http://${MINIKUBE_IP}:30800"
FRONTEND_URL="http://${MINIKUBE_IP}:30300"

echo "=== Automated Smoke Tests ==="

# T1: Backend /health
curl -sf "${BACKEND_URL}/health" | grep '"status":"ok"' \
  && echo "PASS T1: Backend /health" \
  || echo "FAIL T1: Backend /health"

# T2: Backend /docs (Swagger UI)
curl -sf "${BACKEND_URL}/docs" -o /dev/null \
  && echo "PASS T2: Backend /docs" \
  || echo "FAIL T2: Backend /docs"

# T3: Backend /todos/ (API)
curl -sf "${BACKEND_URL}/todos/" \
  && echo "PASS T3: Backend /todos/" \
  || echo "FAIL T3: Backend /todos/"

# T4: Frontend /api/health
curl -sf "${FRONTEND_URL}/api/health" | grep '"status":"ok"' \
  && echo "PASS T4: Frontend /api/health" \
  || echo "FAIL T4: Frontend /api/health"

echo ""
echo "All 4 automated tests complete."
```

**Acceptance criteria:**
- [ ] T1 outputs `PASS T1: Backend /health`
- [ ] T2 outputs `PASS T2: Backend /docs`
- [ ] T3 outputs `PASS T3: Backend /todos/` (empty array `[]` is acceptable)
- [ ] T4 outputs `PASS T4: Frontend /api/health`

---

### T040 · PHASE-G · Manual Browser Smoke Test

```
Status: [ ]
File:   N/A (browser verification)
Tool:   Browser
Alt:    N/A
Needs:  T039
ADR:    None
```

**Open browser to:** `http://<MINIKUBE_IP>:30300`

**Checklist:**
- [ ] Landing page loads with title "Todo Phase 4"
- [ ] "Sign In" and "Sign Up" buttons are visible
- [ ] Click "Sign Up" → signup form loads
- [ ] Create account: `test@example.com` / `TestPassword123!`
- [ ] After signup, dashboard loads (redirected automatically)
- [ ] Dashboard shows "Welcome, [name]" and "My Tasks" section
- [ ] Type "Phase 4 K8s test task" → click "Add"
- [ ] Task appears in the list
- [ ] Click task checkbox → strikethrough appears (optimistic UI)
- [ ] Click "Delete" → task removed from list
- [ ] Sign out → redirected back to landing page
- [ ] No console errors in browser DevTools (F12)

---

## Task Dependency Map

```
T001 (Preflight)
  ├── T002 (next.config.ts)
  │     └── T009 (frontend Dockerfile)
  │           └── T034 (build frontend image) ←── NEEDS T033
  ├── T003 (backend /health)
  ├── T004 (frontend /api/health)
  │     └── T009
  ├── T005 (.gitignore)
  ├── T006 (backend .dockerignore)
  │     └── T007 (backend Dockerfile)
  │           └── T013 (build backend image)
  │                 └── T032 (helm apply)
  │                       ├── T033 (wait backend) → T034 → T035 → T036
  │                       └── T035 (wait frontend)
  ├── T008 (frontend .dockerignore)
  │     └── T009
  └── T010 (minikube start)
        ├── T011 (addons)
        ├── T012 (docker-env)
        │     └── T013
        └── T030 (resolve URLs)
              └── T031 (helm dry-run)
                    └── T032

T014 (helm dirs)
  ├── T015 (Chart.yaml)
  ├── T016 (.helmignore)
  ├── T017 (values.yaml)
  ├── T018 (values.local.yaml)
  └── T019 (_helpers.tpl)
        ├── T020 (namespace)
        ├── T021 (backend-configmap) → T023 → T029
        ├── T022 (backend-secret)    → T023
        ├── T023 (backend-deployment)
        ├── T024 (backend-service)   → T029
        ├── T025 (frontend-configmap)→ T027 → T029
        ├── T026 (frontend-secret)   → T027
        ├── T027 (frontend-deployment)
        └── T028 (frontend-service)  → T029

T029 (helm lint) → T031 → T032
T037 (kagent workflow)
T038 (aiops log) ← depends on actual execution results
T039 (smoke tests) → T040
```

---

## Master Checklist

### Phase A — Prerequisites
- [ ] T001 · Preflight tool availability checks
- [ ] T002 · `frontend/next.config.ts` — add `output: "standalone"`
- [ ] T003 · `backend/main.py` — add `GET /health` endpoint
- [ ] T004 · `frontend/src/app/api/health/route.ts` — create file
- [ ] T005 · `.gitignore` — add Helm/Kagent secret entries

### Phase B — Containerization
- [ ] T006 · `backend/.dockerignore` — create file
- [ ] T007 · `backend/Dockerfile` — create (Gordon or Claude Code)
- [ ] T008 · `frontend/.dockerignore` — create file
- [ ] T009 · `frontend/Dockerfile` — create (Gordon or Claude Code)

### Phase C — Minikube
- [ ] T010 · Start Minikube cluster (`todo-phase4` profile)
- [ ] T011 · Enable `ingress` and `metrics-server` addons
- [ ] T012 · Configure Docker env (`eval $(minikube docker-env)`)
- [ ] T013 · Build backend image in Minikube's Docker registry

### Phase D — Helm Chart
- [ ] T014 · Create `helm/todo-app/` directory structure
- [ ] T015 · `Chart.yaml`
- [ ] T016 · `.helmignore`
- [ ] T017 · `values.yaml`
- [ ] T018 · `values.local.yaml`
- [ ] T019 · `templates/_helpers.tpl`
- [ ] T020 · `templates/namespace.yaml`
- [ ] T021 · `templates/backend-configmap.yaml` (kubectl-ai or Claude Code)
- [ ] T022 · `templates/backend-secret.yaml`
- [ ] T023 · `templates/backend-deployment.yaml` (kubectl-ai or Claude Code)
- [ ] T024 · `templates/backend-service.yaml` (kubectl-ai or Claude Code)
- [ ] T025 · `templates/frontend-configmap.yaml`
- [ ] T026 · `templates/frontend-secret.yaml`
- [ ] T027 · `templates/frontend-deployment.yaml` (kubectl-ai or Claude Code)
- [ ] T028 · `templates/frontend-service.yaml` (kubectl-ai or Claude Code)
- [ ] T029 · Validate: `helm lint` + `helm template` (9 resources)

### Phase E — Deploy (strict order — see ADR-002)
- [ ] T030 · Resolve `$MINIKUBE_IP`, `$BACKEND_URL`, `$FRONTEND_URL`, secrets
- [ ] T031 · Helm dry-run — review output ← HUMAN APPROVAL REQUIRED
- [ ] T032 · Helm apply — create all K8s resources
- [ ] T033 · Wait for backend pod Ready + curl /health ← GATE for T034
- [ ] T034 · Build frontend image with `--build-arg NEXT_PUBLIC_API_URL`
- [ ] T035 · Helm upgrade — trigger frontend Deployment rollout
- [ ] T036 · Verify all pods Running, 0 Restarts

### Phase F — AIOps Docs
- [ ] T037 · `kagent/deploy-todo-app.yaml` — create workflow file
- [ ] T038 · `kagent/aiops-log.md` — fill in all invocation results

### Phase G — Smoke Tests
- [ ] T039 · Automated curl smoke tests (4 tests, all must PASS)
- [ ] T040 · Manual browser verification (10-step checklist)

---

## Rollback Quick Reference

```bash
# Undo Helm release (removes all K8s resources)
helm uninstall todo-app -n todo-app

# Remove namespace entirely
kubectl delete namespace todo-app

# Undo app code changes (A-phase tasks)
git checkout -- frontend/next.config.ts backend/main.py
git clean -f frontend/src/app/api/health/

# Nuclear: delete Minikube cluster
minikube delete --profile todo-phase4
```

---

*Tasks authored by Claude Code Agent — Spec-Kit Plus workflow.*
*Spec: specs/014-phase4-advance-deployment/spec.md v1.0.0*
*Plan: specs/014-phase4-advance-deployment/plan.md v1.0.0*
*Constitution: .specify/memory/constitution.md v2.0.0*
