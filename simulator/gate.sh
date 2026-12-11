#!/usr/bin/env bash
# The simulator's gates, in one command: needs node and lake (elan) on PATH.
#   nix shell nixpkgs#elan nixpkgs#nodejs -c ./simulator/gate.sh
set -euo pipefail
cd "$(dirname "$0")/.."
node --check simulator/link-core.mjs
node simulator/link-build.mjs --check
node simulator/link-scenario-gate.mjs
node simulator/link-scenario-gate.mjs --selftest
node simulator/link-trace-gate.mjs
node simulator/link-trace-gate.mjs --selftest
