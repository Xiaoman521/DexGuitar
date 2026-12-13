#!/bin/sh
set -e
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/share/dexguitar/bin:$HOME/.local/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"
command -v gcloud >/dev/null || { echo 'Install the Google Cloud CLI first.' >&2; exit 1; }
if ! gcloud auth list --filter=status:ACTIVE --format='value(account)' --verbosity=error | grep -q .; then
    gcloud auth login --brief --launch-browser
fi
if [ ! -s .state/project ]; then
    python3 ops/cloud.py --create --project-only
fi
project=$(cat .state/project)
echo "Deploying to $project"
if gcloud billing projects describe "$project" --format='value(billingEnabled)' | grep -qi true; then
    exec python3 ops/cloud.py
fi
gcloud billing accounts list --filter='open=true'
echo 'Enter an existing billing account ID to link it and deploy. Cloud usage may incur charges.'
printf 'Leave blank to stop before billing > '
read -r account
if [ -z "$account" ]; then exit 0; fi
exec python3 ops/cloud.py --billing-account "$account"
