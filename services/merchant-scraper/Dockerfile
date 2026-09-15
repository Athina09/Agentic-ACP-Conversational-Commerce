# Playwright's own image ships a Chromium build matched to this exact Playwright
# version plus every OS-level dependency it needs — far simpler than installing
# fonts/libs by hand on a plain python:slim base (see services/skin-scan/Dockerfile
# for what that looks like for a different native dependency, OpenCV/MediaPipe).
FROM mcr.microsoft.com/playwright/python:v1.62.0-jammy

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8002

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8002"]
