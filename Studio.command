#!/bin/sh
# This launcher runs Studio locally. Cloud deployment is a separate operation.
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"
command -v npm >/dev/null || { echo "Install Node.js 22 or newer (including npm) first."; exit 1; }
node -e "if(parseInt(process.versions.node)<22) throw Error('Node.js 22+ required')"
if [ ! -x core/.venv/bin/python ]; then core/ops/setup.sh; fi
if [ ! -d node_modules ]; then npm ci --no-fund --no-audit; fi
npm run build
if [ "$(uname)" = Darwin ] && command -v swiftc >/dev/null; then
  if [ "$(uname -m)" = arm64 ] && ! core/.venv/bin/python -c 'import demucs_mlx' 2>/dev/null; then
    core/.venv/bin/python -m pip install --only-binary=:all: -r desktop/macos/backing-requirements.txt || \
      echo "Guitar separation is unavailable. Continuing with Studio."
  fi
  mkdir -p out
  swiftc -O -suppress-warnings desktop/macos/Inspect.swift -o out/inspect
fi
exec core/.venv/bin/python tools/studio.py --open "$@"
