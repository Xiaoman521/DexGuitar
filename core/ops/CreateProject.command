#!/bin/sh
# Sign in, create one standalone project and stop. Do not link billing.
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/share/dexguitar/bin:$HOME/.local/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"
command -v gcloud >/dev/null || { echo 'Install the Google Cloud CLI first.' >&2; exit 1; }
if ! gcloud auth list --filter=status:ACTIVE --format='value(account)' --verbosity=error | grep -q .; then
    gcloud auth login --brief --launch-browser
fi
if [ -s .state/project ]; then
    exec python3 ops/cloud.py --project-only
fi
exec python3 ops/cloud.py --create --project-only
