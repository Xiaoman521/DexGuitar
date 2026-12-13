#!/bin/sh
set -e
cd "$(dirname "$0")/.."
command -v node >/dev/null || { echo "Install Node.js 22 or newer" >&2; exit 1; }
test -x .venv/bin/gunicorn || { echo "Run ops/setup.sh first" >&2; exit 1; }
if [ -z "$PORT" ]; then PORT=8765; fi
exec .venv/bin/gunicorn --bind "127.0.0.1:$PORT" --workers 1 --threads 1 --timeout 260 service:app
