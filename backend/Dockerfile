# NEMROAD Lightweight CPU Backend Container (ONNX Runtime, no PyTorch/CUDA bloat)
# Build dari root repo: docker build -f backend/Dockerfile -t nemroad-backend .

FROM python:3.11-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    NEMROAD_MODEL_DIR=/app/models/export_phase6 \
    NEMROAD_METRICS_DIR=/app/reports/metrics \
    NEMROAD_UPLOADS_DIR=/app/backend/uploads \
    DATABASE_URL=sqlite:////app/backend/data/nemroad.db

RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 \
    libgomp1 \
    curl \
    && rm -rf /var/lib/apt/lists/*

RUN addgroup --system --gid 1001 appgroup \
    && adduser --system --uid 1001 --ingroup appgroup appuser

WORKDIR /app/backend

COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/app ./app
COPY models/export_phase6/best.onnx /app/models/export_phase6/best.onnx
COPY models/export_phase6/kmeans_pipeline.joblib /app/models/export_phase6/kmeans_pipeline.joblib
COPY models/export_phase6/inference_config.json /app/models/export_phase6/inference_config.json
COPY reports/metrics /app/reports/metrics

RUN mkdir -p /app/backend/uploads /app/backend/data \
    && chown -R appuser:appgroup /app

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8000/api/health || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
