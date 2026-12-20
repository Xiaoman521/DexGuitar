#!/bin/bash
# Build a relocatable, private CPython 3.12 runtime for arm64 (with MLX) or x86_64 (CPU/WebGPU).
set -euo pipefail
cd "$(dirname "$0")/../.."

arch="arm64"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --arch) arch="$2"; shift 2 ;;
    --arch=*) arch="${1#*=}"; shift ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

case "$arch" in
  arm64|x86_64) ;;
  *) echo "Unsupported architecture: $arch (expected arm64 or x86_64)" >&2; exit 2 ;;
esac

stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
mkdir -p out

if [ "$arch" = "arm64" ]; then
  if [[ "$(uname -m)" != arm64 ]]; then echo 'Build arm64 runtime on Apple Silicon.'; exit 1; fi
  if [ -z "${DG_PYTHON_HOME:-}" ]; then
    uv python install 3.12.16
    DG_PYTHON_HOME="$(uv python find --managed-python 3.12.16 | sed 's,/bin/[^/]*$,,')"
  fi
  python_src="$DG_PYTHON_HOME"
  pip_python="$DG_PYTHON_HOME/bin/python3.12"
  pip_platform="macosx_14_0_arm64"
  extra_reqs=(-r desktop/macos/backing-requirements.txt)
  out_tar="out/Runtime-arm64-mlx.tar.gz"
else
  # Cross-build x86_64 runtime cleanly from any Apple Silicon or Intel Mac using python-build-standalone.
  pbs_file="cpython-3.12.16+20261215-x86_64-apple-darwin-install_only.tar.gz"
  pbs_url="https://github.com/astral-sh/python-build-standalone/releases/download/20261215/cpython-3.12.16%2B20261215-x86_64-apple-darwin-install_only.tar.gz"
  pbs_cache=".state/$pbs_file"
  mkdir -p .state
  if [ ! -f "$pbs_cache" ]; then
    echo "Downloading $pbs_file..."
    curl -fsSL "$pbs_url" -o "$pbs_cache.tmp"
    mv "$pbs_cache.tmp" "$pbs_cache"
  fi
  mkdir -p "$stage/pbs"
  tar -C "$stage/pbs" -xzf "$pbs_cache"
  python_src="$stage/pbs/python"
  # Use host Python (with pip) for cross-platform wheel download; binaries come from python_src.
  if [ -x core/.venv/bin/python ]; then
    pip_python="core/.venv/bin/python"
  else
    pip_python="python3"
  fi
  pip_platform="macosx_14_0_x86_64"
  extra_reqs=()
  out_tar="out/Runtime-x86_64.tar.gz"
fi

base="$stage/Python"
mkdir -p "$base/bin" "$base/lib"
cp "$python_src/bin/python3.12" "$base/bin/"
cp "$python_src/lib/libpython3.12.dylib" "$base/lib/"
cp -R "$python_src/lib/python3.12" "$base/lib/"
site="$base/lib/python3.12/site-packages"
rm -rf "$site" "$base/lib/python3.12/test" "$base/lib/python3.12/idlelib" "$base/lib/python3.12/tkinter"
mkdir -p "$site"
if [ "$arch" = "arm64" ]; then
  grep -v '^gunicorn' core/requirements.txt > "$stage/deps.txt"
else
  # Desktop app does not bundle the standalone Codex skill handoff (the only user of cryptography).
  grep -vE '^(gunicorn|cryptography)' core/requirements.txt > "$stage/deps.txt"
fi
"$pip_python" -m pip install --disable-pip-version-check --only-binary=:all: --no-compile \
  --python-version 3.12 --implementation cp \
  --platform "$pip_platform" --target "$site" \
  -r "$stage/deps.txt" ${extra_reqs[@]+"${extra_reqs[@]}"} certifi
rm -rf "$site/bin"
find "$base" -type d -name __pycache__ -prune -exec rm -rf {} +
find "$base" -name '.DS_Store' -delete

# Verify architecture of bundled Python and native libraries.
lipo -archs "$base/bin/python3.12" | grep -qw "$arch"
lipo -archs "$base/lib/libpython3.12.dylib" | grep -qw "$arch"
lipo -archs "$site/mujoco/"libmujoco*.dylib | grep -qw "$arch"

if [ "$arch" = "$(uname -m)" ]; then
  if [ "$arch" = "arm64" ]; then
    "$base/bin/python3.12" -I -B -c 'import numpy, scipy, mujoco, certifi, demucs_mlx, mlx.core; print("Ready arm64", mujoco.__version__)'
  else
    "$base/bin/python3.12" -I -B -c 'import numpy, scipy, mujoco, certifi; print("Ready x86_64", mujoco.__version__)'
  fi
else
  echo "Verified cross-built $arch runtime binaries (host=$(uname -m))."
fi

COPYFILE_DISABLE=1 tar -C "$stage" -czf "$out_tar" Python
echo "Built $out_tar"
