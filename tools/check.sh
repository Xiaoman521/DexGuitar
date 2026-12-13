#!/bin/sh
# Run from any directory with Node 22 and Python 3.12 installed.
set -eu
cd "$(dirname "$0")/.."
if [ ! -x core/.venv/bin/python ]; then core/ops/setup.sh; fi
if [ ! -d node_modules ]; then npm ci; fi
npm run build
npm test
if [ "$(uname -s)" = Darwin ]; then
  (
    testdir=$(mktemp -d)
    trap 'rm -rf "$testdir"' EXIT
    swiftc desktop/macos/Updates.swift tests/MacUpdates.swift -o "$testdir/check-updates"
    "$testdir/check-updates"
    swiftc desktop/macos/BrowserLogin.swift tests/MacLogin.swift -o "$testdir/check-login"
    "$testdir/check-login"
  )
fi
core/.venv/bin/python -m unittest discover -s tests -v
core/.venv/bin/python tools/package_skill.py
(cd core && .venv/bin/python -m unittest discover -s tests -v)
if [ "$#" -gt 0 ] && [ "$1" = "--rules" ]; then
  npx --yes firebase-tools@15.39.0 emulators:exec --project demo-dexguitar --only auth,firestore "node tests/firestore.mjs"
fi
