# Project Constitution — Todo Chatbot (Agentic DevStack)

```
Version:    2.0.0
Status:     RATIFIED
Ratified:   2026-03-12
Supersedes: v1.2.0 (Phase 3 Final & Secure — encoded in CLAUDE.md + AGENTS.md)
Authority:  Human Principal + Claude Code Agent
```

---

## Preamble

This constitution is the single source of truth for the Todo Chatbot project.
It governs all agents, AI tools, and human contributors across every phase.

**Hierarchy of Authority:**
```
Constitution (this file)
  └── CLAUDE.md         (phase-scoped operational rules)
        └── AGENTS.md   (agent identity & mission)
              └── specs/*.md (phase-specific feature specs)
```

No spec, agent, or tool may override a rule ratified in a higher-authority document.
When conflict exists, the higher-authority document wins.

---

## Chapter 1 — Project Identity

| Field | Value |
|---|---|
| **Project Name** | Todo Chatbot |
| **Primary Goal** | Full-stack task manager with Auth, AI integration, and K8s deployment |
| **Workflow** | Spec → Plan → Implement (Agentic Dev Stack) |
| **Language Policy** | Urdu UI supported (UTF-8 enforced). Bonus marks for Urdu in Auth forms. |
| **Manual Coding** | PROHIBITED. All implementation driven by specs and agent workflows. |

---

## Chapter 2 — Ratified Architecture (LOCKED — Do Not Regress)

> These rules were validated and stabilized in Phase 3. They are **locked**. Any agent or tool that violates them introduces a regression.

### 2.1 Service Topology

```
┌─────────────────────────────────────────────────────┐
│  Browser / Client                                   │
└─────────────────┬───────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────┐
│  Frontend (Next.js 16 — Port 3000)                  │
│  ✓ Better Auth (server-side)                        │
│  ✓ Drizzle ORM → Auth tables (user, session,        │
│    account, verification)                           │
│  ✓ React UI (Todo CRUD + AI Chat panel)             │
└─────────────────┬───────────────────────────────────┘
                  │ HTTP REST (NEXT_PUBLIC_API_URL)
┌─────────────────▼───────────────────────────────────┐
│  Backend (FastAPI — Port 8000)                      │
│  ✓ Auth-AGNOSTIC (no User/Session models)           │
│  ✓ SQLModel → todo table only                       │
│  ✓ CORS via ALLOWED_ORIGINS env var                 │
└─────────────────┬───────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────┐
│  Neon Postgres (External Cloud DB)                  │
│  ✓ Shared instance — both ORMs write to same DB     │
│  ✓ Auth tables (Drizzle-managed)                    │
│  ✓ todo table (SQLModel-managed)                    │
└─────────────────────────────────────────────────────┘
```

### 2.2 The Golden Rule (Auth Separation)

> **Authentication is the EXCLUSIVE domain of the Next.js frontend.**
>
> FastAPI DOES NOT define, import, or manage `User` or `Session` models.
> FastAPI only stores a `user_id: str` field in the `todo` table as a logical reference.

This rule exists because: mixing ORMs on the same tables caused 500 errors in Phase 3.
Violating it will reintroduce the "Architecture Bleed" war story.

### 2.3 Data Isolation Rule

Every database query MUST filter by `user_id`. One user must NEVER see another's data.
This applies regardless of deployment environment (local, Docker, Kubernetes, cloud).

### 2.4 Critical Implementation Details (Phase 3 War Stories — Never Regress)

| Issue | Fix Applied | File |
|---|---|---|
| SSL crash on Neon DB | `ssl: { rejectUnauthorized: false }` | `frontend/src/db/index.ts` |
| Architecture Bleed (500s) | Removed all User/Session from FastAPI | `backend/models.py` |
| Zombie User bug | Explicit snake_case property mapping in Drizzle schema | `frontend/src/db/schema.ts` |
| Fake CORS (user_id type mismatch) | `user_id: str` (NOT int) in Todo model | `backend/models.py` |

### 2.5 Tech Stack (Ratified — Stable)

| Component | Technology | Version |
|---|---|---|
| Frontend framework | Next.js | 16.1.1 |
| Frontend runtime | Node.js + npm | — |
| Auth library | Better Auth | ^1.4.10 |
| Frontend ORM | Drizzle ORM | ^0.45.1 |
| DB client (Frontend) | pg (node-postgres) | ^8.16.3 |
| UI styling | Tailwind CSS | ^4 |
| Backend framework | FastAPI | >=0.128.0 |
| Backend runtime | Python 3.13 + uv | — |
| Backend ORM | SQLModel | >=0.0.31 |
| Backend server | Uvicorn | >=0.40.0 |
| DB driver (Backend) | psycopg2-binary | >=2.9.11 |
| Database | Neon Postgres | (external) |

### 2.6 Environment Variables (Canonical List)

| Variable | Owner | Purpose |
|---|---|---|
| `DATABASE_URL` | Both | Neon Postgres connection string |
| `BETTER_AUTH_SECRET` | Frontend | Better Auth signing secret |
| `BETTER_AUTH_URL` | Frontend | Public base URL of the frontend |
| `NEXT_PUBLIC_API_URL` | Frontend (public) | Backend API base URL (exposed to browser) |
| `NEXT_PUBLIC_APP_URL` | Frontend (public) | Frontend base URL (exposed to browser) |
| `ALLOWED_ORIGINS` | Backend | Comma-separated CORS allowed origins |

**Rule:** No URL or secret may be hardcoded. All must be injected via environment.

---

## Chapter 3 — Phase Roadmap

### Phase 1 (COMPLETE) — Foundation
Basic Todo CRUD. FastAPI + Next.js. No auth.

### Phase 2 (COMPLETE) — AI Integration
AI Chat panel with MCP integration. Cohere/LLM connected to todo context.

### Phase 3 (COMPLETE — RATIFIED) — Auth & Security
Better Auth with email/password. User-scoped todos. Urdu UI bonus.
Governed by: `specs/phase3-final.md`

### Phase 4 Advance (CURRENT) — Local Kubernetes Deployment
**Features:** `containerization` · `helm-charts` · `ai-devops` · `minikube-deployment`
Governed by: `specs/014-phase4-advance-deployment/spec.md` v1.0.0 (APPROVED)

### Phase 5 (PLANNED) — Cloud Deployment
Target: Vercel (Frontend) + Render/Railway (Backend). TBD.

---

## Chapter 4 — Phase 4 Advance: AIOps Toolchain

> These tools are ADDITIVE. They do not replace or modify the Phase 3 application stack.

### 4.1 Tool Registry

| Tool | Role | Scope |
|---|---|---|
| **Docker Desktop** | Container build & local registry | Build-time |
| **Gordon (Docker AI Agent)** | AI assistant for Docker operations | Build-time / Debug |
| **Minikube** | Local single-node Kubernetes cluster | Runtime |
| **Helm** | Kubernetes package manager (chart-driven deployments) | Deploy-time |
| **kubectl-ai** | AI-powered `kubectl` — generates manifests from natural language | Deploy-time |
| **Kagent** | Agentic framework for Kubernetes operations (multi-step K8s automation) | Deploy-time |
| **Claude Code** | Spec author, plan writer, fallback command generator | All phases |

### 4.2 AIOps Decision Tree

```
Need to build/debug a Docker image?
  → Use Gordon: `docker ai ask "..."`
  → Fallback (Gordon unavailable): Claude Code generates Dockerfile + build commands

Need to deploy/inspect a K8s resource?
  → Use kubectl-ai: `kubectl ai "create deployment for todo-backend"`
  → OR use Kagent for multi-step K8s automation workflows
  → Fallback (neither available): Claude Code generates raw YAML manifests

Need to generate a Helm chart?
  → Use kubectl-ai or Kagent to scaffold initial chart
  → Claude Code refines chart values and templates
  → Human reviews `helm upgrade --dry-run` output before applying

Need to write infrastructure spec?
  → Claude Code writes `specs/phase4-advance.md` using Spec → Plan → Implement workflow
```

### 4.3 Gordon Integration Protocol

Gordon is the AI agent embedded in Docker Desktop. Use it for:
- Dockerfile authoring: `docker ai ask "write a multi-stage Dockerfile for a Next.js 16 app"`
- Container debugging: `docker ai ask "why is my fastapi container exiting with code 1"`
- Image optimization: shrinking layer count, reducing final image size

**Fallback Rule:** If `docker ai` command is not available (Docker Desktop version < 4.27 or feature disabled):
Claude Code generates all Dockerfile content directly. Do not block on Gordon availability.

### 4.4 kubectl-ai Integration Protocol

kubectl-ai translates natural language to `kubectl` commands and K8s YAML.
- Install: `kubectl krew install ai` or standalone binary
- Usage: `kubectl ai "expose the backend as a NodePort service on port 8000"`
- Always run with `--dry-run` first; pipe output to `kubectl apply` only after human review.

### 4.5 Kagent Integration Protocol

Kagent enables multi-step agentic K8s workflows (analogous to Claude Code, but K8s-native).
- Use for complex orchestration: rolling updates, config sync, secret rotation across deployments.
- Kagent tasks must be defined as a spec (YAML workflow definition) before execution.
- All Kagent-generated manifests must pass `helm lint` or `kubectl --dry-run=client` before apply.

### 4.6 Minikube Cluster Spec

```
Driver:       Docker (docker driver — requires Docker Desktop running)
Kubernetes:   Latest stable (default minikube bundle)
Addons:       ingress, metrics-server
Profile:      todo-phase4  (minikube start --profile todo-phase4)
Registry:     minikube's built-in docker env (eval $(minikube docker-env))
```

---

## Chapter 5 — Phase 4 Deployment Architecture

### 5.1 Target Topology (Local Kubernetes)

```
Minikube Cluster (todo-phase4 profile)
│
├── Namespace: todo-app
│   │
│   ├── Deployment: todo-frontend
│   │   ├── Image: todo-frontend:latest (built locally)
│   │   ├── Port: 3000
│   │   ├── EnvFrom: ConfigMap/todo-frontend-config
│   │   ├── EnvFrom: Secret/todo-frontend-secrets
│   │   ├── livenessProbe: GET /api/health
│   │   └── readinessProbe: GET /api/health
│   │
│   ├── Deployment: todo-backend
│   │   ├── Image: todo-backend:latest (built locally)
│   │   ├── Port: 8000
│   │   ├── EnvFrom: ConfigMap/todo-backend-config
│   │   ├── EnvFrom: Secret/todo-backend-secrets
│   │   ├── livenessProbe: GET /docs (FastAPI auto-docs)
│   │   └── readinessProbe: GET /docs
│   │
│   ├── Service: todo-frontend-svc  (NodePort → 3000)
│   ├── Service: todo-backend-svc   (ClusterIP → 8000)
│   │
│   ├── ConfigMap: todo-frontend-config
│   │   └── NEXT_PUBLIC_API_URL, NEXT_PUBLIC_APP_URL, BETTER_AUTH_URL
│   │
│   ├── ConfigMap: todo-backend-config
│   │   └── ALLOWED_ORIGINS
│   │
│   ├── Secret: todo-frontend-secrets
│   │   └── DATABASE_URL, BETTER_AUTH_SECRET
│   │
│   └── Secret: todo-backend-secrets
│       └── DATABASE_URL
│
└── (No in-cluster Postgres pod — Neon is the external DB)
```

### 5.2 Helm Chart Structure

```
helm/todo-app/
├── Chart.yaml
├── values.yaml           ← override per environment
├── values.local.yaml     ← Minikube-specific overrides
├── templates/
│   ├── _helpers.tpl
│   ├── namespace.yaml
│   ├── frontend-deployment.yaml
│   ├── frontend-service.yaml
│   ├── backend-deployment.yaml
│   ├── backend-service.yaml
│   ├── frontend-configmap.yaml
│   ├── backend-configmap.yaml
│   ├── frontend-secret.yaml
│   └── backend-secret.yaml
└── .helmignore
```

### 5.3 Dockerfile Constraints (Multi-Stage Required)

**Frontend (Next.js):**
- Stage 1 (builder): `node:20-alpine` → install deps → `npm run build`
- Stage 2 (runner): `node:20-alpine` → copy `.next/standalone` → expose 3000
- Must support `NEXT_PUBLIC_*` vars at build time via `--build-arg`
- Must NOT bake secrets into the image layer

**Backend (FastAPI):**
- Stage 1 (builder): `python:3.13-slim` → install uv → `uv sync --frozen`
- Stage 2 (runner): `python:3.13-slim` → copy venv → `uvicorn main:app --host 0.0.0.0 --port 8000`
- `psycopg2-binary` wheel is pre-compiled — no build tools needed in runner stage

### 5.4 NEXT_PUBLIC_* Build-Time Constraint

> **CRITICAL:** `NEXT_PUBLIC_*` variables are baked into the JS bundle at `next build` time.
> In Kubernetes, this means they must be passed as `--build-arg` to `docker build`, NOT as runtime env vars.
>
> `NEXT_PUBLIC_API_URL` must point to the Minikube NodePort URL of `todo-backend-svc` at build time.
> Use `minikube service todo-backend-svc --url` to get this URL before building the frontend image.

---

## Chapter 6 — Workflow Rules

### 6.1 Spec-Driven Infrastructure (Mandatory)

All Phase 4 infrastructure must originate from a written spec before any command is run.

```
Step 1: Write spec  → specs/phase4-advance.md
Step 2: Plan        → Claude Code generates plan (Dockerfiles, Helm chart structure, commands)
Step 3: Review      → Human approves plan
Step 4: Implement   → Gordon / kubectl-ai / Kagent / Claude Code execute
Step 5: Verify      → helm upgrade --dry-run → kubectl get all -n todo-app
```

No Dockerfile, manifest, or Helm chart may be created without a corresponding spec entry.

### 6.2 AIOps Fallback Chain

```
1st choice → Gordon (Docker ops) / kubectl-ai or Kagent (K8s ops)
2nd choice → Claude Code generates equivalent commands/manifests
3rd choice → Human writes manually (only if Claude Code is blocked)
```

Never skip to step 3 without trying step 2 first.

### 6.3 Secret Hygiene

- Secrets are NEVER committed to git (`.env` is in `.gitignore`)
- Kubernetes Secrets are base64-encoded; use `kubectl create secret generic` or Helm `--set-string`
- No secret may appear in a ConfigMap, Dockerfile, or image layer

### 6.4 Health Check Mandate

Every Kubernetes Deployment MUST define both:
- `livenessProbe` (restart container if unhealthy)
- `readinessProbe` (remove from Service endpoints until ready)

Helm charts without probes will be rejected at review.

### 6.5 Tooling Rules (Inherited — Never Override)

| Tool | Rule |
|---|---|
| Python package management | ALWAYS use `uv`. Never `pip install` directly. |
| Node.js package management | ALWAYS use `npm`. Never `yarn`, `pnpm`, or `bun`. |
| Python version | 3.13 (pinned in `backend/.python-version`) |

---

## Chapter 7 — Amendment Protocol

Amendments to this constitution require:
1. A written rationale explaining why the change is needed.
2. Confirmation that no Phase 3 war stories are regressed.
3. Version bump following semantic versioning (MAJOR.MINOR.PATCH).
4. Update of the `Ratified` date field.

Minor additions (new tools, new env vars): MINOR bump.
Breaking changes to architecture or Golden Rules: MAJOR bump.
Typo/clarification fixes: PATCH bump.

---

## Changelog

| Version | Date | Summary |
|---|---|---|
| 1.0.0 | — | Phase 1: Foundation (basic Todo CRUD) |
| 1.1.0 | — | Phase 2: AI integration (MCP, Cohere) |
| 1.2.0 | 2026-01-14 | Phase 3: Better Auth, Urdu UI, data isolation. Encoded in CLAUDE.md + AGENTS.md. |
| 2.0.0 | 2026-03-12 | Phase 4 Advance: Docker, Minikube, Helm, Gordon, kubectl-ai, Kagent. Consolidated into this file. |
| 2.0.1 | 2026-03-12 | Linked spec 014 (phase4-advance-deployment). Corrected backend Service type to NodePort (browser calls require external access). |
| 2.0.2 | 2026-03-12 | Plan 014 generated. Documented sequencing constraint: backend must deploy before frontend image is built (NEXT_PUBLIC_API_URL bake-time dependency). |
