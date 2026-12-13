#!/bin/bash
# Build a relocatable, private CPython runtime. No packages from the developer's venv.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ "$(uname -m)" != arm64 ]]; then echo 'Build on Apple Silicon.'; exit 1; fi
if [ -z "${DG_PYTHON_HOME:-}" ]; then
  uv python install 3.12.16
  DG_PYTHON_HOME="$(uv python find --managed-python 3.12.16 | sed 's,/bin/[^/]*$,,')"
fi
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
base="$stage/Python"
mkdir -p "$base/bin" "$base/lib" out
cp "$DG_PYTHON_HOME/bin/python3.12" "$base/bin/"
cp "$DG_PYTHON_HOME/lib/libpython3.12.dylib" "$base/lib/"
cp -R "$DG_PYTHON_HOME/lib/python3.12" "$base/lib/"
site="$base/lib/python3.12/site-packages"
rm -rf "$site" "$base/lib/python3.12/test" "$base/lib/python3.12/idlelib" "$base/lib/python3.12/tkinter"
mkdir -p "$site"
grep -v '^gunicorn' core/requirements.txt > "$stage/deps.txt"
"$DG_PYTHON_HOME/bin/python3.12" -I -B -m pip install --disable-pip-version-check --only-binary=:all: --no-compile \
  --platform macosx_14_0_arm64 --target "$site" -r "$stage/deps.txt" -r desktop/macos/backing-requirements.txt certifi
rm -rf "$site/bin"
find "$base" -type d -name __pycache__ -prune -exec rm -rf {} +
find "$base" -name '.DS_Store' -delete
"$base/bin/python3.12" -I -B -c 'import numpy, scipy, mujoco, certifi, demucs_mlx, mlx.core;print("Ready",mujoco.__version__)'
# The build script embeds this runtime in the signed application.
COPYFILE_DISABLE=1 tar -C "$stage" -czf out/Runtime-arm64-mlx.tar.gz Python
