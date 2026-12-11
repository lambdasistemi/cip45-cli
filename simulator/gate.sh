#!/usr/bin/env bash
# The simulator's gates, in one command: needs node, lake (elan) and chromium on PATH.
#   nix shell nixpkgs#elan nixpkgs#nodejs nixpkgs#chromium -c ./simulator/gate.sh
set -euo pipefail
cd "$(dirname "$0")/.."
node --check simulator/link-core.mjs
node simulator/link-build.mjs --check
node simulator/link-scenario-gate.mjs
node simulator/link-scenario-gate.mjs --selftest
node simulator/link-trace-gate.mjs
node simulator/link-trace-gate.mjs --selftest
node simulator/link-phone-check.mjs
node simulator/link-phone-check.mjs --selftest
