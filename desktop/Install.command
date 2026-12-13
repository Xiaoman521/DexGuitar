#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
command -v python3 >/dev/null || { echo 'Install Python 3.9+ with pip first.'; exit 1; }
exec python3 -I install.py
