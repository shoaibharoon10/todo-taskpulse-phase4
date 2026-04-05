# ── Stage 1: Builder ─────────────────────────────────────────────────────────
FROM python:3.13-slim AS builder

WORKDIR /app

# Install uv (fast Python package manager)
RUN pip install uv --no-cache-dir

# Copy dependency manifests first — layer cache: only reinstalls when deps change
COPY pyproject.toml uv.lock ./

# Install production dependencies into .venv (skip dev extras)
RUN uv sync --frozen --no-dev

# Copy application source
COPY . .

# ── Stage 2: Runner ───────────────────────────────────────────────────────────
FROM python:3.13-slim AS runner

WORKDIR /app

# Install curl for HEALTHCHECK (minimal extra layer)
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

# Copy only the virtualenv and the three source files needed at runtime
COPY --from=builder /app/.venv /app/.venv
COPY --from=builder /app/main.py     ./main.py
COPY --from=builder /app/models.py   ./models.py
COPY --from=builder /app/database.py ./database.py

# Activate the venv by prepending it to PATH
ENV PATH="/app/.venv/bin:$PATH"

# Create non-root user for security
RUN useradd -m -u 1000 app && chown -R app:app /app
USER app

# Kubernetes backend port (spec F-01)
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s \
    CMD curl -f http://localhost:8000/health || exit 1

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
