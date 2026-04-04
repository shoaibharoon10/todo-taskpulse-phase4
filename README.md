# Todo Chatbot — Phase 4

A full-stack Todo Chatbot application built with **Next.js** (frontend) and **FastAPI** (backend), backed by **Neon Postgres**.

---

## Architecture

| Layer | Technology | Notes |
|---|---|---|
| Frontend | Next.js 15 + Better Auth | Auth lives here only |
| Backend | FastAPI + SQLModel | Auth-agnostic; stores `user_id: str` |
| Database | Neon Postgres | External cloud DB |
| Auth | Better Auth (Drizzle adapter) | Runs inside Next.js container |

---

## Local Development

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

---

## Deploy Backend to Hugging Face Spaces

### Step 1 — Create a new Space

1. Go to [huggingface.co/new-space](https://huggingface.co/new-space)
2. Choose **Docker** as the Space SDK
3. Name your Space (e.g., `todo-backend`)
4. Set visibility to **Public** or **Private**

### Step 2 — Connect your GitHub repo

1. In Space settings → **Repository** → link your GitHub repo
2. Set **Root directory** to `backend`
3. Hugging Face will use `backend/Dockerfile` automatically

### Step 3 — Add Secrets

In **Space settings → Repository secrets**, add:

| Secret Name | Description |
|---|---|
| `DATABASE_URL` | Neon Postgres connection string (with `?sslmode=require`) |
| `BETTER_AUTH_SECRET` | Random 32-char secret (same as frontend) |
| `COHERE_API_KEY` | Cohere API key (if using AI features) |
| `JWT_SECRET_KEY` | JWT signing secret |
| `ALLOWED_ORIGINS` | Frontend URL (e.g., `https://username-todo-frontend.hf.space`) |

### Step 4 — Deploy

Push to your connected branch. Hugging Face builds automatically.

Monitor the build log in the **Logs** tab of your Space.

### Step 5 — Verify

Once deployed, access the auto-generated Swagger UI at:

```
https://huggingface.co/spaces/<username>/<space-name>
```

Test the health endpoint:

```bash
curl https://<username>-<space-name>.hf.space/health
# Expected: {"status":"ok"}
```

Test the todos endpoint:

```bash
curl https://<username>-<space-name>.hf.space/todos/
# Expected: [] (empty array on fresh deploy)
```

### Notes

- The backend listens on **port 7860** (Hugging Face mandatory port).
- All secrets are injected as environment variables at runtime — nothing is baked into the image.
- The `/health` endpoint is used by the Docker `HEALTHCHECK` directive.
- `ALLOWED_ORIGINS` must include the deployed frontend URL to avoid CORS errors.

---

## Kubernetes / Minikube Deployment (Phase 4 Advance)

See [`specs/014-phase4-advance-deployment/`](specs/014-phase4-advance-deployment/) for the full Spec → Plan → Tasks workflow.

```bash
# Start cluster
minikube start --profile todo-phase4 --driver=docker --cpus=2 --memory=4096

# Deploy via Helm
helm upgrade --install todo-app helm/todo-app/ \
  --namespace todo-app --create-namespace \
  --set-string backend.secrets.databaseUrl="$DATABASE_URL" \
  --set-string frontend.secrets.databaseUrl="$DATABASE_URL" \
  --set-string frontend.secrets.betterAuthSecret="$BETTER_AUTH_SECRET"
```
