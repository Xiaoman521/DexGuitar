#!/bin/sh
set -e
cd "$(dirname "$0")/.."
if [ -z "$PYTHON" ]; then
    if command -v python3.12 >/dev/null; then
        PYTHON=python3.12
    else
        PYTHON="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3.12"
    fi
fi
"$PYTHON" --version || { echo 'Set PYTHON to a Python 3.12 executable.' >&2; exit 1; }
if [ ! -x .venv/bin/python ]; then "$PYTHON" -m venv .venv; fi
.venv/bin/python -m pip install -r requirements.txt
