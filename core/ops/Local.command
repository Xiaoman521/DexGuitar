#!/bin/sh
set -e
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"
if curl -fsS --max-time 2 http://127.0.0.1:8765/healthz 2>/dev/null | grep -q '"service":"dexguitar"'; then
    echo 'DexGuitar is already running locally.'
    exit 0
fi
if [ ! -x .venv/bin/gunicorn ]; then ops/setup.sh; fi
echo 'DexGuitar local service at http://127.0.0.1:8765 · Ctrl+C to stop'
exec ops/serve.sh
