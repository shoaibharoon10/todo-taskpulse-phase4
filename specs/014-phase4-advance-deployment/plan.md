# Plan 014 — Phase IV Advance: Local Kubernetes Deployment

```
Plan Number:      014
Version:          1.0.0
Status:           READY FOR EXECUTION
Created:          2026-03-12
Spec Ref:         specs/014-phase4-advance-deployment/spec.md v1.0.0
Constitution Ref: .specify/memory/constitution.md v2.0.0
Author:           Claude Code Agent
```

---

## Pre-Flight: Tool Availability Check

Run these checks BEFORE starting Phase A. Record results below each.

```bash
# 1. Gordon (Docker AI)
docker ai ask "hello" 2>/dev/null && echo "Gordon: AVAILABLE" || echo "Gordon: UNAVAILABLE — Claude Code fallback active"

# 2. kubectl-ai
kubectl ai "list namespaces" 2>/dev/null && echo "kubectl-ai: AVAILABLE" || echo "kubectl-ai: UNAVAILABLE — Claude Code fallback active"

# 3. Kagent
kagent version 2>/dev/null && echo "Kagent: AVAILABLE" || echo "Kagent: UNAVAILABLE — manual step execution active"

# 4. Minikube
minikube version && echo "Minikube: AVAILABLE" || echo "STOP: Install Minikube before proceeding"

# 5. Helm
helm version && echo "Helm: AVAILABLE" || echo "STOP: Install Helm before proceeding"

# 6. Docker Desktop
docker info && echo "Docker Desktop: RUNNING" || echo "STOP: Start Docker Desktop before proceeding"
```

> Record availability status here before executing Phase A.
> Minikube and Helm are mandatory. Gordon, kubectl-ai, and Kagent have Claude Code fallbacks.

---

## Critical Sequencing Note

> **READ BEFORE STARTING**
>
> `NEXT_PUBLIC_API_URL` is baked into the frontend JS bundle at `docker build` time.
> This means you cannot build the frontend image until you know the backend's NodePort URL.
> The backend must be deployed to Minikube FIRST to get its NodePort URL.
>
> **Correct order:**
> ```
> Phase C → deploy Minikube cluster
> Phase D → build + deploy backend only
> Phase B2 → NOW build frontend image (with backend URL known)
> Phase E → deploy frontend
> ```
>
> The phases below are structured to reflect this. Do not reorder Phase C/D/E steps.

---

## Phase A — Prerequisites (App Code Changes Only)

> These are the only changes to application source code. All other phases are infrastructure-only.
> Constitutional rule: FastAPI stays Auth-Agnostic. No other app logic changes.

---

### A1. Add `output: 'standalone'` to `frontend/next.config.ts`

**Why:** Next.js standalone mode produces a self-contained `server.js` in `.next/standalone/`.
Without this, the Docker runner stage would need all of `node_modules` (~300MB+).

**Current file (`frontend/next.config.ts`):**
```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
};

export default nextConfig;
```

**Updated file:**
```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  output: "standalone",
};

export default nextConfig;
```

**File:** `frontend/next.config.ts`

---

### A2. Add `GET /health` to `backend/main.py`

**Why:** Kubernetes liveness and readiness probes require a dedicated health endpoint.
The FastAPI `/docs` endpoint exists but carries Swagger UI overhead. A `/health` route
returns a minimal JSON response with zero DB interaction.

**Add this block** immediately after the CORS middleware block in `backend/main.py`:

```python
@app.get("/health")
def health():
    return {"status": "ok"}
```

**Full updated `backend/main.py`** (for reference — only the health endpoint is new):
```python
import os
from contextlib import asynccontextmanager
from typing import List, Optional

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session, select

from database import create_db_and_tables, engine
from models import Todo, TodoCreate, TodoUpdate


def get_session():
    with Session(engine) as session:
        yield session


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("Creating tables..")
    create_db_and_tables()
    yield
    print("Tables created.")


app = FastAPI(lifespan=lifespan)

ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Health Check ─────────────────────────────────────────────────────────────
@app.get("/health")
def health():
    return {"status": "ok"}


# ── Todo Endpoints ────────────────────────────────────────────────────────────
class TodoCreateWithUserId(TodoCreate):
    user_id: str

@app.post("/todos/", response_model=Todo)
def create_todo(todo: TodoCreateWithUserId, session: Session = Depends(get_session)):
    db_todo = Todo.model_validate(todo)
    session.add(db_todo)
    session.commit()
    session.refresh(db_todo)
    return db_todo


@app.get("/todos/", response_model=List[Todo])
def read_todos(session: Session = Depends(get_session)):
    todos = session.exec(select(Todo)).all()
    return todos


@app.get("/todos/{todo_id}", response_model=Todo)
def read_todo(todo_id: int, session: Session = Depends(get_session)):
    todo = session.get(Todo, todo_id)
    if not todo:
        raise HTTPException(status_code=404, detail="Todo not found")
    return todo


@app.patch("/todos/{todo_id}", response_model=Todo)
def update_todo(todo_id: int, todo: TodoUpdate, session: Session = Depends(get_session)):
    db_todo = session.get(Todo, todo_id)
    if not db_todo:
        raise HTTPException(status_code=404, detail="Todo not found")
    todo_data = todo.model_dump(exclude_unset=True)
    for key, value in todo_data.items():
        setattr(db_todo, key, value)
    session.add(db_todo)
    session.commit()
    session.refresh(db_todo)
    return db_todo


@app.delete("/todos/{todo_id}")
def delete_todo(todo_id: int, session: Session = Depends(get_session)):
    todo = session.get(Todo, todo_id)
    if not todo:
        raise HTTPException(status_code=404, detail="Todo not found")
    session.delete(todo)
    session.commit()
    return {"ok": True}
```

**File:** `backend/main.py`

---

### A3. Create Frontend Health Route

**File:** `frontend/src/app/api/health/route.ts`

```typescript
import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ status: "ok" });
}
```

**Verify locally:**
```bash
# In frontend/ directory — start dev server
npm run dev

# In a separate terminal
curl http://localhost:3000/api/health
# Expected: {"status":"ok"}
```

---

### A4. Create `.gitignore` Entry

Add to root `.gitignore` (or create if missing):
```
# Helm secrets — never commit
helm/todo-app/values.secrets.yaml

# Kagent env
kagent/.env
```

---

### A5. Gordon Availability Check & Dockerfile Strategy Decision

```bash
docker ai ask "hello" 2>/dev/null \
  && echo "STRATEGY: Gordon PRIMARY" \
  || echo "STRATEGY: Claude Code FALLBACK — proceeding with plan Dockerfiles directly"
```

If Gordon is **AVAILABLE**: use the Gordon invocations shown in Phase B.
If Gordon is **UNAVAILABLE**: use the Claude Code–generated Dockerfiles verbatim from Phase B.

Both produce identical output. Gordon is preferred for its interactive debugging capability.

---

## Phase B — Containerization

> Dockerfiles are written here but images are NOT built yet.
> Images are built in Phase C (after Minikube is running) so they land in Minikube's registry.

---

### B1. Backend `.dockerignore`

**File:** `backend/.dockerignore`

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

---

### B2. Backend `Dockerfile`

**File:** `backend/Dockerfile`

**Gordon invocation (primary — run if Gordon AVAILABLE):**
```bash
docker ai ask "Write a multi-stage Dockerfile for a Python 3.13 FastAPI app that uses uv for package management. Requirements: Stage 1 (builder) uses python:3.13-slim, installs uv via pip, runs uv sync --frozen --no-dev to install dependencies into .venv. Stage 2 (runner) uses python:3.13-slim, copies the .venv from builder and the app Python files (main.py, models.py, database.py), adds .venv/bin to PATH, exposes port 8000, and runs uvicorn main:app on 0.0.0.0:8000. No .env file should be copied. psycopg2-binary is pre-compiled so no build tools needed in runner."
```

**Claude Code fallback (use if Gordon UNAVAILABLE — or paste Gordon's reviewed output):**
```dockerfile
# ── Stage 1: Builder ──────────────────────────────────────────────────────────
FROM python:3.13-slim AS builder

WORKDIR /app

# Install uv
RUN pip install uv --no-cache-dir

# Copy dependency manifests first (layer cache optimization)
COPY pyproject.toml uv.lock ./

# Install all production dependencies into .venv
RUN uv sync --frozen --no-dev

# Copy application source (after deps to preserve cache on code-only changes)
COPY main.py models.py database.py ./

# ── Stage 2: Runner ───────────────────────────────────────────────────────────
FROM python:3.13-slim AS runner

WORKDIR /app

# Copy virtual environment from builder
COPY --from=builder /app/.venv /app/.venv

# Copy only the application source files needed at runtime
COPY --from=builder /app/main.py ./
COPY --from=builder /app/models.py ./
COPY --from=builder /app/database.py ./

# Put .venv on PATH so uvicorn and all deps are found
ENV PATH="/app/.venv/bin:$PATH"

# Runtime: all secrets injected via Kubernetes Secrets (no .env in image)
EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

**Verify Dockerfile syntax (no build yet):**
```bash
docker build --no-cache --dry-run -f backend/Dockerfile backend/ 2>/dev/null \
  && echo "PASS: Dockerfile syntax ok" \
  || echo "NOTE: --dry-run not supported on this Docker version; proceed to Phase C to build"
```

---

### B3. Frontend `.dockerignore`

**File:** `frontend/.dockerignore`

```
# Node artifacts
node_modules/
npm-debug.log*
yarn-debug.log*
yarn-error.log*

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

# Docs and scripts
README.md
scripts/
check-db.js

# TypeScript cache
*.tsbuildinfo

# Drizzle migrations (not needed at runtime)
drizzle/
```

---

### B4. Frontend `Dockerfile`

**File:** `frontend/Dockerfile`

**Gordon invocation (primary — run if Gordon AVAILABLE):**
```bash
docker ai ask "Write a 3-stage Dockerfile for Next.js 16 using node:20-alpine. Stage 1 (deps): installs all npm dependencies with npm ci including devDependencies because they are needed to compile TypeScript and build Next.js. Stage 2 (builder): copies node_modules from stage 1, copies source, accepts NEXT_PUBLIC_API_URL and NEXT_PUBLIC_APP_URL as build ARGs, sets them as ENV so Next.js bakes them into the JS bundle, then runs npm run build. Stage 3 (runner): uses node:20-alpine, sets NODE_ENV=production, copies .next/standalone (the self-contained server), copies .next/static into .next/static, copies public folder, exposes port 3000, runs with node server.js."
```

**Claude Code fallback:**
```dockerfile
# ── Stage 1: Dependencies ─────────────────────────────────────────────────────
FROM node:20-alpine AS deps

WORKDIR /app

# Copy package manifests
COPY package.json package-lock.json ./

# Install ALL dependencies (including devDeps — needed for TypeScript + Next.js build)
RUN npm ci

# ── Stage 2: Builder ──────────────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Copy installed node_modules from deps stage
COPY --from=deps /app/node_modules ./node_modules

# Copy all source files
COPY . .

# NEXT_PUBLIC_* vars are baked into the JS bundle at build time.
# They MUST be passed as --build-arg when running docker build.
# They CANNOT be changed at container runtime — they are static in the bundle.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_APP_URL

ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL

# Build the Next.js app (requires output: 'standalone' in next.config.ts)
RUN npm run build

# ── Stage 3: Runner ───────────────────────────────────────────────────────────
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

# Copy the standalone server bundle (self-contained — no node_modules needed)
COPY --from=builder /app/.next/standalone ./

# Copy static assets (CSS, JS chunks, images)
COPY --from=builder /app/.next/static ./.next/static

# Copy public directory (SVGs, favicons, etc.)
COPY --from=builder /app/public ./public

EXPOSE 3000

# Runtime secrets (DATABASE_URL, BETTER_AUTH_SECRET) are injected by
# Kubernetes Secrets at pod startup — they are NOT in this image.
CMD ["node", "server.js"]
```

> **Why `npm ci` (not `--only=production`) in Stage 1?**
> The builder stage needs `devDependencies`: TypeScript compiler (`typescript`), Tailwind CSS
> (`tailwindcss`, `@tailwindcss/postcss`), Next.js ESLint config, and type definitions.
> These are needed only at build time. The runner stage copies only `.next/standalone` — no
> `node_modules` directory at all, keeping the final image slim.

---

## Phase C — Minikube Cluster Setup

> This phase sets up the local K8s cluster and configures the Docker environment
> so all subsequent `docker build` commands push images directly into Minikube's registry.

---

### C1. Start Minikube Cluster

```bash
# Start with docker driver (requires Docker Desktop running)
minikube start \
  --profile todo-phase4 \
  --driver=docker \
  --cpus=2 \
  --memory=4096

# Verify node is Ready
kubectl get nodes --context=todo-phase4
# Expected: NAME         STATUS   ROLES           AGE   VERSION
#           minikube     Ready    control-plane   ...   v1.x.x
```

---

### C2. Enable Required Addons

```bash
minikube addons enable ingress --profile todo-phase4
minikube addons enable metrics-server --profile todo-phase4

# Verify addons
minikube addons list --profile todo-phase4 | grep -E "ingress|metrics-server"
# Expected: ingress                  todo-phase4  enabled  ...
#           metrics-server           todo-phase4  enabled  ...
```

---

### C3. Configure Docker Environment

> This is the most critical step. It points your local Docker CLI at Minikube's internal
> Docker daemon. All `docker build` after this command push images INTO the cluster.

**Bash / Git Bash (Windows):**
```bash
eval $(minikube docker-env --profile todo-phase4)

# Verify — you should see Minikube's internal images
docker images | grep k8s
```

**PowerShell (Windows — if not using Bash):**
```powershell
& minikube docker-env --profile todo-phase4 | Invoke-Expression
```

> **IMPORTANT:** This environment change is SESSION-SCOPED. If you open a new terminal,
> you must run `eval $(minikube docker-env --profile todo-phase4)` again.
> Every `docker build` command in Phases C-E must run in this same terminal session.

---

### C4. Build Backend Image (Inside Minikube's Docker)

```bash
# Run from repo root — Docker context is the backend/ directory
docker build \
  --no-cache \
  -t todo-backend:latest \
  -f backend/Dockerfile \
  backend/

# Verify image is in Minikube's registry
docker images | grep todo-backend
# Expected: todo-backend    latest    <hash>    ...
```

**Gordon debug (if build fails):**
```bash
docker ai ask "My Python 3.13 uv-based Dockerfile fails at 'uv sync --frozen'. The error is: [paste actual error]. What is the cause and fix?"
```

**Sanity test (optional — run locally before K8s):**
```bash
docker run --rm \
  -e DATABASE_URL="<your-neon-url>" \
  -p 8000:8000 \
  todo-backend:latest &

sleep 3
curl http://localhost:8000/health
# Expected: {"status":"ok"}

kill %1
```

---

## Phase D — Helm Chart Creation

> Helm chart is scaffolded here. Backend gets deployed first (Phase D-end / Phase E-start)
> so its NodePort URL is known before the frontend image is built.

---

### D1. Create Directory Structure

```bash
mkdir -p helm/todo-app/templates
mkdir -p kagent
```

---

### D2. `helm/todo-app/Chart.yaml`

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

---

### D3. `helm/todo-app/.helmignore`

```
# Helm ignore patterns
.git/
.gitignore
*.md
values.secrets.yaml
.env
.env.*
```

---

### D4. `helm/todo-app/values.yaml`

> Default values. No secrets here. Secrets are passed via `--set-string` at deploy time.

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

  # Non-secret env vars → ConfigMap
  allowedOrigins: "http://localhost:3000"

  # Secret env vars → K8s Secret
  # DO NOT set real values here. Pass via --set-string at deploy time.
  secrets:
    databaseUrl: "PLACEHOLDER"

  service:
    type: NodePort
    port: 8000
    nodePort: 30800   # Fixed: http://<minikube-ip>:30800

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

  # Non-secret env vars → ConfigMap
  # Note: NEXT_PUBLIC_* are baked at build time; these are runtime-only server vars.
  betterAuthUrl: "http://localhost:3000"

  # Secret env vars → K8s Secret
  # DO NOT set real values here. Pass via --set-string at deploy time.
  secrets:
    databaseUrl: "PLACEHOLDER"
    betterAuthSecret: "PLACEHOLDER"

  service:
    type: NodePort
    port: 3000
    nodePort: 30300   # Fixed: http://<minikube-ip>:30300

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

---

### D5. `helm/todo-app/values.local.yaml`

> Minikube-specific overrides. Committed to git (no secrets here).
> The `<minikube-ip>` placeholder is filled at deploy time in Phase E.

```yaml
# Minikube local overrides
# Run: minikube ip --profile todo-phase4  to get the IP

backend:
  allowedOrigins: "http://$(minikube ip --profile todo-phase4):30300"
  service:
    nodePort: 30800

frontend:
  betterAuthUrl: "http://$(minikube ip --profile todo-phase4):30300"
  service:
    nodePort: 30300
```

> **Note:** The `$(...)` in values.local.yaml is illustrative — you must resolve the actual
> Minikube IP before running `helm upgrade`. See Phase E for the exact commands.

---

### D6. `helm/todo-app/templates/_helpers.tpl`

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
Common labels
*/}}
{{- define "todo-app.labels" -}}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Backend selector labels
*/}}
{{- define "todo-app.backend.selectorLabels" -}}
app: todo-backend
app.kubernetes.io/name: todo-backend
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Frontend selector labels
*/}}
{{- define "todo-app.frontend.selectorLabels" -}}
app: todo-frontend
app.kubernetes.io/name: todo-frontend
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}
```

---

### D7. `helm/todo-app/templates/namespace.yaml`

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: {{ .Values.namespace }}
  labels:
    {{- include "todo-app.labels" . | nindent 4 }}
```

---

### D8. `helm/todo-app/templates/backend-configmap.yaml`

**kubectl-ai invocation (primary):**
```bash
kubectl ai "create a ConfigMap named todo-backend-config in namespace todo-app with one key: ALLOWED_ORIGINS. The value should be templatable."
```

**Claude Code fallback / reviewed output:**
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

---

### D9. `helm/todo-app/templates/backend-secret.yaml`

> Secret template. Actual value is passed at deploy time via `--set-string`.
> The template base64-encodes the value automatically (K8s handles this with `stringData`).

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

> `stringData` accepts plain text strings. Kubernetes base64-encodes them automatically.
> This is safer than manually base64-encoding in templates.

---

### D10. `helm/todo-app/templates/backend-deployment.yaml`

**kubectl-ai invocation (primary):**
```bash
kubectl ai "create a Kubernetes Deployment named todo-backend in namespace todo-app. Use image todo-backend:latest with imagePullPolicy Never. Port 8000. Load env vars from ConfigMap todo-backend-config and Secret todo-backend-secrets using envFrom. Add liveness probe GET /health port 8000 initialDelaySeconds 10 periodSeconds 15. Add readiness probe GET /health port 8000 initialDelaySeconds 5 periodSeconds 10."
```

**Claude Code fallback / reviewed output:**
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

---

### D11. `helm/todo-app/templates/backend-service.yaml`

**kubectl-ai invocation (primary):**
```bash
kubectl ai "create a NodePort service named todo-backend-svc in namespace todo-app that selects pods with label app=todo-backend, exposes port 8000 as NodePort 30800"
```

**Claude Code fallback / reviewed output:**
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

---

### D12. `helm/todo-app/templates/frontend-configmap.yaml`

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
  # NEXT_PUBLIC_* are baked at docker build time — they are NOT here.
  BETTER_AUTH_URL: {{ .Values.frontend.betterAuthUrl | quote }}
```

---

### D13. `helm/todo-app/templates/frontend-secret.yaml`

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

---

### D14. `helm/todo-app/templates/frontend-deployment.yaml`

**kubectl-ai invocation (primary):**
```bash
kubectl ai "create a Kubernetes Deployment named todo-frontend in namespace todo-app. Use image todo-frontend:latest with imagePullPolicy Never. Port 3000. Load env vars from ConfigMap todo-frontend-config and Secret todo-frontend-secrets using envFrom. Add liveness probe GET /api/health port 3000 initialDelaySeconds 15 periodSeconds 20. Add readiness probe GET /api/health port 3000 initialDelaySeconds 10 periodSeconds 10."
```

**Claude Code fallback / reviewed output:**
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

---

### D15. `helm/todo-app/templates/frontend-service.yaml`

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

---

### D16. Validate Helm Chart

```bash
# Lint — must return 0 errors, 0 warnings
helm lint helm/todo-app/

# Render all templates (no K8s connection needed)
helm template todo-app helm/todo-app/ \
  --set backend.secrets.databaseUrl="test-db-url" \
  --set frontend.secrets.databaseUrl="test-db-url" \
  --set frontend.secrets.betterAuthSecret="test-secret"

# Expected: 10 YAML documents rendered (Namespace + 2×ConfigMap + 2×Secret + 2×Deployment + 2×Service = 9)
# Count: grep "^kind:" output above | sort | uniq -c
```

---

## Phase E — Deployment Sequence

> **Mandatory order: backend deploy → get backend URL → build frontend → frontend deploy**

---

### E1. Resolve Environment Variables

```bash
# Load your secrets from root .env (do NOT export DATABASE_URL directly — pipe to helm)
# Safer: read values and pass inline to helm command

# Get Minikube IP
MINIKUBE_IP=$(minikube ip --profile todo-phase4)
echo "Minikube IP: $MINIKUBE_IP"

# Define the NodePort URLs
BACKEND_URL="http://${MINIKUBE_IP}:30800"
FRONTEND_URL="http://${MINIKUBE_IP}:30300"
echo "Backend URL: $BACKEND_URL"
echo "Frontend URL: $FRONTEND_URL"

# Read secrets from .env (do NOT log these values)
DATABASE_URL=$(grep '^DATABASE_URL=' .env | cut -d'=' -f2- | tr -d "'\"")
BETTER_AUTH_SECRET=$(grep '^BETTER_AUTH_SECRET=' .env | cut -d'=' -f2- | tr -d "'\"")
```

---

### E2. Deploy Backend (Helm — Backend Only, First Pass)

```bash
# Dry run first
helm upgrade --install todo-app helm/todo-app/ \
  --namespace todo-app \
  --create-namespace \
  --set-string backend.secrets.databaseUrl="${DATABASE_URL}" \
  --set-string frontend.secrets.databaseUrl="${DATABASE_URL}" \
  --set-string frontend.secrets.betterAuthSecret="${BETTER_AUTH_SECRET}" \
  --set backend.allowedOrigins="${FRONTEND_URL}" \
  --set frontend.betterAuthUrl="${FRONTEND_URL}" \
  --dry-run --debug 2>&1 | head -80

# Review the dry-run output. If it looks correct, proceed:
helm upgrade --install todo-app helm/todo-app/ \
  --namespace todo-app \
  --create-namespace \
  --set-string backend.secrets.databaseUrl="${DATABASE_URL}" \
  --set-string frontend.secrets.databaseUrl="${DATABASE_URL}" \
  --set-string frontend.secrets.betterAuthSecret="${BETTER_AUTH_SECRET}" \
  --set backend.allowedOrigins="${FRONTEND_URL}" \
  --set frontend.betterAuthUrl="${FRONTEND_URL}"
```

---

### E3. Wait for Backend to be Ready

```bash
# Wait up to 120 seconds for backend pod to be Ready
kubectl wait \
  --for=condition=ready pod \
  -l app=todo-backend \
  -n todo-app \
  --timeout=120s

# Verify backend health via NodePort
curl -sf "${BACKEND_URL}/health"
# Expected: {"status":"ok"}

# If curl fails, check pod logs:
kubectl logs -l app=todo-backend -n todo-app --tail=50
```

**Gordon debug (if backend pod crashes):**
```bash
# Get pod name
BACKEND_POD=$(kubectl get pod -n todo-app -l app=todo-backend -o jsonpath='{.items[0].metadata.name}')

# Get crash logs
kubectl logs $BACKEND_POD -n todo-app

# Paste logs into Gordon
docker ai ask "My FastAPI container in Kubernetes is crashing. Logs: [paste logs here]. What is the issue?"
```

---

### E4. Build Frontend Image (NOW — after backend URL is known)

```bash
# Ensure you are still in the Minikube Docker env
# (If you opened a new terminal: eval $(minikube docker-env --profile todo-phase4))

# Build with backend URL baked in
docker build \
  --no-cache \
  --build-arg NEXT_PUBLIC_API_URL="${BACKEND_URL}" \
  --build-arg NEXT_PUBLIC_APP_URL="${FRONTEND_URL}" \
  -t todo-frontend:latest \
  -f frontend/Dockerfile \
  frontend/

# Verify
docker images | grep todo-frontend
```

**Gordon debug (if frontend build fails):**
```bash
docker ai ask "My Next.js 16 Docker build fails with output: [paste error]. The Dockerfile uses 3 stages: deps (npm ci), builder (npm run build with ARGs), runner (.next/standalone). What is the cause?"
```

---

### E5. Update Helm Release for Frontend Image

> The frontend image now exists in Minikube's registry. Helm already deployed the frontend
> Deployment in E2 but the pod was in `ImagePullBackOff` (image didn't exist yet).
> Helm upgrade re-triggers the Deployment rollout now that the image is available.

```bash
# Re-apply with same values — Kubernetes will detect the image now exists and schedule the pod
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

---

### E6. Verify All Pods Running

```bash
# All pods should be Running with READY 1/1
kubectl get pods -n todo-app

# Expected output:
# NAME                             READY   STATUS    RESTARTS   AGE
# todo-backend-<hash>-<hash>       1/1     Running   0          5m
# todo-frontend-<hash>-<hash>      1/1     Running   0          2m

# Check services
kubectl get services -n todo-app

# Expected:
# NAME               TYPE       CLUSTER-IP     EXTERNAL-IP   PORT(S)          AGE
# todo-backend-svc   NodePort   10.x.x.x       <none>        8000:30800/TCP   5m
# todo-frontend-svc  NodePort   10.x.x.x       <none>        3000:30300/TCP   5m
```

---

## Phase F — AIOps Documentation & Kagent Workflow

---

### F1. Create Kagent Workflow

**File:** `kagent/deploy-todo-app.yaml`

```yaml
# Kagent Workflow: Full Todo App Deployment to Minikube
# Run: kagent run kagent/deploy-todo-app.yaml --env-file kagent/.env
#
# Required env vars (set in kagent/.env — never commit this file):
#   DATABASE_URL
#   BETTER_AUTH_SECRET
#   MINIKUBE_PROFILE=todo-phase4

name: deploy-todo-app
version: "1.0"
description: >
  Reproducible deployment of Todo Chatbot (Phase 4) to local Minikube cluster.
  Builds Docker images, validates Helm chart, deploys with human approval gate,
  and runs smoke tests.

env:
  MINIKUBE_PROFILE: "todo-phase4"

steps:
  # ── Preflight ──────────────────────────────────────────────────────────────
  - id: check-cluster
    description: Verify Minikube cluster is running and accessible
    command: kubectl get nodes --context=${MINIKUBE_PROFILE}
    on_failure: stop
    failure_message: "Minikube cluster not running. Run: minikube start --profile ${MINIKUBE_PROFILE} --driver=docker"

  - id: configure-docker-env
    description: Point Docker CLI at Minikube's Docker daemon
    command: eval $(minikube docker-env --profile ${MINIKUBE_PROFILE})
    note: "This step is informational — the caller must run this in their shell session."

  - id: resolve-urls
    description: Resolve Minikube NodePort URLs
    command: |
      echo "MINIKUBE_IP=$(minikube ip --profile ${MINIKUBE_PROFILE})"
      echo "BACKEND_URL=http://$(minikube ip --profile ${MINIKUBE_PROFILE}):30800"
      echo "FRONTEND_URL=http://$(minikube ip --profile ${MINIKUBE_PROFILE}):30300"

  # ── Build Images ───────────────────────────────────────────────────────────
  - id: build-backend
    description: Build todo-backend Docker image in Minikube's Docker environment
    command: docker build --no-cache -t todo-backend:latest -f backend/Dockerfile backend/
    on_failure: stop

  - id: build-frontend
    description: Build todo-frontend image with baked NEXT_PUBLIC vars
    command: >
      docker build
      --no-cache
      --build-arg NEXT_PUBLIC_API_URL=http://$(minikube ip --profile ${MINIKUBE_PROFILE}):30800
      --build-arg NEXT_PUBLIC_APP_URL=http://$(minikube ip --profile ${MINIKUBE_PROFILE}):30300
      -t todo-frontend:latest
      -f frontend/Dockerfile
      frontend/
    on_failure: stop

  # ── Validate Helm ──────────────────────────────────────────────────────────
  - id: helm-lint
    description: Validate Helm chart syntax and structure
    command: helm lint helm/todo-app/
    on_failure: stop

  - id: helm-dry-run
    description: Preview all Kubernetes resources before applying
    command: >
      helm upgrade --install todo-app helm/todo-app/
      --namespace todo-app
      --create-namespace
      --set-string backend.secrets.databaseUrl="${DATABASE_URL}"
      --set-string frontend.secrets.databaseUrl="${DATABASE_URL}"
      --set-string frontend.secrets.betterAuthSecret="${BETTER_AUTH_SECRET}"
      --set backend.allowedOrigins="http://$(minikube ip --profile ${MINIKUBE_PROFILE}):30300"
      --set frontend.betterAuthUrl="http://$(minikube ip --profile ${MINIKUBE_PROFILE}):30300"
      --dry-run --debug

  # ── Deploy ─────────────────────────────────────────────────────────────────
  - id: helm-apply
    description: Apply Helm release to Minikube cluster
    requires_human_approval: true
    approval_message: "Review dry-run output above. Approve to deploy to cluster."
    command: >
      helm upgrade --install todo-app helm/todo-app/
      --namespace todo-app
      --create-namespace
      --set-string backend.secrets.databaseUrl="${DATABASE_URL}"
      --set-string frontend.secrets.databaseUrl="${DATABASE_URL}"
      --set-string frontend.secrets.betterAuthSecret="${BETTER_AUTH_SECRET}"
      --set backend.allowedOrigins="http://$(minikube ip --profile ${MINIKUBE_PROFILE}):30300"
      --set frontend.betterAuthUrl="http://$(minikube ip --profile ${MINIKUBE_PROFILE}):30300"
    on_failure: rollback

  - id: wait-backend
    description: Wait for backend pod to reach Ready state
    command: kubectl wait --for=condition=ready pod -l app=todo-backend -n todo-app --timeout=120s
    on_failure: stop

  - id: wait-frontend
    description: Wait for frontend pod to reach Ready state
    command: kubectl wait --for=condition=ready pod -l app=todo-frontend -n todo-app --timeout=180s
    on_failure: stop

  # ── Smoke Tests ────────────────────────────────────────────────────────────
  - id: smoke-backend-health
    description: Verify backend health endpoint responds
    command: >
      curl -sf http://$(minikube ip --profile ${MINIKUBE_PROFILE}):30800/health
      | grep '"status":"ok"'
      && echo "PASS: backend /health"
      || (echo "FAIL: backend /health" && exit 1)

  - id: smoke-frontend-health
    description: Verify frontend health endpoint responds
    command: >
      curl -sf http://$(minikube ip --profile ${MINIKUBE_PROFILE}):30300/api/health
      | grep '"status":"ok"'
      && echo "PASS: frontend /api/health"
      || (echo "FAIL: frontend /api/health" && exit 1)

  - id: print-urls
    description: Print final access URLs
    command: |
      echo "============================================"
      echo "  Todo Phase 4 — Deployment Complete"
      echo "============================================"
      echo "  Frontend: http://$(minikube ip --profile ${MINIKUBE_PROFILE}):30300"
      echo "  Backend:  http://$(minikube ip --profile ${MINIKUBE_PROFILE}):30800"
      echo "  Docs:     http://$(minikube ip --profile ${MINIKUBE_PROFILE}):30800/docs"
      echo "============================================"

rollback:
  description: Rollback on deploy failure
  command: helm rollback todo-app -n todo-app
```

**Kagent invocation (if Kagent is available):**
```bash
# Create kagent env file (never commit this)
cat > kagent/.env << 'EOF'
DATABASE_URL=<paste from .env>
BETTER_AUTH_SECRET=<paste from .env>
EOF

# Run the workflow
kagent run kagent/deploy-todo-app.yaml --env-file kagent/.env
```

**Fallback (Kagent unavailable):** Execute each `command` block in the steps above manually
in the order listed. The step IDs serve as your manual checklist.

---

### F2. AIOps Invocation Log Template

**File:** `kagent/aiops-log.md` — fill this in during and after implementation.

```markdown
# AIOps Invocation Log — Phase 4 Deployment

Date: 2026-03-12
Operator: <name>

## Tool Availability

| Tool | Status | Version |
|---|---|---|
| Gordon | AVAILABLE / UNAVAILABLE | docker --version |
| kubectl-ai | AVAILABLE / UNAVAILABLE | kubectl ai version |
| Kagent | AVAILABLE / UNAVAILABLE | kagent version |

## Gordon Invocations

### G-01: Backend Dockerfile Generation
**Prompt:** `docker ai ask "..."`
**Outcome:** USED / SKIPPED (fallback)
**Notes:**

### G-02: Frontend Dockerfile Generation
**Prompt:** `docker ai ask "..."`
**Outcome:** USED / SKIPPED (fallback)
**Notes:**

## kubectl-ai Invocations

### K-01: Backend Deployment manifest
**Prompt:** `kubectl ai "..."`
**Outcome:** USED / SKIPPED (fallback)
**Notes:**

### K-02: Backend Service manifest
**Prompt:** `kubectl ai "..."`
**Outcome:** USED / SKIPPED (fallback)
**Notes:**

### K-03: Frontend Deployment manifest
**Prompt:** `kubectl ai "..."`
**Outcome:** USED / SKIPPED (fallback)
**Notes:**

### K-04: Frontend Service manifest
**Prompt:** `kubectl ai "..."`
**Outcome:** USED / SKIPPED (fallback)
**Notes:**

## Kagent Workflow

**Workflow:** kagent/deploy-todo-app.yaml
**Executed:** YES / NO (manual steps used)
**Steps requiring human approval:** helm-apply
**Notes:**

## Issues Encountered

1.
2.

## Final Status

- [ ] All pods Running
- [ ] Smoke tests passing
- [ ] URLs documented
```

---

## Phase G — Full Smoke Test

Run these commands after Phase E completes successfully.

```bash
MINIKUBE_IP=$(minikube ip --profile todo-phase4)
BACKEND_URL="http://${MINIKUBE_IP}:30800"
FRONTEND_URL="http://${MINIKUBE_IP}:30300"

echo "=== Automated Smoke Tests ==="

# Test 1: Backend health
curl -sf "${BACKEND_URL}/health" | grep '"status":"ok"' \
  && echo "PASS 1/4: Backend /health" \
  || echo "FAIL 1/4: Backend /health"

# Test 2: Backend API docs accessible
curl -sf "${BACKEND_URL}/docs" -o /dev/null \
  && echo "PASS 2/4: Backend /docs" \
  || echo "FAIL 2/4: Backend /docs"

# Test 3: Backend todos endpoint accessible
curl -sf "${BACKEND_URL}/todos/" \
  && echo "PASS 3/4: Backend /todos/" \
  || echo "FAIL 3/4: Backend /todos/"

# Test 4: Frontend health
curl -sf "${FRONTEND_URL}/api/health" | grep '"status":"ok"' \
  && echo "PASS 4/4: Frontend /api/health" \
  || echo "FAIL 4/4: Frontend /api/health"

echo ""
echo "=== Manual Browser Tests ==="
echo "Open: ${FRONTEND_URL}"
echo "Steps:"
echo "  1. Landing page shows 'Todo Phase 4'"
echo "  2. Sign Up → create test@example.com"
echo "  3. Login with test@example.com"
echo "  4. Dashboard loads"
echo "  5. Add task 'Phase 4 test task'"
echo "  6. Toggle complete → strikethrough appears"
echo "  7. Delete task → removed from list"
echo "  8. Sign out → redirected to landing page"
```

---

## Quick Reference: All Files Created by This Plan

| File | Phase | Status |
|---|---|---|
| `frontend/next.config.ts` | A1 | Modified |
| `backend/main.py` | A2 | Modified |
| `frontend/src/app/api/health/route.ts` | A3 | New |
| `backend/.dockerignore` | B1 | New |
| `backend/Dockerfile` | B2 | New |
| `frontend/.dockerignore` | B3 | New |
| `frontend/Dockerfile` | B4 | New |
| `helm/todo-app/Chart.yaml` | D2 | New |
| `helm/todo-app/.helmignore` | D3 | New |
| `helm/todo-app/values.yaml` | D4 | New |
| `helm/todo-app/values.local.yaml` | D5 | New |
| `helm/todo-app/templates/_helpers.tpl` | D6 | New |
| `helm/todo-app/templates/namespace.yaml` | D7 | New |
| `helm/todo-app/templates/backend-configmap.yaml` | D8 | New |
| `helm/todo-app/templates/backend-secret.yaml` | D9 | New |
| `helm/todo-app/templates/backend-deployment.yaml` | D10 | New |
| `helm/todo-app/templates/backend-service.yaml` | D11 | New |
| `helm/todo-app/templates/frontend-configmap.yaml` | D12 | New |
| `helm/todo-app/templates/frontend-secret.yaml` | D13 | New |
| `helm/todo-app/templates/frontend-deployment.yaml` | D14 | New |
| `helm/todo-app/templates/frontend-service.yaml` | D15 | New |
| `kagent/deploy-todo-app.yaml` | F1 | New |
| `kagent/aiops-log.md` | F2 | New |

**Files NOT changed (constitutional lock):**
`backend/models.py` · `backend/database.py` · `frontend/src/db/index.ts` ·
`frontend/src/db/schema.ts` · `frontend/src/lib/auth.ts` · `frontend/middleware.ts`

---

## Rollback Procedure

If the deployment fails and you need to return to a clean state:

```bash
# 1. Remove Helm release
helm uninstall todo-app -n todo-app

# 2. Delete namespace (removes all K8s resources)
kubectl delete namespace todo-app

# 3. Stop Minikube (if needed)
minikube stop --profile todo-phase4

# 4. Delete Minikube cluster entirely (nuclear option)
minikube delete --profile todo-phase4

# App code changes (A1, A2, A3) can be reverted with:
# git checkout -- frontend/next.config.ts backend/main.py
# git clean -f frontend/src/app/api/health/
```

---

*Plan authored by Claude Code Agent.*
*Spec: specs/014-phase4-advance-deployment/spec.md v1.0.0*
*Constitution: .specify/memory/constitution.md v2.0.0*
