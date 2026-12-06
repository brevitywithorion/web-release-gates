#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
chmod +x bin/*.js
node --test tests/*.test.js
