#!/usr/bin/env bash
# Publish the install rules (install/vN/latest.json and rules-N.dslb) and nothing else.
# Not part of deploy-static: run it by hand, after review. DRY_RUN=1 writes nothing.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
python3 scripts/tools/test-install-area.py
python3 scripts/tools/static-site.py deploy install
