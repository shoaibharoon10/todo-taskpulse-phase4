# Spec 014 — Phase IV Advance: Local Kubernetes Deployment

```
Spec Number:      014
Version:          1.0.0
Status:           APPROVED
Created:          2026-03-12
Last Updated:     2026-03-12
Constitution Ref: .specify/memory/constitution.md v2.0.0 (Chapter 4 & 5)
Phase:            4 Advance
Supersedes:       N/A (first infra spec)
```

---

## 1. Objective

Containerize the Todo Chatbot (frontend + backend) into production-grade Docker images,
package them with Helm, and deploy the full application stack on a local Minikube cluster —
using the AIOps toolchain (Gordon, kubectl-ai, Kagent) as the primary implementation driver,
with Claude Code as the universal fallback.

**Success Definition:** Running `minikube service todo-frontend-svc --profile todo-phase4`
opens the Todo Chatbot in the browser with full auth and CRUD functionality, served entirely
from containers inside the local Kubernetes cluster.

---

## 2. Scope

### 2.1 In Scope

| ID | Feature |
|---|---|
| F-01 | Backend Dockerfile (multi-stage, FastAPI/Python 3.13) |
| F-02 | Frontend Dockerfile (multi-stage, Next.js 16, standalone output) |
| F-03 | Minikube cluster setup (profile: `todo-phase4`) |
| F-04 | Helm chart scaffolding (`helm/todo-app/`) |
| F-05 | Helm templates: Deployments, Services, ConfigMaps, Secrets |
| F-06 | Gordon AI integration for Docker build/debug operations |
| F-07 | kubectl-ai integration for K8s manifest generation |
| F-08 | Kagent workflow for multi-step K8s deployment automation |
| F-09 | Health check endpoints (liveness + readiness) for both services |
| F-10 | End-to-end smoke test: auth login → create todo → verify in browser |

### 2.2 Out of Scope

- Cloud deployment (Vercel, Render, Railway) — Phase 5
- Horizontal Pod Autoscaling (HPA) — not needed for local dev
- In-cluster PostgreSQL — Neon remains the external DB
- CI/CD pipeline — no GitHub Actions in Phase 4
- TLS/HTTPS on Minikube — HTTP is acceptable for local K8s
- Production image registry (Docker Hub, GHCR) — local Minikube registry only

---

## 3. Constitutional Constraints

> These constraints are inherited from the ratified constitution. This spec cannot override them.

| Constraint | Source |
|---|---|
| Auth is exclusively in the Next.js container (Better Auth + Drizzle) | Constitution §2.2 |
| FastAPI must remain Auth-Agnostic — no User/Session models | Constitution §2.2 |
| Every DB query must filter by `user_id` | Constitution §2.3 |
| `ssl: { rejectUnauthorized: false }` must remain in `frontend/src/db/index.ts` | Constitution §2.4 |
| `user_id` in Todo model must be `str`, not `int` | Constitution §2.4 |
| No URL or secret hardcoded — all via env vars | Constitution §2.6 |
| `NEXT_PUBLIC_*` vars baked at build time — must be Docker `--build-arg` | Constitution §5.4 |
| Every Deployment must have `livenessProbe` + `readinessProbe` | Constitution §6.4 |
| Python managed with `uv`; Node.js with `npm` | Constitution §6.5 |

---

## 4. AIOps Tool Assignment

> Each feature is assigned a primary tool and a fallback. Implementation MUST attempt
> the primary tool first. Only if unavailable should the fallback be used.

| Feature | Primary Tool | Fallback |
|---|---|---|
| F-01 Backend Dockerfile | Gordon (`docker ai ask`) | Claude Code writes Dockerfile directly |
| F-02 Frontend Dockerfile | Gordon (`docker ai ask`) | Claude Code writes Dockerfile directly |
| F-03 Minikube setup | CLI commands (deterministic) | N/A — no AI needed |
| F-04 Helm chart scaffold | kubectl-ai or Kagent | Claude Code generates all templates |
| F-05 Helm templates | kubectl-ai (`kubectl ai "..."`) | Claude Code generates YAML |
| F-06 Gordon integration | Docker Desktop ≥ 4.27 | Skip; use fallback for F-01/F-02 |
| F-07 kubectl-ai integration | krew plugin or standalone binary | Skip; use Claude Code fallback |
| F-08 Kagent workflow | Kagent CLI + workflow YAML | Break into individual kubectl steps |
| F-09 Health endpoints | Code change (FastAPI + Next.js) | N/A — must be implemented |
| F-10 Smoke test | Manual browser + curl | N/A |

---

## 5. Feature Specifications

---

### F-01: Backend Dockerfile

**Goal:** A minimal, production-safe multi-stage Docker image for the FastAPI backend.

**Base images:**
- Builder: `python:3.13-slim`
- Runner: `python:3.13-slim`

**Build stages:**

```
Stage 1 — builder
  WORKDIR /app
  COPY pyproject.toml uv.lock ./
  RUN pip install uv --no-cache-dir
  RUN uv sync --frozen --no-dev
  COPY . .

Stage 2 — runner
  WORKDIR /app
  COPY --from=builder /app/.venv /app/.venv
  COPY --from=builder /app/main.py /app/main.py
  COPY --from=builder /app/models.py /app/models.py
  COPY --from=builder /app/database.py /app/database.py
  ENV PATH="/app/.venv/bin:$PATH"
  EXPOSE 8000
  CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

**Constraints:**
- No `.env` file copied into the image — all secrets injected at runtime by Kubernetes Secrets.
- `psycopg2-binary` is pre-compiled; no `build-essential` needed in runner stage.
- Image must pass `docker scout quickview` with no critical CVEs (aspirational).

**File location:** `backend/Dockerfile`

**Gordon invocation (primary):**
```bash
docker ai ask "Write a multi-stage Dockerfile for a FastAPI app using Python 3.13 and uv package manager. Stage 1 installs dependencies with uv sync --frozen. Stage 2 is a slim runner that copies the venv and runs uvicorn on port 8000."
```

---

### F-02: Frontend Dockerfile

**Goal:** A multi-stage Docker image for the Next.js 16 frontend using standalone output mode.

**Pre-requisite:** `next.config.ts` must have `output: 'standalone'` enabled before building.

**Base images:**
- Builder: `node:20-alpine`
- Runner: `node:20-alpine`

**Build stages:**

```
Stage 1 — deps
  WORKDIR /app
  COPY package.json package-lock.json ./
  RUN npm ci --only=production

Stage 2 — builder
  WORKDIR /app
  COPY --from=deps /app/node_modules ./node_modules
  COPY . .
  ARG NEXT_PUBLIC_API_URL
  ARG NEXT_PUBLIC_APP_URL
  ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
  ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
  RUN npm run build

Stage 3 — runner
  WORKDIR /app
  ENV NODE_ENV=production
  COPY --from=builder /app/.next/standalone ./
  COPY --from=builder /app/.next/static ./.next/static
  COPY --from=builder /app/public ./public
  EXPOSE 3000
  CMD ["node", "server.js"]
```

**Constraints:**
- `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_APP_URL` MUST be passed as `--build-arg` at `docker build` time.
  These values are baked into the JS bundle and cannot be changed at runtime.
- `DATABASE_URL` and `BETTER_AUTH_SECRET` are runtime secrets — injected by K8s Secret, NOT baked.
- The `next.config.ts` change (`output: 'standalone'`) is a code change required before F-02 can execute.

**File location:** `frontend/Dockerfile`

**Gordon invocation (primary):**
```bash
docker ai ask "Write a 3-stage Dockerfile for Next.js 16 using node:20-alpine. Stage 1: install deps with npm ci. Stage 2: build with npm run build, accepting NEXT_PUBLIC_API_URL and NEXT_PUBLIC_APP_URL as ARGs baked into the bundle. Stage 3: run using .next/standalone output on port 3000."
```

---

### F-03: Minikube Cluster Setup

**Goal:** Initialize a named Minikube cluster with required addons.

**Profile name:** `todo-phase4`
**Driver:** `docker` (requires Docker Desktop running)
**Required addons:** `ingress`, `metrics-server`

**Setup sequence:**
```bash
# 1. Start cluster
minikube start --profile todo-phase4 --driver=docker

# 2. Enable addons
minikube addons enable ingress --profile todo-phase4
minikube addons enable metrics-server --profile todo-phase4

# 3. Point local Docker CLI at Minikube's Docker daemon
eval $(minikube docker-env --profile todo-phase4)
# (On Windows PowerShell: minikube docker-env --profile todo-phase4 | Invoke-Expression)

# 4. Verify
kubectl get nodes --context=todo-phase4
```

**Notes:**
- All subsequent `docker build` commands must run AFTER `eval $(minikube docker-env)` to push images directly into Minikube's registry.
- Set `imagePullPolicy: Never` in all Helm Deployment templates so Kubernetes uses the locally-built images without trying to pull from Docker Hub.

---

### F-04: Helm Chart Scaffold

**Goal:** Create the Helm chart directory structure for the `todo-app` release.

**Chart metadata (`helm/todo-app/Chart.yaml`):**
```yaml
apiVersion: v2
name: todo-app
description: Todo Chatbot — Phase 4 Local K8s Deployment
type: application
version: 0.1.0
appVersion: "4.0.0"
```

**Directory layout:**
```
helm/todo-app/
├── Chart.yaml
├── .helmignore
├── values.yaml            ← default values (no secrets; uses placeholder strings)
├── values.local.yaml      ← Minikube overrides (NodePort numbers, local image tags)
└── templates/
    ├── _helpers.tpl
    ├── namespace.yaml
    ├── backend-configmap.yaml
    ├── backend-secret.yaml
    ├── backend-deployment.yaml
    ├── backend-service.yaml
    ├── frontend-configmap.yaml
    ├── frontend-secret.yaml
    ├── frontend-deployment.yaml
    └── frontend-service.yaml
```

**kubectl-ai invocation (primary):**
```bash
kubectl ai "scaffold a Helm chart directory called todo-app with templates for two deployments: todo-frontend on port 3000 and todo-backend on port 8000, each with a ConfigMap, a Secret, and a Service"
```

**Kagent invocation (alternative):**
```bash
# Define kagent workflow: kagent/scaffold-helm.yaml
# Kagent executes: helm create todo-app + structural modifications
```

---

### F-05: Helm Templates

**Goal:** Complete, lint-passing templates for all 10 Kubernetes resources.

#### 5.1 Namespace

```yaml
# templates/namespace.yaml
apiVersion: v1
kind: Namespace
metadata:
  name: {{ .Values.namespace }}
```

**`values.yaml` entry:** `namespace: todo-app`

#### 5.2 Backend ConfigMap

Non-secret environment variables for the backend:
```
ALLOWED_ORIGINS: "{{ .Values.backend.allowedOrigins }}"
```

**`values.yaml` entry:**
```yaml
backend:
  allowedOrigins: "http://localhost:3000"
```

**`values.local.yaml` entry:**
```yaml
backend:
  allowedOrigins: "http://<minikube-frontend-nodeport-url>"
```

#### 5.3 Backend Secret

Sensitive values injected at deploy time:
```
DATABASE_URL: <base64-encoded>
```

**Secret injection method:** `helm upgrade --install ... --set-string backend.secrets.databaseUrl="<value>"`
Secrets must NEVER appear in `values.yaml` or `values.local.yaml` committed to git.

#### 5.4 Backend Deployment

```yaml
spec:
  replicas: 1
  template:
    spec:
      containers:
        - name: todo-backend
          image: "{{ .Values.backend.image.repository }}:{{ .Values.backend.image.tag }}"
          imagePullPolicy: Never
          ports:
            - containerPort: 8000
          envFrom:
            - configMapRef:
                name: todo-backend-config
            - secretRef:
                name: todo-backend-secrets
          livenessProbe:
            httpGet:
              path: /docs
              port: 8000
            initialDelaySeconds: 10
            periodSeconds: 15
          readinessProbe:
            httpGet:
              path: /docs
              port: 8000
            initialDelaySeconds: 5
            periodSeconds: 10
```

**`values.yaml` entries:**
```yaml
backend:
  image:
    repository: todo-backend
    tag: latest
  replicaCount: 1
```

#### 5.5 Backend Service

```yaml
spec:
  type: ClusterIP
  ports:
    - port: 8000
      targetPort: 8000
```

The backend is ClusterIP (internal only). The frontend reaches it via `NEXT_PUBLIC_API_URL`
which at build time is set to the Minikube NodePort URL (see F-02 constraint).

> **Why ClusterIP for backend?**
> `NEXT_PUBLIC_API_URL` is baked into the frontend bundle. API calls go from the **browser**
> directly to the backend — not pod-to-pod. So the backend MUST be exposed externally
> (NodePort), not just as ClusterIP, for browser requests to reach it.
>
> **Correction to constitution topology:** Both services use NodePort in Minikube.
> ClusterIP is only used if an Ingress controller routes traffic (Phase 5).

**Revised:** Backend Service type → `NodePort` for Minikube local access.

#### 5.6 Frontend ConfigMap

```
BETTER_AUTH_URL: "{{ .Values.frontend.betterAuthUrl }}"
```

Note: `NEXT_PUBLIC_*` vars are baked at image build time, NOT sourced from this ConfigMap.
The ConfigMap carries only server-side runtime vars (BETTER_AUTH_URL).

#### 5.7 Frontend Secret

```
DATABASE_URL: <base64-encoded>
BETTER_AUTH_SECRET: <base64-encoded>
```

#### 5.8 Frontend Deployment

```yaml
spec:
  containers:
    - name: todo-frontend
      image: "{{ .Values.frontend.image.repository }}:{{ .Values.frontend.image.tag }}"
      imagePullPolicy: Never
      ports:
        - containerPort: 3000
      envFrom:
        - configMapRef:
            name: todo-frontend-config
        - secretRef:
            name: todo-frontend-secrets
      livenessProbe:
        httpGet:
          path: /api/health
          port: 3000
        initialDelaySeconds: 15
        periodSeconds: 20
      readinessProbe:
        httpGet:
          path: /api/health
          port: 3000
        initialDelaySeconds: 10
        periodSeconds: 10
```

#### 5.9 Frontend Service

```yaml
spec:
  type: NodePort
  ports:
    - port: 3000
      targetPort: 3000
      nodePort: 30300    ← fixed NodePort for predictable URL
```

**`values.local.yaml` entry:**
```yaml
frontend:
  service:
    nodePort: 30300
```

---

### F-06: Gordon AI Integration

**Goal:** Document the Gordon workflow used to generate/debug Dockerfiles.

**Availability check:**
```bash
docker ai ask "hello" 2>/dev/null && echo "Gordon: AVAILABLE" || echo "Gordon: UNAVAILABLE — using Claude Code fallback"
```

**Primary usage during implementation:**
```bash
# Generate backend Dockerfile
docker ai ask "Write a multi-stage Dockerfile for Python 3.13 FastAPI app using uv. Two stages: builder installs deps with uv sync --frozen, runner copies venv and runs uvicorn main:app on 0.0.0.0:8000"

# Debug a failing container
docker ai ask "My FastAPI container exits immediately with code 1. The CMD is uvicorn main:app. What are the most common causes?"

# Optimize image size
docker ai ask "My python:3.13-slim FastAPI image is 800MB. How do I reduce it using multi-stage builds and uv?"
```

**Output handling:** Gordon's output is reviewed by the human principal before being written to file.
Gordon does not write files directly — it outputs to stdout for human + agent review.

**Fallback:** If `docker ai` is unavailable, Claude Code generates Dockerfiles using the
stage specifications in F-01 and F-02 of this spec as the source of truth.

---

### F-07: kubectl-ai Integration

**Goal:** Use kubectl-ai to generate K8s YAML manifests via natural language.

**Availability check:**
```bash
kubectl ai "list namespaces" 2>/dev/null && echo "kubectl-ai: AVAILABLE" || echo "kubectl-ai: UNAVAILABLE"
```

**Installation (if not present):**
```bash
# Via Krew
kubectl krew install ai

# OR standalone binary
# Download from: https://github.com/sozercan/kubectl-ai/releases
```

**Primary usage during implementation:**
```bash
# Generate backend deployment
kubectl ai "create a deployment named todo-backend in namespace todo-app using image todo-backend:latest on port 8000 with imagePullPolicy Never, envFrom configmap todo-backend-config and secret todo-backend-secrets, liveness and readiness probes on /docs"

# Generate service
kubectl ai "create a NodePort service for todo-backend in namespace todo-app exposing port 8000"

# Generate ConfigMap
kubectl ai "create a ConfigMap named todo-backend-config in namespace todo-app with key ALLOWED_ORIGINS set to http://localhost:3000"
```

**Workflow rule:** All kubectl-ai output is captured, reviewed, and placed into Helm templates.
Never apply kubectl-ai output directly with `kubectl apply` without human review.

---

### F-08: Kagent Workflow

**Goal:** Define a Kagent workflow YAML to automate the full deploy sequence as a reproducible agent task.

**Workflow file location:** `kagent/deploy-todo-app.yaml`

**Workflow definition:**
```yaml
# kagent/deploy-todo-app.yaml
name: deploy-todo-app
description: Full deployment of Todo Chatbot to Minikube (todo-phase4 profile)
steps:
  - id: check-minikube
    description: Verify Minikube cluster is running
    command: kubectl get nodes --context=todo-phase4

  - id: build-backend-image
    description: Build backend Docker image in Minikube's Docker env
    command: docker build -t todo-backend:latest ./backend

  - id: build-frontend-image
    description: Build frontend Docker image with baked NEXT_PUBLIC vars
    command: >
      docker build
        --build-arg NEXT_PUBLIC_API_URL=${BACKEND_NODEPORT_URL}
        --build-arg NEXT_PUBLIC_APP_URL=${FRONTEND_NODEPORT_URL}
        -t todo-frontend:latest ./frontend

  - id: helm-lint
    description: Validate Helm chart before deploy
    command: helm lint helm/todo-app/

  - id: helm-dry-run
    description: Preview Kubernetes resources that will be created
    command: >
      helm upgrade --install todo-app helm/todo-app/
        -f helm/todo-app/values.local.yaml
        --dry-run --debug

  - id: helm-apply
    description: Apply Helm release to todo-app namespace
    requires_human_approval: true
    command: >
      helm upgrade --install todo-app helm/todo-app/
        -n todo-app --create-namespace
        -f helm/todo-app/values.local.yaml
        --set-string backend.secrets.databaseUrl="${DATABASE_URL}"
        --set-string frontend.secrets.databaseUrl="${DATABASE_URL}"
        --set-string frontend.secrets.betterAuthSecret="${BETTER_AUTH_SECRET}"

  - id: verify-pods
    description: Wait for all pods to be Ready
    command: kubectl wait --for=condition=ready pod -l app=todo-app -n todo-app --timeout=120s

  - id: get-urls
    description: Print service URLs for browser access
    command: minikube service list --profile todo-phase4
```

**Kagent invocation:**
```bash
kagent run kagent/deploy-todo-app.yaml \
  --env BACKEND_NODEPORT_URL=$(minikube service todo-backend-svc --url --profile todo-phase4) \
  --env FRONTEND_NODEPORT_URL=$(minikube service todo-frontend-svc --url --profile todo-phase4) \
  --env DATABASE_URL="$DATABASE_URL" \
  --env BETTER_AUTH_SECRET="$BETTER_AUTH_SECRET"
```

**Fallback:** If Kagent is unavailable, execute each step manually using the `command` values above in order.

---

### F-09: Health Check Endpoints

**Goal:** Add lightweight health check HTTP endpoints to both services so K8s probes function correctly.

#### Backend — FastAPI health endpoint

Add to `backend/main.py`:
```python
@app.get("/health")
def health():
    return {"status": "ok"}
```

The existing `/docs` (Swagger UI) endpoint serves as a practical readiness probe — if FastAPI
is up and the DB connection initialized, `/docs` returns 200. However, a dedicated `/health`
endpoint is cleaner and avoids any middleware side effects.

**Probe configuration (Helm template):**
```yaml
livenessProbe:
  httpGet: { path: /health, port: 8000 }
  initialDelaySeconds: 10
  periodSeconds: 15
readinessProbe:
  httpGet: { path: /health, port: 8000 }
  initialDelaySeconds: 5
  periodSeconds: 10
```

#### Frontend — Next.js App Router health route

Create `frontend/src/app/api/health/route.ts`:
```typescript
import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ status: "ok" });
}
```

**Probe configuration (Helm template):**
```yaml
livenessProbe:
  httpGet: { path: /api/health, port: 3000 }
  initialDelaySeconds: 15
  periodSeconds: 20
readinessProbe:
  httpGet: { path: /api/health, port: 3000 }
  initialDelaySeconds: 10
  periodSeconds: 10
```

---

### F-10: End-to-End Smoke Test

**Goal:** Verify the full application stack works correctly after deployment.

**Test sequence:**
```
1. Open browser → minikube service todo-frontend-svc --url --profile todo-phase4
2. Verify "Todo Phase 4" landing page loads
3. Click "Sign Up" → create a test account
4. Verify redirect to dashboard
5. Add a new todo task
6. Verify task appears in the list
7. Toggle task complete → verify strikethrough
8. Delete task → verify removal
9. curl http://<backend-nodeport-url>/health → expect {"status": "ok"}
10. curl http://<backend-nodeport-url>/todos/ → expect JSON array
```

**Automated curl checks:**
```bash
# Get backend URL
BACKEND_URL=$(minikube service todo-backend-svc --url --profile todo-phase4)

# Health check
curl -sf "$BACKEND_URL/health" | grep '"status":"ok"' && echo "PASS: backend health" || echo "FAIL: backend health"

# API accessible
curl -sf "$BACKEND_URL/docs" -o /dev/null && echo "PASS: backend docs" || echo "FAIL: backend docs"

# Frontend health
FRONTEND_URL=$(minikube service todo-frontend-svc --url --profile todo-phase4)
curl -sf "$FRONTEND_URL/api/health" | grep '"status":"ok"' && echo "PASS: frontend health" || echo "FAIL: frontend health"
```

---

## 6. Repository File Changes

All files to be created or modified by this spec:

### New Files

| Path | Feature | Description |
|---|---|---|
| `backend/Dockerfile` | F-01 | Multi-stage FastAPI image |
| `frontend/Dockerfile` | F-02 | Multi-stage Next.js standalone image |
| `frontend/src/app/api/health/route.ts` | F-09 | Next.js health endpoint |
| `helm/todo-app/Chart.yaml` | F-04 | Helm chart metadata |
| `helm/todo-app/.helmignore` | F-04 | Helm ignore patterns |
| `helm/todo-app/values.yaml` | F-04 | Default values (no secrets) |
| `helm/todo-app/values.local.yaml` | F-04 | Minikube-specific overrides |
| `helm/todo-app/templates/_helpers.tpl` | F-04 | Helm named templates |
| `helm/todo-app/templates/namespace.yaml` | F-05 | K8s Namespace |
| `helm/todo-app/templates/backend-configmap.yaml` | F-05 | Backend non-secret env vars |
| `helm/todo-app/templates/backend-secret.yaml` | F-05 | Backend secrets template |
| `helm/todo-app/templates/backend-deployment.yaml` | F-05 | Backend Deployment |
| `helm/todo-app/templates/backend-service.yaml` | F-05 | Backend NodePort Service |
| `helm/todo-app/templates/frontend-configmap.yaml` | F-05 | Frontend non-secret env vars |
| `helm/todo-app/templates/frontend-secret.yaml` | F-05 | Frontend secrets template |
| `helm/todo-app/templates/frontend-deployment.yaml` | F-05 | Frontend Deployment |
| `helm/todo-app/templates/frontend-service.yaml` | F-05 | Frontend NodePort Service |
| `kagent/deploy-todo-app.yaml` | F-08 | Kagent deployment workflow |
| `specs/014-phase4-advance-deployment/spec.md` | — | This file |

### Modified Files

| Path | Feature | Change |
|---|---|---|
| `backend/main.py` | F-09 | Add `GET /health` endpoint |
| `frontend/next.config.ts` | F-02 | Add `output: 'standalone'` |
| `.gitignore` | F-05 | Add `helm/todo-app/values.secrets.yaml` |

### Files NOT Changed

| Path | Reason |
|---|---|
| `backend/models.py` | Constitutional lock — user_id: str preserved |
| `backend/database.py` | No change needed |
| `frontend/src/db/index.ts` | ssl.rejectUnauthorized: false preserved |
| `frontend/src/db/schema.ts` | No change needed |
| `frontend/src/lib/auth.ts` | No change needed |
| `frontend/middleware.ts` | No change needed |

---

## 7. Environment Variable Mapping: Local → Kubernetes

| Variable | Local source | K8s source | Injected as |
|---|---|---|---|
| `DATABASE_URL` | `.env` / `frontend/.env.local` | K8s Secret | `secretRef` (both) |
| `BETTER_AUTH_SECRET` | `.env` | K8s Secret | `secretRef` (frontend) |
| `BETTER_AUTH_URL` | `.env` | ConfigMap | `configMapRef` (frontend) |
| `NEXT_PUBLIC_API_URL` | `.env` | Docker `--build-arg` | Baked in bundle |
| `NEXT_PUBLIC_APP_URL` | `.env` | Docker `--build-arg` | Baked in bundle |
| `ALLOWED_ORIGINS` | `.env` | ConfigMap | `configMapRef` (backend) |

---

## 8. Acceptance Criteria

All criteria must be met for this spec to be marked COMPLETE.

### Containerization

- [ ] `docker build -t todo-backend:latest ./backend` completes with exit code 0
- [ ] `docker build --build-arg NEXT_PUBLIC_API_URL=<url> -t todo-frontend:latest ./frontend` completes with exit code 0
- [ ] `docker run -e DATABASE_URL=... -p 8000:8000 todo-backend:latest` serves `/health` returning 200
- [ ] `docker run -e DATABASE_URL=... -e BETTER_AUTH_SECRET=... -p 3000:3000 todo-frontend:latest` serves `/api/health` returning 200
- [ ] No secrets appear in `docker history todo-backend:latest` or `docker history todo-frontend:latest`

### Helm

- [ ] `helm lint helm/todo-app/` returns 0 errors, 0 warnings
- [ ] `helm template todo-app helm/todo-app/ -f values.local.yaml` outputs valid YAML for all 10 resources
- [ ] `helm upgrade --install ... --dry-run` completes without errors

### Minikube Deployment

- [ ] `kubectl get pods -n todo-app` shows all pods in `Running` state
- [ ] `kubectl get pods -n todo-app` shows all containers with `READY 1/1`
- [ ] Backend liveness probe passes: pod does NOT restart after 2 minutes
- [ ] Frontend liveness probe passes: pod does NOT restart after 2 minutes
- [ ] `curl <backend-nodeport-url>/health` returns `{"status": "ok"}`
- [ ] `curl <frontend-nodeport-url>/api/health` returns `{"status": "ok"}`

### Application Functionality

- [ ] Browser can reach the Todo Phase 4 landing page via Minikube service URL
- [ ] User can sign up and receive confirmation
- [ ] User can log in and reach the dashboard
- [ ] User can create, complete, and delete todos
- [ ] One user cannot see another user's todos (data isolation)

### AIOps

- [ ] Gordon availability documented (`AVAILABLE` or `UNAVAILABLE — fallback used`)
- [ ] kubectl-ai availability documented
- [ ] Kagent `deploy-todo-app.yaml` workflow file exists and passes YAML validation
- [ ] All tool invocations and their outputs are recorded in implementation notes

---

## 9. Implementation Order

```
Phase A — Prerequisites (no K8s yet)
  A1. Add output: 'standalone' to next.config.ts
  A2. Add GET /health to backend/main.py
  A3. Create frontend/src/app/api/health/route.ts
  A4. Check Gordon availability

Phase B — Containerization
  B1. Write backend/Dockerfile (Gordon or Claude Code)
  B2. Write frontend/Dockerfile (Gordon or Claude Code)
  B3. Test both images locally with docker run

Phase C — Minikube Cluster
  C1. minikube start --profile todo-phase4 --driver=docker
  C2. Enable ingress + metrics-server addons
  C3. eval $(minikube docker-env --profile todo-phase4)
  C4. Rebuild both images inside Minikube's Docker env

Phase D — Helm Chart
  D1. Scaffold helm/todo-app/ (kubectl-ai or Claude Code)
  D2. Write all 10 templates
  D3. Write values.yaml + values.local.yaml
  D4. helm lint helm/todo-app/

Phase E — Deploy
  E1. helm upgrade --install ... --dry-run (review output)
  E2. helm upgrade --install ... (human approves)
  E3. kubectl wait --for=condition=ready ...
  E4. Run smoke test (F-10)

Phase F — AIOps Documentation
  F1. Write kagent/deploy-todo-app.yaml
  F2. Record all Gordon + kubectl-ai invocations used
```

---

## 10. Risk Register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| `NEXT_PUBLIC_*` baked with wrong URL | High | Critical | Get backend NodePort URL BEFORE building frontend image |
| psycopg2-binary compile fails in container | Low | High | Use `python:3.13-slim` (has glibc); binary wheel is pre-compiled |
| Minikube docker-env not set → image not found | Medium | High | Always run `eval $(minikube docker-env)` before `docker build` |
| `imagePullPolicy` not `Never` → ImagePullBackOff | High | High | Enforce `imagePullPolicy: Never` in all Deployment templates |
| Better Auth session URL mismatch | Medium | High | `BETTER_AUTH_URL` must match frontend's NodePort URL exactly |
| Gordon unavailable (Docker Desktop version) | Medium | Low | Fallback documented; Claude Code generates Dockerfiles |
| kubectl-ai not installed | Medium | Low | Fallback documented; Claude Code generates YAML |
| Neon DB rejects connections from container | Low | Critical | SSL already configured; ensure `sslmode=require` in DATABASE_URL |

---

## 11. Glossary

| Term | Definition |
|---|---|
| **Gordon** | AI agent built into Docker Desktop ≥ 4.27; invoked via `docker ai ask` |
| **kubectl-ai** | Kubectl plugin that translates natural language to K8s manifests |
| **Kagent** | Agentic framework for defining and running multi-step K8s automation workflows |
| **Minikube** | Tool to run a local single-node Kubernetes cluster inside a Docker container or VM |
| **Helm** | Kubernetes package manager; bundles K8s resources into versioned, parameterizable charts |
| **NodePort** | K8s Service type that exposes the service on a static port on the node's IP |
| **ClusterIP** | K8s Service type accessible only within the cluster (not from browser directly) |
| **Standalone output** | Next.js build mode that produces a self-contained `server.js` suitable for minimal Docker images |
| **imagePullPolicy: Never** | Tells Kubernetes to use locally available images only; required when using Minikube's Docker env |
| **AIOps** | AI-augmented DevOps; using AI tools (Gordon, kubectl-ai, Kagent) to drive infrastructure operations |

---

*Spec authored by Claude Code Agent under the Spec → Plan → Implement workflow.*
*Constitution reference: `.specify/memory/constitution.md` v2.0.0*
