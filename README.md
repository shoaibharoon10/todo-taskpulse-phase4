# Phase 4 Advanced AI Todo Chatbot

A cloud-native, full-stack Task Manager featuring an **Agentic AI Chatbot** that creates, deletes, and completes tasks through natural language — deployed locally on Kubernetes using Minikube and Helm.

---

## Key Features

| Feature | Details |
|---|---|
| **Agentic AI Chatbot** | Natural language task automation (add / delete / complete) via intent detection and Drizzle ORM direct DB writes |
| **Bilingual Support** | Full English and Urdu (اردو) interface with RTL layout, language toggle, and AI responses in both languages |
| **Priority System** | High / Medium / Low priority per task with color-coded badges and one-click cycling |
| **Dark Mode** | Three-way toggle: Light / Dark / System — anti-flash script, CSS variable switching, persisted in localStorage |
| **Optimistic UI** | Instant feedback on all mutations with automatic rollback on error |
| **Local K8s Deployment** | Runs entirely on Minikube — no cloud provider required |
| **Auth** | Email/password sign-up and login via Better Auth with session-cookie middleware |

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Orchestration** | Minikube (profile: `todo-phase4`) + Helm 3 |
| **Containers** | Docker multi-stage builds (node:20-alpine / python:3.13-slim) |
| **Frontend** | Next.js 16 (App Router, standalone output), Tailwind CSS v4, Framer Motion, Sonner |
| **Backend** | FastAPI + SQLModel (Python 3.13, uv) |
| **Database** | Neon Postgres (external cloud DB) |
| **Auth** | Better Auth — runs inside the Next.js container, Drizzle ORM adapter |
| **AI** | Claude claude-sonnet-4-6 via Anthropic SDK — intent detection + conversational coaching |

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                   Minikube Cluster (todo-app ns)         │
│                                                          │
│  ┌──────────────────────┐   ┌──────────────────────┐    │
│  │   Frontend Pod        │   │   Backend Pod         │    │
│  │   Next.js 16          │   │   FastAPI             │    │
│  │   Better Auth         │──▶│   SQLModel            │    │
│  │   Drizzle ORM         │   │   /todos/ CRUD        │    │
│  │   AI Chat Agent       │   └──────────┬───────────┘    │
│  └──────────┬────────────┘              │                 │
│             │                           │                 │
└─────────────┼───────────────────────────┼─────────────────┘
              │                           │
              └───────────┬───────────────┘
                          ▼
                  Neon Postgres (external)
                  ┌─────────────────────┐
                  │  user / session /   │
                  │  account /          │
                  │  verification /     │
                  │  todo               │
                  └─────────────────────┘
```

**Auth boundary:** Better Auth runs exclusively in the Next.js container. FastAPI is auth-agnostic — it only stores `user_id: str` and never touches session or user tables.

---

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (with the Docker daemon running)
- [Minikube](https://minikube.sigs.k8s.io/docs/start/) v1.32+
- [Helm](https://helm.sh/docs/intro/install/) v3.14+
- [kubectl](https://kubernetes.io/docs/tasks/tools/)
- A [Neon Postgres](https://neon.tech) database (free tier works)
- An [Anthropic API key](https://console.anthropic.com/) for the AI chatbot

---

## Quick Start — Kubernetes (Minikube)

### 1. Clone the repository

```bash
git clone https://github.com/<your-username>/todo-phase-4.git
cd todo-phase-4
```

### 2. Start Minikube

```bash
minikube start --profile todo-phase4 --driver=docker --cpus=2 --memory=4096
eval $(minikube -p todo-phase4 docker-env)
```

### 3. Build Docker images inside Minikube

```bash
# Backend
docker build -t todo-backend:latest ./backend

# Frontend (NEXT_PUBLIC_API_URL must point to the Minikube NodePort URL)
MINIKUBE_IP=$(minikube -p todo-phase4 ip)
docker build \
  --build-arg NEXT_PUBLIC_API_URL=http://${MINIKUBE_IP}:30080 \
  -t todo-frontend:latest ./frontend
```

### 4. Deploy with Helm

```bash
helm upgrade --install todo-app helm/todo-app/ \
  --namespace todo-app --create-namespace \
  -f helm/todo-app/values.local.yaml \
  --set-string backend.secrets.databaseUrl="<YOUR_NEON_DATABASE_URL>" \
  --set-string frontend.secrets.databaseUrl="<YOUR_NEON_DATABASE_URL>" \
  --set-string frontend.secrets.betterAuthSecret="<YOUR_32_CHAR_SECRET>" \
  --set-string frontend.secrets.betterAuthUrl="http://localhost:3000" \
  --set-string frontend.secrets.anthropicApiKey="<YOUR_ANTHROPIC_API_KEY>"
```

### 5. Verify pods are running

```bash
kubectl get pods -n todo-app
# NAME                          READY   STATUS    RESTARTS
# frontend-xxxxxxxxx-xxxxx      1/1     Running   0
# backend-xxxxxxxxx-xxxxx       1/1     Running   0
```

### 6. Access the app via port-forward

```bash
# Terminal 1 — Frontend
kubectl port-forward svc/frontend-service 3000:3000 -n todo-app

# Terminal 2 — Backend (optional, for direct API access)
kubectl port-forward svc/backend-service 8000:8000 -n todo-app
```

Open **http://localhost:3000** in your browser.

---

## Local Development (without Kubernetes)

### Backend

```bash
cd backend
uv sync
uv run uvicorn main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Both services read credentials from their respective `.env` / `.env.local` files.

---

## Environment Variables

### Backend (`backend/.env`)

```env
DATABASE_URL=postgresql://user:pass@host/db?sslmode=require
ALLOWED_ORIGINS=http://localhost:3000
```

### Frontend (`frontend/.env.local`)

```env
DATABASE_URL=postgresql://user:pass@host/db?sslmode=require
BETTER_AUTH_SECRET=<32-char-random-string>
BETTER_AUTH_URL=http://localhost:3000
ANTHROPIC_API_KEY=sk-ant-...
NEXT_PUBLIC_API_URL=http://localhost:8000
```

> Never commit these files. They are blocked by `.gitignore`.

---

## Project Structure

```
todo-phase-4/
├── backend/              # FastAPI — CRUD API (auth-agnostic)
│   ├── main.py           # All /todos/ endpoints + CORS
│   ├── models.py         # SQLModel: Todo, TodoCreate, TodoUpdate
│   ├── database.py       # Engine + idempotent migrations
│   └── Dockerfile
├── frontend/             # Next.js 16 — UI + Auth + AI Agent
│   ├── src/
│   │   ├── app/          # App Router pages and API routes
│   │   ├── components/   # Sidebar, DashboardContent, ChatInterface
│   │   ├── context/      # LanguageContext, ThemeContext
│   │   ├── db/           # Drizzle schema + pg.Pool instance
│   │   ├── lib/          # Better Auth server + client config
│   │   └── types/        # Shared TypeScript types (AgentAction)
│   └── Dockerfile
├── helm/
│   └── todo-app/         # Helm chart (deployments, services, secrets)
│       ├── values.yaml
│       └── values.local.yaml
├── specs/                # Spec → Plan → Tasks governance docs
│   ├── phase3-final.md
│   └── 014-phase4-advance-deployment/
├── kagent/               # Kagent AIOps workflow definitions
└── .gitignore
```

---

## AI Chatbot — How It Works

The chat agent at `frontend/src/app/api/chat/route.ts` processes every message through:

1. **Intent detection** — regex matching for ADD / DELETE / COMPLETE in both English and Urdu
2. **Entity extraction** — parses title, priority, and target task from natural language
3. **DB mutation** — directly uses Drizzle ORM against Neon Postgres (no inter-service hop)
4. **Frontend sync** — returns `{ reply, action }` so `DashboardContent` updates the task list instantly without a page refresh
5. **Conversational fallback** — non-action messages get a coaching response via Claude claude-sonnet-4-6

Example commands:
```
"Add buy groceries with high priority"
"Delete the meeting task"
"Mark buy groceries as done"
"خریداری شامل کرو"  (Urdu: add shopping)
```
