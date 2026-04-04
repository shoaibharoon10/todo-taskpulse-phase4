FROM python:3.11-slim

WORKDIR /app

# Install curl for HEALTHCHECK (minimal extra layer)
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements first — Docker layer cache: deps only reinstall when requirements change
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application source
COPY . .

# Create non-root user for security (Hugging Face Spaces best practice)
RUN useradd -m -u 1000 app && chown -R app:app /app
USER app

# Hugging Face Spaces mandatory port
EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=10s \
    CMD curl -f http://localhost:7860/health || exit 1

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "7860"]
