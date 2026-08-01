#!/usr/bin/env bash
# Full build for all platforms (Angular production build → copy to server-public → all 4 binaries)
set -euo pipefail

cd "$(dirname "$0")"

npm run build:client
npm run build:copy

for target in linux win mac-arm mac-x64; do
  npm run "dist:${target}"
done
