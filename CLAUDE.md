# Project Governance: Phase 4 Advance — Local Kubernetes Deployment

> **Constitution:** `.specify/memory/constitution.md` v2.0.0 is the supreme authority.
> This file contains phase-scoped operational rules. In case of conflict, the constitution wins.

## Core Rule
- **NO MANUAL CODING:** Driven strictly by the Agentic Dev Stack workflow: Spec → Plan → Implement.
- All infrastructure (Dockerfiles, Helm charts, K8s manifests) must originate from a written spec.

## Current Phase: Phase 4 Advance
- **Objective:** Containerize the Todo Chatbot and deploy locally using Minikube + Helm.
- **Container:** Docker multi-stage builds for both frontend (Next.js) and backend (FastAPI).
- **Orchestration:** Minikube (single-node K8s cluster, profile: `todo-phase4`).
- **Helm:** Chart at `helm/todo-app/` with per-environment `values.*.yaml`.
- **Database:** Neon Postgres (external — accessed via Kubernetes Secrets).
- **Auth:** Better Auth (unchanged — runs inside the Next.js container).

## AIOps Toolchain (Priority Order)
1. **Gordon** (`docker ai ask`) — Docker build/debug operations.
2. **kubectl-ai** / **Kagent** — K8s manifest generation and multi-step automation.
3. **Claude Code** — Fallback for all of the above; also writes specs and plans.

## Phase 3 Architecture (LOCKED — Do Not Regress)
- Better Auth runs inside the Next.js container. Drizzle ORM manages auth tables.
- FastAPI is Auth-Agnostic. Only stores `user_id: str` in the `todo` table.
- FastAPI has NO User/Session models. Auth is never the backend's concern.
- `ssl: { rejectUnauthorized: false }` in `frontend/src/db/index.ts` — KEEP THIS.
- `user_id` in Todo model MUST be `str` (Better Auth uses CUIDs/UUIDs — not integers).

## Environment & Tooling
- **Python:** Python 3.13 with `uv`. Never `pip install` directly.
- **Node.js:** `npm`. Never `yarn`, `pnpm`, or `bun`.
- **Secrets:** In `.env` locally; in Kubernetes Secrets in cluster. NEVER hardcoded or in images.
- **URLs:** All service URLs must be environment-variable driven.
- **NEXT_PUBLIC_* Warning:** These are baked at `next build` time — must be `--build-arg` in Docker, not runtime env vars.

## Kubernetes Rules
- Namespace: `todo-app`
- Every Deployment MUST have `livenessProbe` and `readinessProbe`.
- `NEXT_PUBLIC_API_URL` points to Minikube NodePort URL of the backend service.
- `ALLOWED_ORIGINS` (comma-separated) in backend CORS must match the frontend's NodePort URL.
