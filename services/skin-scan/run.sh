#!/usr/bin/env bash
# Start the skin-scan service for the Cosmetics Room.
#
#   ./services/skin-scan/run.sh            # http://localhost:8000
#   PORT=8100 ./services/skin-scan/run.sh
#
# Uses uv (https://astral.sh/uv) to get a clean Python 3.12 + deps. Docker is the
# alternative: `docker compose up skin-scan` from the repo root.
set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-8000}"

if ! command -v uv >/dev/null 2>&1; then
  echo "uv not found — install it: curl -LsSf https://astral.sh/uv/install.sh | sh" >&2
  echo "(the system pip is broken on this macOS build; uv sidesteps it)" >&2
  exit 1
fi

if [ ! -x .venv/bin/python ]; then
  echo "· creating .venv (Python 3.12) …"
  uv venv --python 3.12 .venv
fi

echo "· syncing deps …"
uv pip install --quiet --python .venv/bin/python -r requirements.txt

echo "· skin-scan on http://localhost:${PORT}  (Ctrl-C to stop)"
exec .venv/bin/python -m uvicorn src.app.main:app --host 0.0.0.0 --port "${PORT}"
