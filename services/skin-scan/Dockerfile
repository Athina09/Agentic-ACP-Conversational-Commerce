FROM python:3.11-slim

WORKDIR /app

# Install system dependencies for OpenCV and MediaPipe. libgl1 provides
# libGL.so.1 — mediapipe's compiled graph runtime dynamically links against it
# even for CPU-only, headless use, so it's required despite opencv-python-headless
# not needing it on its own (confirmed live: omitting it fails at import time
# with "ImportError: libGL.so.1: cannot open shared object file").
RUN apt-get update && apt-get install -y \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender-dev \
    libgomp1 \
    libgthread-2.0-0 \
    libgl1 \
    && rm -rf /var/lib/apt/lists/*

# Copy dependency files
COPY pyproject.toml ./

# Install uv and dependencies
RUN pip install --no-cache-dir uv && \
    uv pip install --system -e .

# Copy application code
COPY . .

EXPOSE 8000

CMD ["uvicorn", "src.app.main:app", "--host", "0.0.0.0", "--port", "8000"]
